import type { Store } from '../store/storeInterface.js';
import type { ApiRequest, SystemState } from '../types.js';

export interface HandlerResult<T = unknown> {
  statusCode: number;
  body: T;
}

export async function handleGetState(
  _req: ApiRequest,
  store: Store,
): Promise<HandlerResult<SystemState>> {
  const state = await store.getState();
  return {
    statusCode: 200,
    body: state,
  };
}
