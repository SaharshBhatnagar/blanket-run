import { randomUUID } from 'node:crypto';
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  DEFAULT_LEASE_MINUTES,
  EVENT_TTL_SECONDS,
  createSeedBundles,
  createSeedEvents,
  createSeedHubs,
  createSeedShelters,
} from '../seed.js';
import type {
  Bundle,
  ClaimInput,
  ClaimResult,
  DeliverInput,
  DeliverResult,
  DemandUpdateInput,
  DemandUpdateResult,
  DispatchEvent,
  Hub,
  Shelter,
  SystemState,
} from '../types.js';
import {
  type Store,
  buildSystemState,
  rankRerouteSuggestions,
} from './storeInterface.js';

type EntityKey = 'HUB' | 'SHELTER' | 'BUNDLE' | 'EVENT';

interface DynamoItem {
  PK: string;
  SK: string;
  entityType: EntityKey;
  [key: string]: unknown;
}

const MAX_EVENTS_QUERY = 60;

function stripMeta<T>(item: Record<string, unknown>): T {
  const copy: Record<string, unknown> = { ...item };
  delete copy.PK;
  delete copy.SK;
  delete copy.entityType;
  return copy as T;
}

function eventSk(timestamp: number, id: string): string {
  return `EVENT#${String(timestamp).padStart(13, '0')}#${id}`;
}

export class DynamoStore implements Store {
  readonly mode = 'dynamodb' as const;

  private readonly tableName: string;
  private readonly docClient: DynamoDBDocumentClient;

  constructor(tableName?: string, client?: DynamoDBDocumentClient) {
    const resolvedTable = tableName ?? process.env.TABLE_NAME;
    if (!resolvedTable) {
      throw new Error('TABLE_NAME environment variable is required for DynamoStore.');
    }
    this.tableName = resolvedTable;
    this.docClient =
      client ??
      DynamoDBDocumentClient.from(new DynamoDBClient({}), {
        marshallOptions: { removeUndefinedValues: true },
      });
  }

