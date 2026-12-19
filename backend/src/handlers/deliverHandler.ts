import type { Store } from '../store/storeInterface.js';
import type { ApiRequest } from '../types.js';
import type { HandlerResult } from './stateHandler.js';

interface DeliverBody {
  volunteerName?: unknown;
  targetShelterId?: unknown;
  otp?: unknown;
}

export async function handleDeliverBundle(
  req: ApiRequest,
  store: Store,
  bundleId: string,
): Promise<HandlerResult> {
  const body = (req.body ?? {}) as DeliverBody;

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

  const otp = typeof body.otp === 'string' ? body.otp : undefined;

  const result = await store.deliverBundle({
    bundleId,
    volunteerName: body.volunteerName,
    targetShelterId: body.targetShelterId,
    otp,
  });

  if (!result.ok) {
    const statusCode =
      result.code === 'NOT_FOUND'
        ? 404
        : result.code === 'BAD_REQUEST'
          ? 400
          : result.code === 'FORBIDDEN'
            ? 403
            : 409;
    return {
      statusCode,
      body: {
        error: result.error,
        rerouteSuggestions: result.rerouteSuggestions,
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
