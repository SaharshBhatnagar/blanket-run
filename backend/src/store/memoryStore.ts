import { randomUUID } from 'node:crypto';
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

const MAX_EVENTS = 120;

export class MemoryStore implements Store {
  readonly mode = 'memory' as const;

  private hubs: Hub[] = [];
  private bundles: Map<string, Bundle> = new Map();
  private shelters: Map<string, Shelter> = new Map();
  private events: DispatchEvent[] = [];

  constructor() {
    this.seedInPlace();
  }

  private seedInPlace(): void {
    const now = Date.now();
    this.hubs = createSeedHubs();
    this.bundles = new Map(createSeedBundles().map((b) => [b.id, { ...b }]));
    this.shelters = new Map(createSeedShelters().map((s) => [s.id, { ...s }]));
    this.events = createSeedEvents(now);
  }

  private snapshot(now: number = Date.now()): SystemState {
    const hubs = this.hubs.map((h) => ({ ...h }));
    const bundles = Array.from(this.bundles.values(), (b) => ({ ...b }));
    const shelters = Array.from(this.shelters.values(), (s) => ({ ...s }));
    const events = this.events.map((e) => ({ ...e }));
    return buildSystemState(hubs, bundles, shelters, events, now);
  }

  private recordEvent(
    event: Omit<DispatchEvent, 'id' | 'ttl'>,
  ): DispatchEvent {
    const entry: DispatchEvent = {
      ...event,
      id: `evt-${event.timestamp}-${randomUUID().slice(0, 8)}`,
      ttl: Math.floor(event.timestamp / 1000) + EVENT_TTL_SECONDS,
    };
    this.events.unshift(entry);
    if (this.events.length > MAX_EVENTS) {
      this.events.length = MAX_EVENTS;
    }
    return entry;
  }

  async getState(): Promise<SystemState> {
    return this.snapshot();
  }

  async claimBundle(input: ClaimInput): Promise<ClaimResult> {
    const now = Date.now();
    const volunteerName = input.volunteerName.trim();
    const bundle = this.bundles.get(input.bundleId);

    if (!bundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Bundle ${input.bundleId} was not found.`,
        state: this.snapshot(now),
      };
    }

    if (!volunteerName) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'Volunteer name is required.',
        state: this.snapshot(now),
      };
    }

    const shelter = this.shelters.get(input.targetShelterId);
    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Target shelter ${input.targetShelterId} was not found.`,
        state: this.snapshot(now),
      };
    }

    const leaseMinutes =
      typeof input.leaseMinutes === 'number' && Number.isFinite(input.leaseMinutes)
        ? Math.min(Math.max(input.leaseMinutes, 0.001), 120)
        : DEFAULT_LEASE_MINUTES;

    // Mirror DynamoDB ConditionExpression:
    // (#status = :open OR (#status = :claimed AND leaseExpiresAt <= :now)) AND #version = :expectedVersion
    const isLeaseExpired =
      bundle.status === 'CLAIMED' &&
      bundle.leaseExpiresAt !== null &&
      bundle.leaseExpiresAt <= now;
    const isClaimableStatus = bundle.status === 'OPEN' || isLeaseExpired;
    const versionMatches = bundle.version === input.expectedVersion;

