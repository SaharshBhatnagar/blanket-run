import type { StoreMode } from '../types.js';
import { DynamoStore } from './dynamoStore.js';
import { MemoryStore } from './memoryStore.js';
import type { Store } from './storeInterface.js';

let cachedStore: Store | null = null;
let cachedMode: StoreMode | null = null;

export function resolveStoreMode(): StoreMode {
  return process.env.STORE_MODE === 'dynamodb' ? 'dynamodb' : 'memory';
}

export function createStore(mode: StoreMode = resolveStoreMode()): Store {
  if (mode === 'dynamodb') {
    return new DynamoStore();
  }
  return new MemoryStore();
}

export function getStore(): Store {
  const mode = resolveStoreMode();
  if (!cachedStore || cachedMode !== mode) {
    cachedStore = createStore(mode);
    cachedMode = mode;
  }
  return cachedStore;
}

export type { Store } from './storeInterface.js';
export { MemoryStore } from './memoryStore.js';
export { DynamoStore } from './dynamoStore.js';
