import { randomInt, randomUUID } from 'node:crypto';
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
        error: 'The requested relief pack was not found.',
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
        error: 'The selected shelter was not found.',
        state: this.snapshot(now),
      };
    }

    const leaseMinutes =
      typeof input.leaseMinutes === 'number' && Number.isFinite(input.leaseMinutes)
        ? Math.min(Math.max(input.leaseMinutes, 0.001), 120)
        : DEFAULT_LEASE_MINUTES;

    const isLeaseExpired =
      bundle.status === 'CLAIMED' &&
      bundle.leaseExpiresAt !== null &&
      bundle.leaseExpiresAt <= now;
    const isClaimableStatus = bundle.status === 'OPEN' || isLeaseExpired;
    const versionMatches = bundle.version === input.expectedVersion;

    if (!isClaimableStatus || !versionMatches) {
      let reason: string;
      if (bundle.status === 'DELIVERED') {
        const deliveredShelter = bundle.deliveredToShelterId
          ? this.shelters.get(bundle.deliveredToShelterId)?.name
          : undefined;
        reason = `${bundle.title} has already been delivered${deliveredShelter ? ` to ${deliveredShelter}` : ''}.`;
      } else if (bundle.status === 'CLAIMED' && !isLeaseExpired) {
        reason = `${bundle.title} is already claimed by ${bundle.claimedBy ?? 'another volunteer'}.`;
      } else {
        reason = `${bundle.title} was just updated by another volunteer. Please refresh and try again.`;
      }

      this.recordEvent({
        type: 'CONFLICT',
        message: `${volunteerName} could not claim ${bundle.title}: ${reason}`,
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
      handoverOtp: null,
      otpGeneratedAt: null,
    };
    this.bundles.set(updated.id, updated);

    this.recordEvent({
      type: isLeaseExpired ? 'RECLAIM' : 'CLAIM',
      message: isLeaseExpired
        ? `${volunteerName} reclaimed expired pickup for ${updated.title} (from ${previousClaimant ?? 'previous volunteer'}) heading to ${shelter.name}.`
        : `${volunteerName} claimed ${updated.title} (${updated.quantity} ${updated.itemType}) for ${shelter.name}.`,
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
        error: 'The requested relief pack was not found.',
        rerouteSuggestions: [],
        state: this.snapshot(now),
      };
    }

    const shelter = this.shelters.get(input.targetShelterId);
    if (!shelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The selected shelter was not found.',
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
          ? `${bundle.title} has already been delivered.`
          : `${bundle.title} must be claimed before delivery.`;
      return {
        ok: false,
        code: 'CONFLICT',
        error: reason,
        rerouteSuggestions: [],
        state: this.snapshot(now),
      };
    }

    const actor = volunteerName || bundle.claimedBy || 'Volunteer';

    if (bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now) {
      const reason = `Pickup window expired for ${bundle.title}. Reclaim the pack before confirming delivery.`;
      this.recordEvent({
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
        state: this.snapshot(now),
      };
    }

    if (shelter.neededCount === 0) {
      const suggestions = rankRerouteSuggestions(
        Array.from(this.shelters.values()),
        shelter.id,
        bundle.quantity,
      );
      const reason = `${shelter.name} is now full (0 needed). Reroute ${bundle.title} (${bundle.quantity} ${bundle.itemType}) to another shelter.`;

      this.recordEvent({
        type: 'REROUTE_ABORT',
        message: `Delivery paused for ${bundle.title} at ${shelter.name} (0 needed). ${suggestions.length} nearby option(s) suggested.`,
        actor,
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

    const nextNeeded = Math.max(0, shelter.neededCount - bundle.quantity);
    const providedOtp = (input.otp ?? '').trim();

    if (!bundle.handoverOtp) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: `Ask ${shelter.name} desk to generate a 4-digit handover code first.`,
        rerouteSuggestions: [],
        state: this.snapshot(now),
      };
    }

    if (!/^\d{4}$/.test(providedOtp)) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: `Enter the 4-digit handover code from ${shelter.name} desk.`,
        rerouteSuggestions: [],
        state: this.snapshot(now),
      };
    }

    if (providedOtp !== bundle.handoverOtp) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        error: `Invalid handover code. Check the 4-digit code with ${shelter.name} desk.`,
        rerouteSuggestions: [],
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
      handoverOtp: null,
      otpGeneratedAt: null,
    };
    const updatedShelter: Shelter = {
      ...shelter,
      neededCount: nextNeeded,
    };

    const previousShelterName =
      bundle.targetShelterId && bundle.targetShelterId !== shelter.id
        ? this.shelters.get(bundle.targetShelterId)?.name ?? 'previous shelter'
        : null;
    const reroutedNote = previousShelterName
      ? ` (rerouted from ${previousShelterName})`
      : '';

    this.bundles.set(updatedBundle.id, updatedBundle);
    this.shelters.set(updatedShelter.id, updatedShelter);

    this.recordEvent({
      type: 'DELIVER',
      message: `${actor} delivered ${updatedBundle.title} (${updatedBundle.quantity} ${updatedBundle.itemType}) to ${updatedShelter.name}${reroutedNote}. Remaining need: ${updatedShelter.neededCount}.`,
      actor,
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

  async generateDeliveryOtp(input: GenerateOtpInput): Promise<GenerateOtpResult> {
    const now = Date.now();
    const bundleId = input.bundleId.trim();

    if (!bundleId) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'bundleId is required and must be a non-empty string.',
        state: this.snapshot(now),
      };
    }

    const bundle = this.bundles.get(bundleId);
    if (!bundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The requested relief pack was not found.',
        state: this.snapshot(now),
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
        state: this.snapshot(now),
      };
    }

    if (bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `Pickup window expired for ${bundle.title}. Reclaim the pack before generating a handover code.`,
        state: this.snapshot(now),
      };
    }

    const targetShelter = bundle.targetShelterId
      ? this.shelters.get(bundle.targetShelterId)
      : undefined;

    if (!targetShelter) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `No active target shelter assigned for ${bundle.title}. Reroute before generating a handover code.`,
        state: this.snapshot(now),
      };
    }

    if (targetShelter.neededCount <= 0) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `${targetShelter.name} is full (0 needed). Reroute ${bundle.title} before generating a handover code.`,
        state: this.snapshot(now),
      };
    }

    const otp = String(randomInt(1000, 10000));
    const updated: Bundle = {
      ...bundle,
      handoverOtp: otp,
      otpGeneratedAt: now,
    };
    this.bundles.set(updated.id, updated);

    const actor = input.actor?.trim() || `${targetShelter.name} Desk`;
    this.recordEvent({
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
      bundle: { ...updated },
      otp,
      state: this.snapshot(now),
    };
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
        state: this.snapshot(now),
      };
    }

    if (!targetShelterId) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: 'targetShelterId is required and must be a non-empty string.',
        state: this.snapshot(now),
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
        state: this.snapshot(now),
      };
    }

    const bundle = this.bundles.get(bundleId);
    if (!bundle) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The requested relief pack was not found.',
        state: this.snapshot(now),
      };
    }

    const targetShelter = this.shelters.get(targetShelterId);
    if (!targetShelter) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'The selected shelter was not found.',
        rerouteSuggestions: rankRerouteSuggestions(
          Array.from(this.shelters.values()),
          targetShelterId,
          bundle.quantity,
        ),
        state: this.snapshot(now),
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
        state: this.snapshot(now),
      };
    }

    if (bundle.version !== input.expectedVersion) {
      const reason = `${bundle.title} was just updated by another volunteer. Please refresh and try again.`;
      this.recordEvent({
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
        state: this.snapshot(now),
      };
    }

    if (bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now) {
      const reason = `Pickup window expired for ${bundle.title}. Reclaim the pack before rerouting.`;
      this.recordEvent({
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
        state: this.snapshot(now),
      };
    }

    if (targetShelter.neededCount <= 0) {
      const suggestions = rankRerouteSuggestions(
        Array.from(this.shelters.values()),
        targetShelter.id,
        bundle.quantity,
      );
      const reason = `${targetShelter.name} is already full (0 needed). Choose another shelter.`;
      this.recordEvent({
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
        state: this.snapshot(now),
      };
    }

    const previousShelterName = bundle.targetShelterId
      ? this.shelters.get(bundle.targetShelterId)?.name ?? 'previous shelter'
      : 'previous shelter';
    const leaseExpiresAt = now + DEFAULT_LEASE_MINUTES * 60_000;

    const updated: Bundle = {
      ...bundle,
      version: bundle.version + 1,
      targetShelterId: targetShelter.id,
      leaseExpiresAt,
      handoverOtp: null,
      otpGeneratedAt: null,
    };
    this.bundles.set(updated.id, updated);

    this.recordEvent({
      type: 'REROUTE',
      message: `${actor} rerouted ${updated.title} from ${previousShelterName} to ${targetShelter.name}.`,
      actor,
      bundleId: updated.id,
      shelterId: targetShelter.id,
      statusCode: 200,
      timestamp: now,
      metadata: {
        version: updated.version,
        previousShelterId: bundle.targetShelterId,
        targetShelterId: targetShelter.id,
      },
    });

    return {
      ok: true,
      bundle: { ...updated },
      shelter: { ...targetShelter },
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
        error: 'The selected shelter was not found.',
        state: this.snapshot(now),
      };
    }

    if (
      typeof input.neededCount !== 'number' ||
      !Number.isInteger(input.neededCount) ||
      input.neededCount < 0 ||
      input.neededCount > shelter.totalCapacity
    ) {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        error: `neededCount must be an integer between 0 and ${shelter.totalCapacity}.`,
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
      message: `${updated.name} need updated from ${previous} to ${updated.neededCount}${updated.neededCount === 0 ? ' (marked full)' : ''}.`,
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