    if (!isClaimableStatus || !versionMatches) {
      let reason: string;
      if (bundle.status === 'DELIVERED') {
        reason = `Bundle ${bundle.id} has already been delivered to ${bundle.deliveredToShelterId}.`;
      } else if (!versionMatches) {
        reason = `Optimistic lock conflict on ${bundle.id}: expected version v${input.expectedVersion}, current is v${bundle.version}.`;
      } else {
        const remainingSec = bundle.leaseExpiresAt
          ? Math.max(0, Math.ceil((bundle.leaseExpiresAt - now) / 1000))
          : 0;
        reason = `Bundle ${bundle.id} is actively claimed by ${bundle.claimedBy} (${remainingSec}s remaining on lease).`;
      }

      this.recordEvent({
        type: 'CONFLICT',
        message: `${volunteerName} rejected on ${bundle.id}: ${reason}`,
        actor: volunteerName,
        bundleId: bundle.id,
        shelterId: input.targetShelterId,
        statusCode: 409,
        timestamp: now,
        metadata: {
          expectedVersion: input.expectedVersion,
          actualVersion: bundle.version,
          bundleStatus: bundle.status,
        },
      });

      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        state: this.snapshot(now),
      };
    }

    const previousClaimant = bundle.claimedBy;
    const updated: Bundle = {
      ...bundle,
      status: 'CLAIMED',
      version: bundle.version + 1,
      claimedBy: volunteerName,
      targetShelterId: input.targetShelterId,
      claimedAt: now,
      leaseExpiresAt: now + Math.round(leaseMinutes * 60_000),
    };
    this.bundles.set(updated.id, updated);

    this.recordEvent({
      type: isLeaseExpired ? 'RECLAIM' : 'CLAIM',
      message: isLeaseExpired
        ? `${volunteerName} reclaimed expired lease on ${updated.id} (from ${previousClaimant ?? 'unknown'}) targeting ${shelter.name} [v${updated.version}].`
        : `${volunteerName} claimed ${updated.id} (${updated.quantity} ${updated.itemType}) for ${shelter.name} [v${updated.version}].`,
      actor: volunteerName,
      bundleId: updated.id,
      shelterId: shelter.id,
      statusCode: 200,
      timestamp: now,
      metadata: {
        version: updated.version,
        leaseMinutes,
        reclaimed: isLeaseExpired,
      },
    });

    return {
      ok: true,
      bundle: { ...updated },
      reclaimed: isLeaseExpired,
      state: this.snapshot(now),
    };
  }

  async deliverBundle(input: DeliverInput): Promise<DeliverResult> {
    const now = Date.now();
    const volunteerName = input.volunteerName.trim();
    const bundle = this.bundles.get(input.bundleId);

    if (!bundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Bundle ${input.bundleId} was not found.`,
        rerouteSuggestions: [],
        state: this.snapshot(now),
      };
    }

    const shelter = this.shelters.get(input.targetShelterId);
    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Target shelter ${input.targetShelterId} was not found.`,
        rerouteSuggestions: rankRerouteSuggestions(
          Array.from(this.shelters.values()),
          input.targetShelterId,
          bundle.quantity,
        ),
        state: this.snapshot(now),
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
        state: this.snapshot(now),
      };
    }

    if (bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now) {
      const reason = `Lease expired for ${bundle.id}. Reclaim the bundle before confirming delivery.`;
      this.recordEvent({
        type: 'CONFLICT',
        message: `${volunteerName || 'Volunteer'} delivery aborted on ${bundle.id}: lease expired.`,
        actor: volunteerName || 'Volunteer',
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
        state: this.snapshot(now),
      };
    }

    // Mirror DynamoDB TransactWriteCommand condition: shelter neededCount >= bundle.quantity
    if (shelter.neededCount < bundle.quantity) {
      const suggestions = rankRerouteSuggestions(
        Array.from(this.shelters.values()),
        shelter.id,
        bundle.quantity,
      );
      const reason =
        shelter.neededCount === 0
          ? `Transaction aborted: ${shelter.name} just reached 0 unmet need. Reroute ${bundle.quantity} ${bundle.itemType} to another shelter.`
          : `Transaction aborted: ${shelter.name} only needs ${shelter.neededCount} units, which is less than bundle size ${bundle.quantity}.`;

      this.recordEvent({
        type: 'REROUTE_ABORT',
        message: `Delivery aborted for ${bundle.id} at ${shelter.name} (needed ${shelter.neededCount}, bundle ${bundle.quantity}). ${suggestions.length} reroute option(s) ranked.`,
        actor: volunteerName || bundle.claimedBy || 'Volunteer',
        bundleId: bundle.id,
        shelterId: shelter.id,
        statusCode: 409,
        timestamp: now,
        metadata: {
          shelterNeeded: shelter.neededCount,
          bundleQty: bundle.quantity,
          rerouteCount: suggestions.length,
        },
      });

      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        rerouteSuggestions: suggestions,
        state: this.snapshot(now),
      };
    }

    const updatedBundle: Bundle = {
      ...bundle,
      status: 'DELIVERED',
      version: bundle.version + 1,
      targetShelterId: shelter.id,
      deliveredAt: now,
      deliveredToShelterId: shelter.id,
    };
    const updatedShelter: Shelter = {
      ...shelter,
      neededCount: shelter.neededCount - bundle.quantity,
    };

    // Atomic commit (synchronous in single-threaded JS)
    this.bundles.set(updatedBundle.id, updatedBundle);
    this.shelters.set(updatedShelter.id, updatedShelter);

    const reroutedNote =
      bundle.targetShelterId && bundle.targetShelterId !== shelter.id
        ? ` (rerouted from ${bundle.targetShelterId})`
        : '';

    this.recordEvent({
      type: 'DELIVER',
      message: `${volunteerName || updatedBundle.claimedBy || 'Volunteer'} delivered ${updatedBundle.id} (${updatedBundle.quantity} ${updatedBundle.itemType}) to ${updatedShelter.name}${reroutedNote}. Remaining need: ${updatedShelter.neededCount}.`,
      actor: volunteerName || updatedBundle.claimedBy || 'Volunteer',
      bundleId: updatedBundle.id,
      shelterId: updatedShelter.id,
      statusCode: 200,
      timestamp: now,
      metadata: {
        version: updatedBundle.version,
        deliveredQty: updatedBundle.quantity,
        remainingNeed: updatedShelter.neededCount,
      },
    });

    return {
      ok: true,
      bundle: { ...updatedBundle },
      shelter: { ...updatedShelter },
      state: this.snapshot(now),
    };
  }

  async updateShelterDemand(input: DemandUpdateInput): Promise<DemandUpdateResult> {
    const now = Date.now();
    const shelter = this.shelters.get(input.shelterId);
    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Shelter ${input.shelterId} was not found.`,
        state: this.snapshot(now),
      };
    }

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
        state: this.snapshot(now),
      };
    }

    const previous = shelter.neededCount;
    const updated: Shelter = {
      ...shelter,
      neededCount: input.neededCount,
    };
    this.shelters.set(updated.id, updated);

    const actor = input.actor?.trim() || 'Field Coordinator';
    this.recordEvent({
      type: 'DEMAND_UPDATE',
      message: `${updated.name} demand updated from ${previous} to ${updated.neededCount}${updated.neededCount === 0 ? ' (marked full)' : ''}.`,
      actor,
      shelterId: updated.id,
      statusCode: 200,
      timestamp: now,
      metadata: {
        previousNeeded: previous,
        neededCount: updated.neededCount,
      },
    });

    return {
      ok: true,
      shelter: { ...updated },
      state: this.snapshot(now),
    };
  }

  async resetDemo(): Promise<SystemState> {
    this.seedInPlace();
    return this.snapshot();
  }
}
