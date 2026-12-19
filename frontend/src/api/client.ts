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

export interface ResponseTelemetry {
  requestId: string;
  storeMode: StoreMode | string;
  latencyMs: number;
  statusCode: number;
  method: string;
  path: string;
  timestamp: number;
}

export interface ApiEnvelope<T> {
  ok: boolean;
  status: number;
  data: T;
  telemetry: ResponseTelemetry;
}

export interface ClaimSuccessBody {
  bundle: Bundle;
  reclaimed: boolean;
  state: SystemState;
}

export interface ClaimErrorBody {
  error: string;
  state?: SystemState;
}

export interface DeliverSuccessBody {
  bundle: Bundle;
  shelter: Shelter;
  state: SystemState;
}

export interface DeliverErrorBody {
  error: string;
  rerouteSuggestions?: RerouteSuggestion[];
  state?: SystemState;
}

export interface RerouteSuccessBody {
  bundle: Bundle;
  shelter: Shelter;
  state: SystemState;
}

export interface RerouteErrorBody {
  error: string;
  rerouteSuggestions?: RerouteSuggestion[];
  state?: SystemState;
}

export interface GenerateOtpSuccessBody {
  bundle: Bundle;
  otp: string;
  state: SystemState;
}

export interface GenerateOtpErrorBody {
  error: string;
  state?: SystemState;
}

export interface DemandSuccessBody {
  shelter: Shelter;
  state: SystemState;
}

export interface ResetSuccessBody {
  message: string;
  state: SystemState;
}

export interface RaceAttemptResult {
  attemptIndex: number;
  volunteerName: string;
  status: number;
  latencyMs: number;
  requestId: string;
  version: number | null;
  outcome: 'WON' | 'CONFLICT' | 'ERROR';
  message: string;
}

const RAW_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const API_BASE = RAW_BASE.trim().replace(/\/+$/, '');

function buildUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

function parseTelemetry(
  res: Response,
  method: string,
  path: string,
  fallbackLatencyMs: number,
): ResponseTelemetry {
  const headerLatency = Number(res.headers.get('x-latency-ms'));
  const latencyMs =
    Number.isFinite(headerLatency) && headerLatency > 0 ? headerLatency : fallbackLatencyMs;
  const storeMode = res.headers.get('x-store-mode')?.trim() || 'memory';
  const requestId = res.headers.get('x-request-id')?.trim() || 'local-req';
  return {
    requestId,
    storeMode,
    latencyMs: Number(latencyMs.toFixed(1)),
    statusCode: res.status,
    method,
    path,
    timestamp: Date.now(),
  };
}

async function requestJson<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
): Promise<ApiEnvelope<T>> {
  const startedAt = performance.now();
  const res = await fetch(buildUrl(path), {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const elapsed = Math.max(0.1, performance.now() - startedAt);
  const telemetry = parseTelemetry(res, method, path, elapsed);

  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = { error: text };
    }
  }

  return {
    ok: res.ok,
    status: res.status,
    data: data as T,
    telemetry,
  };
}

export async function fetchState(): Promise<ApiEnvelope<SystemState>> {
  return requestJson<SystemState>('GET', '/api/state');
}

export async function claimBundle(params: {
  bundleId: string;
  volunteerName: string;
  targetShelterId: string;
  expectedVersion: number;
  leaseMinutes?: number;
}): Promise<ApiEnvelope<ClaimSuccessBody & ClaimErrorBody>> {
  const path = `/api/bundles/${encodeURIComponent(params.bundleId)}/claim`;
  return requestJson<ClaimSuccessBody & ClaimErrorBody>('POST', path, {
    volunteerName: params.volunteerName,
    targetShelterId: params.targetShelterId,
    expectedVersion: params.expectedVersion,
    leaseMinutes: params.leaseMinutes,
  });
}

export async function deliverBundle(params: {
  bundleId: string;
  volunteerName: string;
  targetShelterId: string;
  otp?: string;
}): Promise<ApiEnvelope<DeliverSuccessBody & DeliverErrorBody>> {
  const path = `/api/bundles/${encodeURIComponent(params.bundleId)}/deliver`;
  const payload: { volunteerName: string; targetShelterId: string; otp?: string } = {
    volunteerName: params.volunteerName,
    targetShelterId: params.targetShelterId,
  };
  if (params.otp !== undefined) {
    payload.otp = params.otp;
  }
  return requestJson<DeliverSuccessBody & DeliverErrorBody>('POST', path, payload);
}

export async function rerouteBundle(params: {
  bundleId: string;
  volunteerName: string;
  targetShelterId: string;
  expectedVersion: number;
}): Promise<ApiEnvelope<RerouteSuccessBody & RerouteErrorBody>> {
  const path = `/api/bundles/${encodeURIComponent(params.bundleId)}/reroute`;
  return requestJson<RerouteSuccessBody & RerouteErrorBody>('POST', path, {
    volunteerName: params.volunteerName,
    targetShelterId: params.targetShelterId,
    expectedVersion: params.expectedVersion,
  });
}

export async function generateDeliveryOtp(params: {
  bundleId: string;
  actor?: string;
}): Promise<ApiEnvelope<GenerateOtpSuccessBody & GenerateOtpErrorBody>> {
  const path = `/api/bundles/${encodeURIComponent(params.bundleId)}/otp`;
  return requestJson<GenerateOtpSuccessBody & GenerateOtpErrorBody>('POST', path, {
    actor: params.actor ?? 'Shelter Desk',
  });
}

export async function updateShelterDemand(params: {
  shelterId: string;
  neededCount: number;
  actor?: string;
}): Promise<ApiEnvelope<DemandSuccessBody & { error?: string; state?: SystemState }>> {
  const path = `/api/shelters/${encodeURIComponent(params.shelterId)}/demand`;
  return requestJson<DemandSuccessBody & { error?: string; state?: SystemState }>('PATCH', path, {
    neededCount: params.neededCount,
    actor: params.actor ?? 'Field Coordinator',
  });
}

export async function resetDemo(): Promise<ApiEnvelope<ResetSuccessBody>> {
  return requestJson<ResetSuccessBody>('POST', '/api/demo/reset');
}
