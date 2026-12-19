import type { Store } from '../store/storeInterface.js';
import type { ApiRequest } from '../types.js';
import type { HandlerResult } from './stateHandler.js';

interface RerouteBody {
  volunteerName?: unknown;
  targetShelterId?: unknown;
  expectedVersion?: unknown;
}

export async function handleRerouteBundle(
  req: ApiRequest,
  store: Store,
  bundleId: string,
): Promise<HandlerResult> {
  const body = (req.body ?? {}) as RerouteBody;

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
    !Number.isFinite(body.expectedVersion) ||
    !Number.isInteger(body.expectedVersion) ||
    body.expectedVersion < 1
  ) {
    return {
      statusCode: 400,
      body: { error: 'expectedVersion is required and must be a positive integer.' },
    };
  }

  const result = await store.rerouteBundle({
    bundleId,
    volunteerName: body.volunteerName,
    targetShelterId: body.targetShelterId,
    expectedVersion: body.expectedVersion,
  });

  if (!result.ok) {
    const statusCode =
      result.code === 'NOT_FOUND' ? 404 : result.code === 'BAD_REQUEST' ? 400 : 409;
    return {
      statusCode,
      body: {
        error: result.error,
        rerouteSuggestions: result.rerouteSuggestions ?? [],
        state: result.state,
      },
    };
  }

  return {
    statusCode: 200,
    body: {
      bundle: result.bundle,
      shelter: result.shelter,
      state: result.state,
    },
  };
}
