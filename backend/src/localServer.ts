import { randomUUID } from 'node:crypto';
import {
  type IncomingMessage,
  type Server,
  type ServerResponse,
  createServer,
} from 'node:http';
import { pathToFileURL } from 'node:url';
import { routeRequest } from './router.js';
import { getStore } from './store/index.js';
import type { Store } from './store/storeInterface.js';

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(null);
      }
    });
    req.on('error', reject);
  });
}

export function createLocalServer(store: Store = getStore()): Server {
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const method = req.method ?? 'GET';
    const url = req.url ?? '/';
    const headerReqId = req.headers['x-request-id'];
    const requestId =
      typeof headerReqId === 'string' && headerReqId.trim()
        ? headerReqId.trim()
        : randomUUID();

    const body =
      method === 'POST' || method === 'PATCH' || method === 'PUT'
        ? await readJsonBody(req)
        : null;

    const response = await routeRequest(
      {
        method,
        path: url,
        body,
        requestId,
      },
      store,
    );

    res.writeHead(response.statusCode, response.headers);
    if (response.body === null) {
      res.end();
    } else {
      res.end(JSON.stringify(response.body));
    }
  });
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const port = Number(process.env.PORT ?? 3001);
  const store = getStore();
  const server = createLocalServer(store);
  server.listen(port, () => {
    console.log(
      `[BlanketRun] Local API listening on http://localhost:${port} (STORE_MODE=${store.mode})`,
    );
  });
}
