import { createServer } from 'node:http';
import { handler } from './handler.js';

const allowedOrigins = new Set(['http://127.0.0.1:5173', 'http://localhost:5173']);
createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && !allowedOrigins.has(origin)) { response.writeHead(403).end(); return; }
  const cors = origin ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS', vary: 'Origin' } : {};
  if (request.method === 'OPTIONS') { response.writeHead(204, cors).end(); return; }
  const url = new URL(request.url, 'http://127.0.0.1:3001');
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > 8192) { response.writeHead(413, cors).end(); return; }
  }
  const result = await handler({ rawPath: url.pathname, queryStringParameters: Object.fromEntries(url.searchParams), headers: request.headers, body, requestContext: { http: { method: request.method } } });
  response.writeHead(result.statusCode, { ...result.headers, ...cors }).end(result.body);
}).listen(3001, '127.0.0.1', () => console.log('PlaceUp API: http://127.0.0.1:3001 (real Microsoft tokens and DynamoDB required)'));
