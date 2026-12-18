import { randomUUID } from 'node:crypto';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import { routeRequest } from './router.js';
import { getStore } from './store/index.js';

function parseBody(event: APIGatewayProxyEventV2): unknown {
  if (!event.body) {
    return null;
  }
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf-8')
    : event.body;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function handler(
  event: APIGatewayProxyEventV2,
  context: Context,
): Promise<APIGatewayProxyStructuredResultV2> {
  const store = getStore();
  const method = event.requestContext?.http?.method ?? 'GET';
  const path = event.rawPath ?? '/';
  const requestId = context.awsRequestId || randomUUID();

  const response = await routeRequest(
    {
      method,
      path,
      body: parseBody(event),
      requestId,
    },
    store,
  );

  return {
    statusCode: response.statusCode,
    headers: response.headers,
    body: response.body === null ? '' : JSON.stringify(response.body),
  };
}