  private async queryPartition<T>(
    pk: EntityKey,
    options?: { scanIndexForward?: boolean; limit?: number },
  ): Promise<T[]> {
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk',
        ExpressionAttributeValues: { ':pk': pk },
        ScanIndexForward: options?.scanIndexForward ?? true,
        Limit: options?.limit,
      }),
    );
    return (res.Items ?? []).map((item) => stripMeta<T>(item));
  }

  private async putEvent(event: Omit<DispatchEvent, 'id' | 'ttl'>): Promise<DispatchEvent> {
    const id = `evt-${event.timestamp}-${randomUUID().slice(0, 8)}`;
    const ttl = Math.floor(event.timestamp / 1000) + EVENT_TTL_SECONDS;
    const entry: DispatchEvent = { ...event, id, ttl };
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: 'EVENT',
          SK: eventSk(entry.timestamp, entry.id),
          entityType: 'EVENT',
          ...entry,
        },
      }),
    );
    return entry;
  }

  private async getBundle(bundleId: string): Promise<Bundle | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: 'BUNDLE', SK: `BUNDLE#${bundleId}` },
      }),
    );
    return res.Item ? stripMeta<Bundle>(res.Item) : null;
  }

  private async getShelter(shelterId: string): Promise<Shelter | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: 'SHELTER', SK: `SHELTER#${shelterId}` },
      }),
    );
    return res.Item ? stripMeta<Shelter>(res.Item) : null;
  }

  async getState(): Promise<SystemState> {
    const now = Date.now();
    const [hubs, bundles, shelters, events] = await Promise.all([
      this.queryPartition<Hub>('HUB'),
      this.queryPartition<Bundle>('BUNDLE'),
      this.queryPartition<Shelter>('SHELTER'),
      this.queryPartition<DispatchEvent>('EVENT', {
        scanIndexForward: false,
        limit: MAX_EVENTS_QUERY,
      }),
    ]);

    return buildSystemState(hubs, bundles, shelters, events, now);
  }

  async claimBundle(input: ClaimInput): Promise<ClaimResult> {
    const now = Date.now();
    const volunteerName = input.volunteerName.trim();

    if (!volunteerName) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'Volunteer name is required.',
        state: await this.getState(),
      };
    }

    const [existingBundle, shelter] = await Promise.all([
      this.getBundle(input.bundleId),
      this.getShelter(input.targetShelterId),
    ]);

    if (!existingBundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Bundle ${input.bundleId} was not found.`,
        state: await this.getState(),
      };
    }

    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Target shelter ${input.targetShelterId} was not found.`,
        state: await this.getState(),
      };
    }

    const leaseMinutes =
      typeof input.leaseMinutes === 'number' && Number.isFinite(input.leaseMinutes)
        ? Math.min(Math.max(input.leaseMinutes, 0.001), 120)
        : DEFAULT_LEASE_MINUTES;
    const leaseExpiresAt = now + Math.round(leaseMinutes * 60_000);
    const wasExpiredReclaim =
      existingBundle.status === 'CLAIMED' &&
      existingBundle.leaseExpiresAt !== null &&
      existingBundle.leaseExpiresAt <= now;

    try {
      const updateRes = await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: 'BUNDLE', SK: `BUNDLE#${input.bundleId}` },
          UpdateExpression:
            'SET #status = :claimed, #version = #version + :one, claimedBy = :volunteer, targetShelterId = :shelterId, claimedAt = :now, leaseExpiresAt = :leaseExpiresAt',
          ConditionExpression:
            'attribute_exists(PK) AND (#status = :open OR (#status = :claimed AND leaseExpiresAt <= :now)) AND #version = :expectedVersion',
          ExpressionAttributeNames: {
            '#status': 'status',
            '#version': 'version',
          },
          ExpressionAttributeValues: {
            ':open': 'OPEN',
            ':claimed': 'CLAIMED',
            ':one': 1,
            ':volunteer': volunteerName,
            ':shelterId': shelter.id,
            ':now': now,
            ':leaseExpiresAt': leaseExpiresAt,
            ':expectedVersion': input.expectedVersion,
          },
          ReturnValues: 'ALL_NEW',
        }),
      );

      const updated = stripMeta<Bundle>(updateRes.Attributes ?? {});

      await this.putEvent({
        type: wasExpiredReclaim ? 'RECLAIM' : 'CLAIM',
        message: wasExpiredReclaim
          ? `${volunteerName} reclaimed expired lease on ${updated.id} (from ${existingBundle.claimedBy ?? 'unknown'}) targeting ${shelter.name} [v${updated.version}].`
          : `${volunteerName} claimed ${updated.id} (${updated.quantity} ${updated.itemType}) for ${shelter.name} [v${updated.version}].`,
        actor: volunteerName,
        bundleId: updated.id,
        shelterId: shelter.id,
        statusCode: 200,
        timestamp: now,
        metadata: {
          version: updated.version,
          leaseMinutes,
          reclaimed: wasExpiredReclaim,
        },
      });

      return {
        ok: true,
        bundle: updated,
        reclaimed: wasExpiredReclaim,
        state: await this.getState(),
      };
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        const latest = await this.getBundle(input.bundleId);
        let reason: string;
        if (!latest) {
          reason = `Bundle ${input.bundleId} is no longer available.`;
        } else if (latest.status === 'DELIVERED') {
          reason = `Bundle ${latest.id} has already been delivered to ${latest.deliveredToShelterId}.`;
        } else if (latest.version !== input.expectedVersion) {
          reason = `Optimistic lock conflict on ${latest.id}: expected version v${input.expectedVersion}, current is v${latest.version}.`;
        } else {
          const remainingSec = latest.leaseExpiresAt
            ? Math.max(0, Math.ceil((latest.leaseExpiresAt - now) / 1000))
            : 0;
          reason = `Bundle ${latest.id} is actively claimed by ${latest.claimedBy} (${remainingSec}s remaining on lease).`;
        }

        await this.putEvent({
          type: 'CONFLICT',
          message: `${volunteerName} rejected on ${input.bundleId}: ${reason}`,
          actor: volunteerName,
          bundleId: input.bundleId,
          shelterId: input.targetShelterId,
          statusCode: 409,
          timestamp: now,
          metadata: {
            expectedVersion: input.expectedVersion,
            actualVersion: latest?.version ?? null,
            bundleStatus: latest?.status ?? null,
          },
        });

        return {
          ok: false,
          code: 'CONFLICT',
          error: reason,
          state: await this.getState(),
        };
      }
      throw error;
    }
  }

  async deliverBundle(input: DeliverInput): Promise<DeliverResult> {
    const now = Date.now();
    const volunteerName = input.volunteerName.trim();
    const [bundle, shelter, allShelters] = await Promise.all([
      this.getBundle(input.bundleId),
      this.getShelter(input.targetShelterId),
      this.queryPartition<Shelter>('SHELTER'),
    ]);

    if (!bundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Bundle ${input.bundleId} was not found.`,
        rerouteSuggestions: [],
        state: await this.getState(),
      };
    }

    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Target shelter ${input.targetShelterId} was not found.`,
        rerouteSuggestions: rankRerouteSuggestions(
          allShelters,
          input.targetShelterId,
          bundle.quantity,
        ),
        state: await this.getState(),
      };
    }

    if (bundle.status !== 'CLAIMED') {
      const reason =
        bundle.status === 'DELIVERED'
          ? `Bundle ${bundle.id} was already delivered.`
          : `Bundle ${bundle.id} is OPEN and must be claimed before delivery.`;
      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        rerouteSuggestions: [],
        state: await this.getState(),
      };
    }

    const eventId = `evt-${now}-${randomUUID().slice(0, 8)}`;
    const ttl = Math.floor(now / 1000) + EVENT_TTL_SECONDS;
    const actor = volunteerName || bundle.claimedBy || 'Volunteer';
    const reroutedNote =
      bundle.targetShelterId && bundle.targetShelterId !== shelter.id
        ? ` (rerouted from ${bundle.targetShelterId})`
        : '';

    const deliverEvent: DispatchEvent = {
      id: eventId,
      type: 'DELIVER',
      message: `${actor} delivered ${bundle.id} (${bundle.quantity} ${bundle.itemType}) to ${shelter.name}${reroutedNote}.`,
      actor,
      bundleId: bundle.id,
      shelterId: shelter.id,
      statusCode: 200,
      timestamp: now,
      ttl,
      metadata: {
        version: bundle.version + 1,
        deliveredQty: bundle.quantity,
      },
    };

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: 'BUNDLE', SK: `BUNDLE#${bundle.id}` },
                UpdateExpression:
                  'SET #status = :delivered, #version = #version + :one, targetShelterId = :shelterId, deliveredAt = :now, deliveredToShelterId = :shelterId',
                ConditionExpression:
                  '#status = :claimed AND #version = :expectedVersion AND leaseExpiresAt > :now',
                ExpressionAttributeNames: {
                  '#status': 'status',
                  '#version': 'version',
                },
                ExpressionAttributeValues: {
                  ':delivered': 'DELIVERED',
                  ':claimed': 'CLAIMED',
                  ':one': 1,
                  ':expectedVersion': bundle.version,
                  ':shelterId': shelter.id,
                  ':now': now,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: 'SHELTER', SK: `SHELTER#${shelter.id}` },
                UpdateExpression: 'SET neededCount = neededCount - :qty',
                ConditionExpression: 'attribute_exists(PK) AND neededCount >= :qty',
                ExpressionAttributeValues: {
                  ':qty': bundle.quantity,
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  PK: 'EVENT',
                  SK: eventSk(now, eventId),
                  entityType: 'EVENT',
                  ...deliverEvent,
                },
              },
            },
          ],
        }),
      );

      const state = await this.getState();
      const updatedBundle = state.bundles.find((b) => b.id === bundle.id) ?? {
        ...bundle,
        status: 'DELIVERED' as const,
        version: bundle.version + 1,
        targetShelterId: shelter.id,
        deliveredAt: now,
        deliveredToShelterId: shelter.id,
      };
      const updatedShelter = state.shelters.find((s) => s.id === shelter.id) ?? {
        ...shelter,
        neededCount: Math.max(0, shelter.neededCount - bundle.quantity),
      };

      return {
        ok: true,
        bundle: updatedBundle,
        shelter: updatedShelter,
        state,
      };
    } catch (error) {
      if (error instanceof TransactionCanceledException) {
        const [freshBundle, freshShelter, freshShelters] = await Promise.all([
          this.getBundle(bundle.id),
          this.getShelter(shelter.id),
          this.queryPartition<Shelter>('SHELTER'),
        ]);

        const leaseExpired =
          freshBundle?.status === 'CLAIMED' &&
          freshBundle.leaseExpiresAt !== null &&
          freshBundle.leaseExpiresAt <= now;

        if (leaseExpired) {
          const reason = `Lease expired for ${bundle.id}. Reclaim the bundle before confirming delivery.`;
          await this.putEvent({
            type: 'CONFLICT',
            message: `${actor} delivery aborted on ${bundle.id}: lease expired.`,
            actor,
            bundleId: bundle.id,
            shelterId: shelter.id,
            statusCode: 409,
            timestamp: now,
          });
          return {
            ok: false,
            code: 'CONFLICT',
            error: reason,
            rerouteSuggestions: [],
            state: await this.getState(),
          };
        }

        const shelterNeeded = freshShelter?.neededCount ?? 0;
        const suggestions = rankRerouteSuggestions(
          freshShelters,
          shelter.id,
          bundle.quantity,
        );
        const reason =
          shelterNeeded === 0
            ? `Transaction aborted: ${shelter.name} just reached 0 unmet need. Reroute ${bundle.quantity} ${bundle.itemType} to another shelter.`
            : shelterNeeded < bundle.quantity
              ? `Transaction aborted: ${shelter.name} only needs ${shelterNeeded} units, which is less than bundle size ${bundle.quantity}.`
              : `Transaction aborted on ${bundle.id}: concurrent state change detected. Please retry.`;

        await this.putEvent({
          type: 'REROUTE_ABORT',
          message: `Delivery aborted for ${bundle.id} at ${shelter.name} (needed ${shelterNeeded}, bundle ${bundle.quantity}). ${suggestions.length} reroute option(s) ranked.`,
          actor,
          bundleId: bundle.id,
          shelterId: shelter.id,
          statusCode: 409,
          timestamp: now,
          metadata: {
            shelterNeeded,
            bundleQty: bundle.quantity,
            rerouteCount: suggestions.length,
          },
        });

        return {
          ok: false,
          code: 'CONFLICT',
          error: reason,
          rerouteSuggestions: suggestions,
          state: await this.getState(),
        };
      }
      throw error;
    }
  }

  async updateShelterDemand(input: DemandUpdateInput): Promise<DemandUpdateResult> {
    const now = Date.now();
    if (
      typeof input.neededCount !== 'number' ||
      !Number.isInteger(input.neededCount) ||
      input.neededCount < 0 ||
      input.neededCount > 500
    ) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'neededCount must be an integer between 0 and 500.',
        state: await this.getState(),
      };
    }

    const existing = await this.getShelter(input.shelterId);
    if (!existing) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Shelter ${input.shelterId} was not found.`,
        state: await this.getState(),
      };
    }

    const res = await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: 'SHELTER', SK: `SHELTER#${input.shelterId}` },
        UpdateExpression: 'SET neededCount = :neededCount',
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeValues: {
          ':neededCount': input.neededCount,
        },
        ReturnValues: 'ALL_NEW',
      }),
    );

    const updated = stripMeta<Shelter>(res.Attributes ?? {});
    const actor = input.actor?.trim() || 'Field Coordinator';

    await this.putEvent({
      type: 'DEMAND_UPDATE',
      message: `${updated.name} demand updated from ${existing.neededCount} to ${updated.neededCount}${updated.neededCount === 0 ? ' (marked full)' : ''}.`,
      actor,
      shelterId: updated.id,
      statusCode: 200,
      timestamp: now,
      metadata: {
        previousNeeded: existing.neededCount,
        neededCount: updated.neededCount,
      },
    });

    return {
      ok: true,
      shelter: updated,
      state: await this.getState(),
    };
  }

  private async batchWriteRequests(
    requests: Array<
      | { PutRequest: { Item: DynamoItem } }
      | { DeleteRequest: { Key: { PK: string; SK: string } } }
    >,
  ): Promise<void> {
    const chunkSize = 25;
    for (let i = 0; i < requests.length; i += chunkSize) {
      let pending = requests.slice(i, i + chunkSize);
      while (pending.length > 0) {
        const res = await this.docClient.send(
          new BatchWriteCommand({
            RequestItems: {
              [this.tableName]: pending,
            },
          }),
        );
        const unprocessed = res.UnprocessedItems?.[this.tableName] ?? [];
        pending = unprocessed as typeof pending;
      }
    }
  }

  async resetDemo(): Promise<SystemState> {
    const now = Date.now();
    const partitions: EntityKey[] = ['HUB', 'SHELTER', 'BUNDLE', 'EVENT'];
    const deleteRequests: Array<{ DeleteRequest: { Key: { PK: string; SK: string } } }> = [];

    for (const pk of partitions) {
      const res = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk',
          ExpressionAttributeValues: { ':pk': pk },
          ProjectionExpression: 'PK, SK',
        }),
      );
      for (const item of res.Items ?? []) {
        if (typeof item.PK === 'string' && typeof item.SK === 'string') {
          deleteRequests.push({
            DeleteRequest: { Key: { PK: item.PK, SK: item.SK } },
          });
        }
      }
    }

    if (deleteRequests.length > 0) {
      await this.batchWriteRequests(deleteRequests);
    }

    const putRequests: Array<{ PutRequest: { Item: DynamoItem } }> = [];

    for (const hub of createSeedHubs()) {
      putRequests.push({
        PutRequest: {
          Item: { PK: 'HUB', SK: `HUB#${hub.id}`, entityType: 'HUB', ...hub },
        },
      });
    }

    for (const shelter of createSeedShelters()) {
      putRequests.push({
        PutRequest: {
          Item: {
            PK: 'SHELTER',
            SK: `SHELTER#${shelter.id}`,
            entityType: 'SHELTER',
            ...shelter,
          },
        },
      });
    }

    for (const bundle of createSeedBundles()) {
      putRequests.push({
        PutRequest: {
          Item: {
            PK: 'BUNDLE',
            SK: `BUNDLE#${bundle.id}`,
            entityType: 'BUNDLE',
            ...bundle,
          },
        },
      });
    }

    for (const event of createSeedEvents(now)) {
      putRequests.push({
        PutRequest: {
          Item: {
            PK: 'EVENT',
            SK: eventSk(event.timestamp, event.id),
            entityType: 'EVENT',
            ...event,
          },
        },
      });
    }

    await this.batchWriteRequests(putRequests);
    return this.getState();
  }
}
