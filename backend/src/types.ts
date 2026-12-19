export type BundleStatus = 'OPEN' | 'CLAIMED' | 'DELIVERED';

export type BundleItemType = 'Blankets' | 'Jackets' | 'Thermal Kits';

export type StoreMode = 'memory' | 'dynamodb';

export type EventType =
  | 'CLAIM'
  | 'CONFLICT'
  | 'RECLAIM'
  | 'DELIVER'
  | 'DEMAND_UPDATE'
  | 'OTP_GENERATED'
  | 'REROUTE'
  | 'REROUTE_ABORT'
  | 'RESET';

export interface Hub {
  id: string;
  name: string;
  area: string;
  volunteerLead: string;
  orbitAngle: number;
  status: 'ACTIVE';
}

export interface Shelter {
  id: string;
  name: string;
  area: string;
  nightTempC: number;
  neededCount: number;
  totalCapacity: number;
  contactPerson: string;
  orbitAngle: number;
}

export interface Bundle {
  id: string;
  hubId: string;
  title: string;
  itemType: BundleItemType;
  quantity: number;
  status: BundleStatus;
  version: number;
  claimedBy: string | null;
  targetShelterId: string | null;
  claimedAt: number | null;
  leaseExpiresAt: number | null;
  deliveredAt: number | null;
  deliveredToShelterId: string | null;
  handoverOtp: string | null;
  otpGeneratedAt: number | null;
}

export interface DispatchEvent {
  id: string;
  type: EventType;
  message: string;
  actor: string;
  statusCode: number;
  timestamp: number;
  bundleId?: string;
  shelterId?: string;
  ttl?: number;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface SystemMetrics {
  totalOpenBundles: number;
  totalClaimedBundles: number;
  totalDeliveredBundles: number;
  totalUnitsNeeded: number;
  totalUnitsDelivered: number;
  conflictCount: number;
}

export interface SystemState {
  cityTempC: number;
  cityLabel: string;
  serverTime: number;
  hubs: Hub[];
  bundles: Bundle[];
  shelters: Shelter[];
  events: DispatchEvent[];
  metrics: SystemMetrics;
}

export interface RerouteSuggestion {
  shelterId: string;
  name: string;
  area: string;
  neededCount: number;
  nightTempC: number;
  urgencyScore: number;
  canFitFullBundle: boolean;
  reason: string;
}

export interface ClaimInput {
  bundleId: string;
  volunteerName: string;
  targetShelterId: string;
  expectedVersion: number;
  leaseMinutes?: number;
}

export type ClaimResult =
  | {
      ok: true;
      bundle: Bundle;
      reclaimed: boolean;
      state: SystemState;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'BAD_REQUEST' | 'CONFLICT';
      error: string;
      state: SystemState;
    };

export interface DeliverInput {
  bundleId: string;
  volunteerName: string;
  targetShelterId: string;
  otp?: string;
}

export type DeliverResult =
  | {
      ok: true;
      bundle: Bundle;
      shelter: Shelter;
      state: SystemState;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'BAD_REQUEST' | 'FORBIDDEN' | 'CONFLICT';
      error: string;
      rerouteSuggestions: RerouteSuggestion[];
      state: SystemState;
    };

export interface GenerateOtpInput {
  bundleId: string;
  actor?: string;
}

export type GenerateOtpResult =
  | {
      ok: true;
      bundle: Bundle;
      otp: string;
      state: SystemState;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'BAD_REQUEST' | 'CONFLICT';
      error: string;
      state: SystemState;
    };

export interface DemandUpdateInput {
  shelterId: string;
  neededCount: number;
  actor?: string;
}

export interface RerouteInput {
  bundleId: string;
  volunteerName: string;
  targetShelterId: string;
  expectedVersion: number;
}

export type RerouteResult =
  | {
      ok: true;
      bundle: Bundle;
      shelter: Shelter;
      state: SystemState;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'BAD_REQUEST' | 'CONFLICT';
      error: string;
      rerouteSuggestions?: RerouteSuggestion[];
      state: SystemState;
    };

export type DemandUpdateResult =
  | {
      ok: true;
      shelter: Shelter;
      state: SystemState;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'BAD_REQUEST';
      error: string;
      state: SystemState;
    };

export interface ApiResponse<T = unknown> {
  statusCode: number;
  headers: Record<string, string>;
  body: T;
}

export interface ApiRequest {
  method: string;
  path: string;
  body: unknown;
  requestId: string;
}
