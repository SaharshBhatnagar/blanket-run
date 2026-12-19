import { CITY_LABEL, CITY_TEMP_C } from '../seed.js';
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
  RerouteSuggestion,
  Shelter,
  StoreMode,
  SystemMetrics,
  SystemState,
} from '../types.js';

export interface Store {
  readonly mode: StoreMode;
  getState(): Promise<SystemState>;
  claimBundle(input: ClaimInput): Promise<ClaimResult>;
  deliverBundle(input: DeliverInput): Promise<DeliverResult>;
  generateDeliveryOtp(input: GenerateOtpInput): Promise<GenerateOtpResult>;
  rerouteBundle(input: RerouteInput): Promise<RerouteResult>;
  updateShelterDemand(input: DemandUpdateInput): Promise<DemandUpdateResult>;
  resetDemo(): Promise<SystemState>;
}

export function calculateUrgencyScore(shelter: Shelter): number {
  if (shelter.neededCount <= 0) {
    return 0;
  }
  const coldFactor = Math.max(0, 10 - shelter.nightTempC) * 8;
  const needFactor = shelter.neededCount * 2;
  return Math.round(coldFactor + needFactor);
}

export function rankRerouteSuggestions(
  shelters: Shelter[],
  excludeShelterId: string,
  requiredQuantity: number,
): RerouteSuggestion[] {
  return shelters
    .filter((shelter) => shelter.id !== excludeShelterId && shelter.neededCount > 0)
    .map((shelter): RerouteSuggestion => {
      const urgencyScore = calculateUrgencyScore(shelter);
      const canFitFullBundle = shelter.neededCount >= requiredQuantity;
      const reason = canFitFullBundle
        ? `Night temp ${shelter.nightTempC}C with ${shelter.neededCount} unmet units (absorbs full bundle of ${requiredQuantity})`
        : `Night temp ${shelter.nightTempC}C with ${shelter.neededCount} unmet units (partial fit for ${requiredQuantity})`;
      return {
        shelterId: shelter.id,
        name: shelter.name,
        area: shelter.area,
        neededCount: shelter.neededCount,
        nightTempC: shelter.nightTempC,
        urgencyScore,
        canFitFullBundle,
        reason,
      };
    })
    .sort((a, b) => {
      if (a.canFitFullBundle !== b.canFitFullBundle) {
        return a.canFitFullBundle ? -1 : 1;
      }
      if (b.urgencyScore !== a.urgencyScore) {
        return b.urgencyScore - a.urgencyScore;
      }
      if (a.nightTempC !== b.nightTempC) {
        return a.nightTempC - b.nightTempC;
      }
      return b.neededCount - a.neededCount;
    });
}

export function computeMetrics(
  bundles: Bundle[],
  shelters: Shelter[],
  events: DispatchEvent[],
): SystemMetrics {
  let totalOpenBundles = 0;
  let totalClaimedBundles = 0;
  let totalDeliveredBundles = 0;
  let totalUnitsDelivered = 0;

  for (const bundle of bundles) {
    if (bundle.status === 'OPEN') {
      totalOpenBundles += 1;
    } else if (bundle.status === 'CLAIMED') {
      totalClaimedBundles += 1;
    } else {
      totalDeliveredBundles += 1;
      totalUnitsDelivered += bundle.quantity;
    }
  }

  const totalUnitsNeeded = shelters.reduce((sum, s) => sum + s.neededCount, 0);
  const conflictCount = events.filter(
    (event) => event.type === 'CONFLICT' || event.type === 'REROUTE_ABORT',
  ).length;

  return {
    totalOpenBundles,
    totalClaimedBundles,
    totalDeliveredBundles,
    totalUnitsNeeded,
    totalUnitsDelivered,
    conflictCount,
  };
}

export function buildSystemState(
  hubs: Hub[],
  bundles: Bundle[],
  shelters: Shelter[],
  events: DispatchEvent[],
  now: number = Date.now(),
): SystemState {
  const sortedHubs = [...hubs].sort((a, b) => a.orbitAngle - b.orbitAngle);
  const sortedBundles = [...bundles].sort((a, b) => a.id.localeCompare(b.id));
  const sortedShelters = [...shelters].sort((a, b) => a.orbitAngle - b.orbitAngle);
  const sortedEvents = [...events]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 60);

  return {
    cityTempC: CITY_TEMP_C,
    cityLabel: CITY_LABEL,
    serverTime: now,
    hubs: sortedHubs,
    bundles: sortedBundles,
    shelters: sortedShelters,
    events: sortedEvents,
    metrics: computeMetrics(sortedBundles, sortedShelters, sortedEvents),
  };
}
