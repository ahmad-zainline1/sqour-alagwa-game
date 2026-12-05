import type { ApiErrorCode } from '../../src/net/apiTypes';
import type { Env } from './env';

export const MAX_BODY_BYTES = 64 * 1024;

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: ApiErrorCode,
    message?: string
  ) {
    super(message ?? code);
  }
}

export const bad = (message: string) => new HttpError(400, 'bad_request', message);

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function empty(status = 204): Response {
  return new Response(null, { status });
}

export function errorResponse(err: HttpError): Response {
  return json({ error: err.code, message: err.message }, err.status);
}

function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

/** null = no Origin header (curl, server); false = an Origin we don't allow. */
export function checkOrigin(request: Request, env: Env): string | null | false {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  return allowedOrigins(env).includes(origin) ? origin : false;
}

export function withCors(response: Response, origin: string | null): Response {
  if (!origin) return response;
  const res = new Response(response.body, response);
  res.headers.set('Access-Control-Allow-Origin', origin);
  res.headers.append('Vary', 'Origin');
  return res;
}

export function preflight(origin: string): Response {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    },
  });
}

/**
 * Reads a JSON body of at most MAX_BODY_BYTES. Any Content-Type is accepted, because
 * navigator.sendBeacon can only send CORS-safelisted types such as text/plain.
 */
export async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, 'bad_request', 'body too large');
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY_BYTES) throw new HttpError(413, 'bad_request', 'body too large');
  if (buf.byteLength === 0) throw bad('empty body');
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw bad('invalid JSON');
  }
}
