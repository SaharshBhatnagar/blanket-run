import type { Store } from '../store/storeInterface.js';
import type { ApiRequest, SystemState } from '../types.js';
import type { HandlerResult } from './stateHandler.js';

export async function handleResetDemo(
  _req: ApiRequest,
  store: Store,
): Promise<HandlerResult<{ message: string; state: SystemState }>> {
  const state = await store.resetDemo();
  return {
    statusCode: 200,
    body: {
      message: 'Seed data restored for Delhi NCR winter dispatch.',
      state,
    },
  };
}
