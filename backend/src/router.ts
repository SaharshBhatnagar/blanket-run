import { performance } from 'node:perf_hooks';
import { handleClaimBundle } from './handlers/claimHandler.js';
import { handleDeliverBundle } from './handlers/deliverHandler.js';
import { handleUpdateDemand } from './handlers/demandHandler.js';
import { handleGenerateOtp } from './handlers/otpHandler.js';
import { handleRerouteBundle } from './handlers/rerouteHandler.js';
import { handleResetDemo } from './handlers/resetHandler.js';
import { handleGetState } from './handlers/stateHandler.js';
import type { Store } from './store/storeInterface.js';
import type { ApiRequest, ApiResponse } from './types.js';

const BASE_CORS_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,X-Request-Id',
  'Access-Control-Expose-Headers': 'X-Request-Id,X-Store-Mode,X-Latency-Ms',
};

function normalizePath(rawPath: string): string {
  const withoutQuery = rawPath.split('?')[0] ?? '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || '/';
}

export async function routeRequest(
  req: ApiRequest,
  store: Store,
): Promise<ApiResponse> {
  const startedAt = performance.now();
  const method = req.method.toUpperCase();
  const path = normalizePath(req.path);

  const finalize = (statusCode: number, body: unknown): ApiResponse => {
    const latencyMs = Math.max(0.1, performance.now() - startedAt);
    return {
      statusCode,
      headers: {
        ...BASE_CORS_HEADERS,
        'X-Request-Id': req.requestId,
        'X-Store-Mode': store.mode,
        'X-Latency-Ms': latencyMs.toFixed(1),
      },
      body,
    };
  };

  try {
    if (method === 'OPTIONS') {
      return finalize(204, null);
    }

    if (method === 'GET' && path === '/api/state') {
      const result = await handleGetState(req, store);
      return finalize(result.statusCode, result.body);
    }

    if (method === 'GET' && path === '/health') {
      return finalize(200, {
        status: 'ok',
        storeMode: store.mode,
        timestamp: Date.now(),
      });
    }

    const claimMatch = /^\/api\/bundles\/([^/]+)\/claim$/.exec(path);
    if (method === 'POST' && claimMatch?.[1]) {
      const bundleId = decodeURIComponent(claimMatch[1]);
      const result = await handleClaimBundle(req, store, bundleId);
      return finalize(result.statusCode, result.body);
    }

    const deliverMatch = /^\/api\/bundles\/([^/]+)\/deliver$/.exec(path);
    if (method === 'POST' && deliverMatch?.[1]) {
      const bundleId = decodeURIComponent(deliverMatch[1]);
      const result = await handleDeliverBundle(req, store, bundleId);
      return finalize(result.statusCode, result.body);
    }

    const otpMatch = /^\/api\/bundles\/([^/]+)\/otp$/.exec(path);
    if (method === 'POST' && otpMatch?.[1]) {
      const bundleId = decodeURIComponent(otpMatch[1]);
      const result = await handleGenerateOtp(req, store, bundleId);
      return finalize(result.statusCode, result.body);
    }

    const rerouteMatch = /^\/api\/bundles\/([^/]+)\/reroute$/.exec(path);
    if (method === 'POST' && rerouteMatch?.[1]) {
      const bundleId = decodeURIComponent(rerouteMatch[1]);
      const result = await handleRerouteBundle(req, store, bundleId);
      return finalize(result.statusCode, result.body);
    }

    const demandMatch = /^\/api\/shelters\/([^/]+)\/demand$/.exec(path);
    if (method === 'PATCH' && demandMatch?.[1]) {
      const shelterId = decodeURIComponent(demandMatch[1]);
      const result = await handleUpdateDemand(req, store, shelterId);
      return finalize(result.statusCode, result.body);
    }

    if (method === 'POST' && path === '/api/demo/reset') {
      const result = await handleResetDemo(req, store);
      return finalize(result.statusCode, result.body);
    }

    return finalize(404, {
      error: `Route not found: ${method} ${path}`,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected internal server error.';
    return finalize(500, {
      error: message,
    });
  }
}
