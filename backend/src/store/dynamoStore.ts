import { randomInt, randomUUID } from 'node:crypto';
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
  GenerateOtpInput,
  GenerateOtpResult,
  Hub,
  RerouteInput,
  RerouteResult,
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
const MAX_BATCH_RETRIES = 5;
const MAX_TX_RETRIES = 2;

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

function isAwsError(error: unknown, expectedName: string): boolean {
  if (
    expectedName === 'ConditionalCheckFailedException' &&
    error instanceof ConditionalCheckFailedException
  ) {
    return true;
  }
  if (
    expectedName === 'TransactionCanceledException' &&
    error instanceof TransactionCanceledException
  ) {
    return true;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === expectedName
  );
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
        ConsistentRead: true,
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
        ConsistentRead: true,
      }),
    );
    return res.Item ? stripMeta<Bundle>(res.Item) : null;
  }

  private async getShelter(shelterId: string): Promise<Shelter | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: 'SHELTER', SK: `SHELTER#${shelterId}` },
        ConsistentRead: true,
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
        error: 'The requested relief pack was not found.',
        state: await this.getState(),
      };
    }

    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The selected shelter was not found.',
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
            'SET #status = :claimed, #version = #version + :one, claimedBy = :volunteer, targetShelterId = :shelterId, claimedAt = :now, leaseExpiresAt = :leaseExpiresAt, handoverOtp = :nullVal, otpGeneratedAt = :nullVal',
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
            ':nullVal': null,
          },
          ReturnValues: 'ALL_NEW',
        }),
      );

      const updated = stripMeta<Bundle>(updateRes.Attributes ?? {});

      await this.putEvent({
        type: wasExpiredReclaim ? 'RECLAIM' : 'CLAIM',
        message: wasExpiredReclaim
          ? `${volunteerName} reclaimed expired pickup for ${updated.title} (from ${existingBundle.claimedBy ?? 'previous volunteer'}) heading to ${shelter.name}.`
          : `${volunteerName} claimed ${updated.title} (${updated.quantity} ${updated.itemType}) for ${shelter.name}.`,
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
      if (isAwsError(error, 'ConditionalCheckFailedException')) {
        const latest = await this.getBundle(input.bundleId);
        const packTitle = latest?.title ?? existingBundle.title;
        let reason: string;

        if (!latest) {
          reason = `${existingBundle.title} is no longer available.`;
        } else if (latest.status === 'DELIVERED') {
          const deliveredShelter = latest.deliveredToShelterId
            ? await this.getShelter(latest.deliveredToShelterId)
            : null;
          reason = `${packTitle} has already been delivered${deliveredShelter ? ` to ${deliveredShelter.name}` : ''}.`;
        } else if (
          latest.status === 'CLAIMED' &&
          (latest.leaseExpiresAt === null || latest.leaseExpiresAt > now)
        ) {
          reason = `${packTitle} is already claimed by ${latest.claimedBy ?? 'another volunteer'}.`;
        } else {
          reason = `${packTitle} was just updated by another volunteer. Please refresh and try again.`;
        }

        await this.putEvent({
          type: 'CONFLICT',
          message: `${volunteerName} could not claim ${packTitle}: ${reason}`,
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
        error: 'The requested relief pack was not found.',
        rerouteSuggestions: [],
        state: await this.getState(),
      };
    }

    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The selected shelter was not found.',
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
          ? `${bundle.title} has already been delivered.`
          : `${bundle.title} must be claimed before delivery.`;
      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        rerouteSuggestions: [],
        state: await this.getState(),
      };
    }

    const actor = volunteerName || bundle.claimedBy || 'Volunteer';

    if (bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now) {
      const reason = `Pickup window expired for ${bundle.title}. Reclaim the pack before confirming delivery.`;
      await this.putEvent({
        type: 'CONFLICT',
        message: `${actor} could not deliver ${bundle.title}: pickup window expired.`,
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

    if (shelter.neededCount === 0) {
      const suggestions = rankRerouteSuggestions(
        allShelters,
        shelter.id,
        bundle.quantity,
      );
      const reason = `${shelter.name} is now full (0 needed). Reroute ${bundle.title} (${bundle.quantity} ${bundle.itemType}) to another shelter.`;

      await this.putEvent({
        type: 'REROUTE_ABORT',
        message: `Delivery paused for ${bundle.title} at ${shelter.name} (0 needed). ${suggestions.length} nearby option(s) suggested.`,
        actor,
        bundleId: bundle.id,
        shelterId: shelter.id,
        statusCode: 409,
        timestamp: now,
        metadata: {
          shelterNeeded: 0,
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

    if (!bundle.handoverOtp) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: `Ask ${shelter.name} desk to generate a 4-digit handover code first.`,
        rerouteSuggestions: [],
        state: await this.getState(),
      };
    }

    const providedOtp = (input.otp ?? '').trim();
    if (!/^\d{4}$/.test(providedOtp)) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: `Enter the 4-digit handover code from ${shelter.name} desk.`,
        rerouteSuggestions: [],
        state: await this.getState(),
      };
    }

    if (providedOtp !== bundle.handoverOtp) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        error: `Invalid handover code. Check the 4-digit code with ${shelter.name} desk.`,
        rerouteSuggestions: [],
        state: await this.getState(),
      };
    }

    const previousShelterName =
      bundle.targetShelterId && bundle.targetShelterId !== shelter.id
        ? allShelters.find((s) => s.id === bundle.targetShelterId)?.name ?? 'previous shelter'
        : null;
    const reroutedNote = previousShelterName
      ? ` (rerouted from ${previousShelterName})`
      : '';

    let expectedNeeded = shelter.neededCount;

    for (let attempt = 0; attempt <= MAX_TX_RETRIES; attempt += 1) {
      const txNow = Date.now();
      const nextNeeded = Math.max(0, expectedNeeded - bundle.quantity);
      const eventId = `evt-${txNow}-${randomUUID().slice(0, 8)}`;
      const ttl = Math.floor(txNow / 1000) + EVENT_TTL_SECONDS;

      const deliverEvent: DispatchEvent = {
        id: eventId,
        type: 'DELIVER',
        message: `${actor} delivered ${bundle.title} (${bundle.quantity} ${bundle.itemType}) to ${shelter.name}${reroutedNote}. Remaining need: ${nextNeeded}.`,
        actor,
        bundleId: bundle.id,
        shelterId: shelter.id,
        statusCode: 200,
        timestamp: txNow,
        ttl,
        metadata: {
          version: bundle.version + 1,
          deliveredQty: bundle.quantity,
          remainingNeed: nextNeeded,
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
                    'SET #status = :delivered, #version = #version + :one, targetShelterId = :shelterId, deliveredAt = :now, deliveredToShelterId = :shelterId, handoverOtp = :nullVal, otpGeneratedAt = :nullVal',
                  ConditionExpression:
                    '#status = :claimed AND #version = :expectedVersion AND leaseExpiresAt > :now AND handoverOtp = :expectedOtp',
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
                    ':now': txNow,
                    ':expectedOtp': providedOtp,
                    ':nullVal': null,
                  },
                },
              },
              {
                Update: {
                  TableName: this.tableName,
                  Key: { PK: 'SHELTER', SK: `SHELTER#${shelter.id}` },
                  UpdateExpression: 'SET neededCount = :nextNeeded',
                  ConditionExpression:
                    'attribute_exists(PK) AND neededCount = :expectedNeeded AND neededCount > :zero',
                  ExpressionAttributeValues: {
                    ':nextNeeded': nextNeeded,
                    ':expectedNeeded': expectedNeeded,
                    ':zero': 0,
                  },
                },
              },
              {
                Put: {
                  TableName: this.tableName,
                  Item: {
                    PK: 'EVENT',
                    SK: eventSk(txNow, eventId),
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
          deliveredAt: txNow,
          deliveredToShelterId: shelter.id,
          handoverOtp: null,
          otpGeneratedAt: null,
        };
        const updatedShelter = state.shelters.find((s) => s.id === shelter.id) ?? {
          ...shelter,
          neededCount: nextNeeded,
        };

        return {
          ok: true,
          bundle: updatedBundle,
          shelter: updatedShelter,
          state,
        };
      } catch (error) {
        if (!isAwsError(error, 'TransactionCanceledException')) {
          throw error;
        }

        const [freshBundle, freshShelter, freshShelters] = await Promise.all([
          this.getBundle(bundle.id),
          this.getShelter(shelter.id),
          this.queryPartition<Shelter>('SHELTER'),
        ]);
        const checkNow = Date.now();

        const leaseExpired =
          freshBundle?.status === 'CLAIMED' &&
          freshBundle.leaseExpiresAt !== null &&
          freshBundle.leaseExpiresAt <= checkNow;

        if (leaseExpired) {
          const reason = `Pickup window expired for ${bundle.title}. Reclaim the pack before confirming delivery.`;
          await this.putEvent({
            type: 'CONFLICT',
            message: `${actor} could not deliver ${bundle.title}: pickup window expired.`,
            actor,
            bundleId: bundle.id,
            shelterId: shelter.id,
            statusCode: 409,
            timestamp: checkNow,
          });
          return {
            ok: false,
            code: 'CONFLICT',
            error: reason,
            rerouteSuggestions: [],
            state: await this.getState(),
          };
        }

        if (
          !freshBundle ||
          freshBundle.status !== 'CLAIMED' ||
          freshBundle.version !== bundle.version
        ) {
          const reason =
            freshBundle?.status === 'DELIVERED'
              ? `${bundle.title} has already been delivered.`
              : `${bundle.title} was updated by another volunteer. Please refresh and try again.`;
          await this.putEvent({
            type: 'CONFLICT',
            message: `${actor} could not deliver ${bundle.title}: ${reason}`,
            actor,
            bundleId: bundle.id,
            shelterId: shelter.id,
            statusCode: 409,
            timestamp: checkNow,
          });
          return {
            ok: false,
            code: 'CONFLICT',
            error: reason,
            rerouteSuggestions: [],
            state: await this.getState(),
          };
        }

        if (freshBundle.handoverOtp !== providedOtp) {
          return {
            ok: false,
            code: 'FORBIDDEN',
            error: `Handover code changed. Check the latest 4-digit code with ${shelter.name} desk.`,
            rerouteSuggestions: [],
            state: await this.getState(),
          };
        }

        const freshNeeded = freshShelter?.neededCount ?? 0;
        if (!freshShelter || freshNeeded === 0) {
          const suggestions = rankRerouteSuggestions(
            freshShelters,
            shelter.id,
            bundle.quantity,
          );
          const reason = `${shelter.name} is now full (0 needed). Reroute ${bundle.title} (${bundle.quantity} ${bundle.itemType}) to another shelter.`;

          await this.putEvent({
            type: 'REROUTE_ABORT',
            message: `Delivery paused for ${bundle.title} at ${shelter.name} (0 needed). ${suggestions.length} nearby option(s) suggested.`,
            actor,
            bundleId: bundle.id,
            shelterId: shelter.id,
            statusCode: 409,
            timestamp: checkNow,
            metadata: {
              shelterNeeded: 0,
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

        if (attempt < MAX_TX_RETRIES) {
          expectedNeeded = freshNeeded;
          continue;
        }

        const reason = `${bundle.title} could not be delivered right now because ${shelter.name} was updated simultaneously. Please retry.`;
        await this.putEvent({
          type: 'CONFLICT',
          message: `${actor} delivery paused for ${bundle.title} at ${shelter.name}: concurrent update retry limit reached.`,
          actor,
          bundleId: bundle.id,
          shelterId: shelter.id,
          statusCode: 409,
          timestamp: checkNow,
        });

        return {
          ok: false,
          code: 'CONFLICT',
          error: reason,
          rerouteSuggestions: rankRerouteSuggestions(
            freshShelters,
            shelter.id,
            bundle.quantity,
          ),
          state: await this.getState(),
        };
      }
    }

    return {
      ok: false,
      code: 'CONFLICT',
      error: `${bundle.title} could not be delivered right now. Please retry.`,
      rerouteSuggestions: [],
      state: await this.getState(),
    };
  }

  async generateDeliveryOtp(input: GenerateOtpInput): Promise<GenerateOtpResult> {
    const now = Date.now();
    const bundleId = input.bundleId.trim();

    if (!bundleId) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'bundleId is required and must be a non-empty string.',
        state: await this.getState(),
      };
    }

    const bundle = await this.getBundle(bundleId);
    if (!bundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The requested relief pack was not found.',
        state: await this.getState(),
      };
    }

    if (bundle.status !== 'CLAIMED') {
      return {
        ok: false,
        code: 'CONFLICT',
        error:
          bundle.status === 'DELIVERED'
            ? `${bundle.title} has already been delivered.`
            : `${bundle.title} must be claimed before generating a handover code.`,
        state: await this.getState(),
      };
    }

    if (bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `Pickup window expired for ${bundle.title}. Reclaim the pack before generating a handover code.`,
        state: await this.getState(),
      };
    }

    if (!bundle.targetShelterId) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `No active target shelter assigned for ${bundle.title}. Reroute before generating a handover code.`,
        state: await this.getState(),
      };
    }

    const targetShelter = await this.getShelter(bundle.targetShelterId);
    if (!targetShelter) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `No active target shelter assigned for ${bundle.title}. Reroute before generating a handover code.`,
        state: await this.getState(),
      };
    }

    if (targetShelter.neededCount <= 0) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `${targetShelter.name} is full (0 needed). Reroute ${bundle.title} before generating a handover code.`,
        state: await this.getState(),
      };
    }

    const otp = String(randomInt(1000, 10000));

    try {
      const updateRes = await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: 'BUNDLE', SK: `BUNDLE#${bundle.id}` },
          UpdateExpression: 'SET handoverOtp = :otp, otpGeneratedAt = :now',
          ConditionExpression:
            'attribute_exists(PK) AND #status = :claimed AND leaseExpiresAt > :now AND targetShelterId = :shelterId',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':otp': otp,
            ':now': now,
            ':claimed': 'CLAIMED',
            ':shelterId': targetShelter.id,
          },
          ReturnValues: 'ALL_NEW',
        }),
      );

      const updated = stripMeta<Bundle>(updateRes.Attributes ?? {});
      const actor = input.actor?.trim() || `${targetShelter.name} Desk`;

      await this.putEvent({
        type: 'OTP_GENERATED',
        message: `${actor} generated a handover code for ${bundle.title} at ${targetShelter.name}.`,
        actor,
        bundleId: bundle.id,
        shelterId: targetShelter.id,
        statusCode: 200,
        timestamp: now,
      });

      return {
        ok: true,
        bundle: updated,
        otp,
        state: await this.getState(),
      };
    } catch (error) {
      if (isAwsError(error, 'ConditionalCheckFailedException')) {
        return {
          ok: false,
          code: 'CONFLICT',
          error: `${bundle.title} changed before the handover code could be issued. Please refresh and try again.`,
          state: await this.getState(),
        };
      }
      throw error;
    }
  }

  async rerouteBundle(input: RerouteInput): Promise<RerouteResult> {
    const now = Date.now();
    const bundleId = input.bundleId.trim();
    const targetShelterId = input.targetShelterId.trim();
    const volunteerName = input.volunteerName.trim();

    if (!bundleId) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'bundleId is required and must be a non-empty string.',
        state: await this.getState(),
      };
    }

    if (!targetShelterId) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'targetShelterId is required and must be a non-empty string.',
        state: await this.getState(),
      };
    }

    if (
      typeof input.expectedVersion !== 'number' ||
      !Number.isFinite(input.expectedVersion) ||
      !Number.isInteger(input.expectedVersion) ||
      input.expectedVersion < 1
    ) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'expectedVersion is required and must be a positive integer.',
        state: await this.getState(),
      };
    }

    const [bundle, targetShelter, allShelters] = await Promise.all([
      this.getBundle(bundleId),
      this.getShelter(targetShelterId),
      this.queryPartition<Shelter>('SHELTER'),
    ]);

    if (!bundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The requested relief pack was not found.',
        state: await this.getState(),
      };
    }

    if (!targetShelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The selected shelter was not found.',
        rerouteSuggestions: rankRerouteSuggestions(
          allShelters,
          targetShelterId,
          bundle.quantity,
        ),
        state: await this.getState(),
      };
    }

    const actor = volunteerName || bundle.claimedBy || 'Volunteer';

    if (bundle.status !== 'CLAIMED') {
      const reason =
        bundle.status === 'DELIVERED'
          ? `${bundle.title} has already been delivered.`
          : `${bundle.title} must be claimed before rerouting.`;
      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        state: await this.getState(),
      };
    }

    if (bundle.version !== input.expectedVersion) {
      const reason = `${bundle.title} was just updated by another volunteer. Please refresh and try again.`;
      await this.putEvent({
        type: 'CONFLICT',
        message: `${actor} could not reroute ${bundle.title}: ${reason}`,
        actor,
        bundleId: bundle.id,
        shelterId: targetShelter.id,
        statusCode: 409,
        timestamp: now,
        metadata: {
          expectedVersion: input.expectedVersion,
          actualVersion: bundle.version,
        },
      });
      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        state: await this.getState(),
      };
    }

    if (bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now) {
      const reason = `Pickup window expired for ${bundle.title}. Reclaim the pack before rerouting.`;
      await this.putEvent({
        type: 'CONFLICT',
        message: `${actor} could not reroute ${bundle.title}: pickup window expired.`,
        actor,
        bundleId: bundle.id,
        shelterId: targetShelter.id,
        statusCode: 409,
        timestamp: now,
      });
      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        state: await this.getState(),
      };
    }

    if (targetShelter.neededCount <= 0) {
      const suggestions = rankRerouteSuggestions(
        allShelters,
        targetShelter.id,
        bundle.quantity,
      );
      const reason = `${targetShelter.name} is already full (0 needed). Choose another shelter.`;
      await this.putEvent({
        type: 'REROUTE_ABORT',
        message: `Reroute paused for ${bundle.title} at ${targetShelter.name} (0 needed). ${suggestions.length} nearby option(s) suggested.`,
        actor,
        bundleId: bundle.id,
        shelterId: targetShelter.id,
        statusCode: 409,
        timestamp: now,
        metadata: {
          shelterNeeded: 0,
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

    const previousShelterName = bundle.targetShelterId
      ? allShelters.find((s) => s.id === bundle.targetShelterId)?.name ?? 'previous shelter'
      : 'previous shelter';
    const leaseExpiresAt = now + DEFAULT_LEASE_MINUTES * 60_000;
    const eventId = `evt-${now}-${randomUUID().slice(0, 8)}`;
    const ttl = Math.floor(now / 1000) + EVENT_TTL_SECONDS;

    const rerouteEvent: DispatchEvent = {
      id: eventId,
      type: 'REROUTE',
      message: `${actor} rerouted ${bundle.title} from ${previousShelterName} to ${targetShelter.name}.`,
      actor,
      bundleId: bundle.id,
      shelterId: targetShelter.id,
      statusCode: 200,
      timestamp: now,
      ttl,
      metadata: {
        version: bundle.version + 1,
        previousShelterId: bundle.targetShelterId,
        targetShelterId: targetShelter.id,
      },
    };

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              ConditionCheck: {
                TableName: this.tableName,
                Key: { PK: 'SHELTER', SK: `SHELTER#${targetShelter.id}` },
                ConditionExpression: 'attribute_exists(PK) AND neededCount > :zero',
                ExpressionAttributeValues: {
                  ':zero': 0,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: 'BUNDLE', SK: `BUNDLE#${bundle.id}` },
                UpdateExpression:
                  'SET #version = #version + :one, targetShelterId = :shelterId, leaseExpiresAt = :leaseExpiresAt, handoverOtp = :nullVal, otpGeneratedAt = :nullVal',
                ConditionExpression:
                  'attribute_exists(PK) AND #status = :claimed AND #version = :expectedVersion AND leaseExpiresAt > :now',
                ExpressionAttributeNames: {
                  '#status': 'status',
                  '#version': 'version',
                },
                ExpressionAttributeValues: {
                  ':claimed': 'CLAIMED',
                  ':one': 1,
                  ':shelterId': targetShelter.id,
                  ':leaseExpiresAt': leaseExpiresAt,
                  ':expectedVersion': input.expectedVersion,
                  ':now': now,
                  ':nullVal': null,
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
                  ...rerouteEvent,
                },
              },
            },
          ],
        }),
      );

      const state = await this.getState();
      const updatedBundle = state.bundles.find((b) => b.id === bundle.id) ?? {
        ...bundle,
        version: bundle.version + 1,
        targetShelterId: targetShelter.id,
        leaseExpiresAt,
        handoverOtp: null,
        otpGeneratedAt: null,
      };
      const updatedShelter =
        state.shelters.find((s) => s.id === targetShelter.id) ?? targetShelter;

      return {
        ok: true,
        bundle: updatedBundle,
        shelter: updatedShelter,
        state,
      };
    } catch (error) {
      if (!isAwsError(error, 'TransactionCanceledException')) {
        throw error;
      }

      const [freshBundle, freshShelter, freshShelters] = await Promise.all([
        this.getBundle(bundle.id),
        this.getShelter(targetShelter.id),
        this.queryPartition<Shelter>('SHELTER'),
      ]);
      const checkNow = Date.now();

      if (!freshShelter || freshShelter.neededCount <= 0) {
        const suggestions = rankRerouteSuggestions(
          freshShelters,
          targetShelter.id,
          bundle.quantity,
        );
        const reason = `${targetShelter.name} is already full (0 needed). Choose another shelter.`;
        await this.putEvent({
          type: 'REROUTE_ABORT',
          message: `Reroute paused for ${bundle.title} at ${targetShelter.name} (0 needed). ${suggestions.length} nearby option(s) suggested.`,
          actor,
          bundleId: bundle.id,
          shelterId: targetShelter.id,
          statusCode: 409,
          timestamp: checkNow,
          metadata: {
            shelterNeeded: 0,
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

      const leaseExpired =
        freshBundle?.status === 'CLAIMED' &&
        freshBundle.leaseExpiresAt !== null &&
        freshBundle.leaseExpiresAt <= checkNow;
      const reason = leaseExpired
        ? `Pickup window expired for ${bundle.title}. Reclaim the pack before rerouting.`
        : !freshBundle ||
            freshBundle.status !== 'CLAIMED' ||
            freshBundle.version !== input.expectedVersion
          ? `${bundle.title} was just updated by another volunteer. Please refresh and try again.`
          : `${bundle.title} could not be rerouted right now. Please retry.`;

      await this.putEvent({
        type: 'CONFLICT',
        message: `${actor} could not reroute ${bundle.title}: ${reason}`,
        actor,
        bundleId: bundle.id,
        shelterId: targetShelter.id,
        statusCode: 409,
        timestamp: checkNow,
      });

      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        state: await this.getState(),
      };
    }
  }

  async updateShelterDemand(input: DemandUpdateInput): Promise<DemandUpdateResult> {
    const now = Date.now();
    const existing = await this.getShelter(input.shelterId);
    if (!existing) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The selected shelter was not found.',
        state: await this.getState(),
      };
    }

    if (
      typeof input.neededCount !== 'number' ||
      !Number.isInteger(input.neededCount) ||
      input.neededCount < 0 ||
      input.neededCount > existing.totalCapacity
    ) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: `neededCount must be an integer between 0 and ${existing.totalCapacity}.`,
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
      message: `${updated.name} need updated from ${existing.neededCount} to ${updated.neededCount}${updated.neededCount === 0 ? ' (marked full)' : ''}.`,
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
      let attempt = 0;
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
        if (pending.length > 0) {
          if (attempt >= MAX_BATCH_RETRIES) {
            throw new Error(
              `BatchWrite left ${pending.length} unprocessed item(s) after ${MAX_BATCH_RETRIES} retries.`,
            );
          }
          const delayMs = 50 * 2 ** attempt;
          attempt += 1;
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }
  }

  async resetDemo(): Promise<SystemState> {
    const now = Date.now();
    const partitions: EntityKey[] = ['HUB', 'SHELTER', 'BUNDLE', 'EVENT'];
    const deleteRequests: Array<{ DeleteRequest: { Key: { PK: string; SK: string } } }> = [];

    for (const pk of partitions) {
      let lastEvaluatedKey: Record<string, unknown> | undefined;
      do {
        const res = await this.docClient.send(
          new QueryCommand({
            TableName: this.tableName,
            KeyConditionExpression: 'PK = :pk',
            ExpressionAttributeValues: { ':pk': pk },
            ProjectionExpression: 'PK, SK',
            ConsistentRead: true,
            ExclusiveStartKey: lastEvaluatedKey,
          }),
        );
        for (const item of res.Items ?? []) {
          if (typeof item.PK === 'string' && typeof item.SK === 'string') {
            deleteRequests.push({
              DeleteRequest: { Key: { PK: item.PK, SK: item.SK } },
            });
          }
        }
        lastEvaluatedKey = res.LastEvaluatedKey as Record<string, unknown> | undefined;
      } while (lastEvaluatedKey !== undefined);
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
