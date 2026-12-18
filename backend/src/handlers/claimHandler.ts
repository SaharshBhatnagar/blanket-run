import type { Store } from '../store/storeInterface.js';
import type { ApiRequest } from '../types.js';
import type { HandlerResult } from './stateHandler.js';

interface ClaimBody {
  volunteerName?: unknown;
  targetShelterId?: unknown;
  expectedVersion?: unknown;
  leaseMinutes?: unknown;
}

export async function handleClaimBundle(
  req: ApiRequest,
  store: Store,
  bundleId: string,
): Promise<HandlerResult> {
  const body = (req.body ?? {}) as ClaimBody;

  if (typeof body.volunteerName !== 'string' || !body.volunteerName.trim()) {
    return {
      statusCode: 400,
      body: { error: 'volunteerName is required and must be a non-empty string.' },
    };
  }

  if (typeof body.targetShelterId !== 'string' || !body.targetShelterId.trim()) {
    return {
      statusCode: 400,
      body: { error: 'targetShelterId is required and must be a non-empty string.' },
    };
  }

  if (
    typeof body.expectedVersion !== 'number' ||
    !Number.isInteger(body.expectedVersion) ||
    body.expectedVersion < 1
  ) {
    return {
      statusCode: 400,
      body: { error: 'expectedVersion is required and must be a positive integer.' },
    };
  }

  const leaseMinutes =
    typeof body.leaseMinutes === 'number' && Number.isFinite(body.leaseMinutes)
      ? body.leaseMinutes
      : undefined;

  const result = await store.claimBundle({
    bundleId,
    volunteerName: body.volunteerName,
    targetShelterId: body.targetShelterId,
    expectedVersion: body.expectedVersion,
    leaseMinutes,
  });

  if (!result.ok) {
    const statusCode =
      result.code === 'NOT_FOUND' ? 404 : result.code === 'BAD_REQUEST' ? 400 : 409;
    return {
      statusCode,
      body: {
        error: result.error,
        state: result.state,
      },
    };
  }

  return {
    statusCode: 200,
    body: {
      bundle: result.bundle,
      reclaimed: result.reclaimed,
      state: result.state,
    },
  };
}
