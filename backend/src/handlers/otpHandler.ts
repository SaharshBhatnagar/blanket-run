import type { Store } from '../store/storeInterface.js';
import type { ApiRequest } from '../types.js';
import type { HandlerResult } from './stateHandler.js';

interface OtpBody {
  actor?: unknown;
}

export async function handleGenerateOtp(
  req: ApiRequest,
  store: Store,
  bundleId: string,
): Promise<HandlerResult> {
  const body = (req.body ?? {}) as OtpBody;
  const actor = typeof body.actor === 'string' ? body.actor : undefined;

  const result = await store.generateDeliveryOtp({
    bundleId,
    actor,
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
      otp: result.otp,
      state: result.state,
    },
  };
}
