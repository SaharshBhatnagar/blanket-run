import type { Store } from '../store/storeInterface.js';
import type { ApiRequest } from '../types.js';
import type { HandlerResult } from './stateHandler.js';

interface DemandBody {
  neededCount?: unknown;
  actor?: unknown;
}

export async function handleUpdateDemand(
  req: ApiRequest,
  store: Store,
  shelterId: string,
): Promise<HandlerResult> {
  const body = (req.body ?? {}) as DemandBody;

  if (
    typeof body.neededCount !== 'number' ||
    !Number.isInteger(body.neededCount) ||
    body.neededCount < 0 ||
    body.neededCount > 500
  ) {
    return {
      statusCode: 400,
      body: { error: 'neededCount must be an integer between 0 and 500.' },
    };
  }

  const actor = typeof body.actor === 'string' ? body.actor : undefined;

  const result = await store.updateShelterDemand({
    shelterId,
    neededCount: body.neededCount,
    actor,
  });

  if (!result.ok) {
    return {
      statusCode: result.code === 'NOT_FOUND' ? 404 : 400,
      body: {
        error: result.error,
        state: result.state,
      },
    };
  }

  return {
    statusCode: 200,
    body: {
      shelter: result.shelter,
      state: result.state,
    },
  };
}
