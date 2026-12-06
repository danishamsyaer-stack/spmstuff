import { createClient } from '@supabase/supabase-js';
import type { HandlerEvent, HandlerResponse } from '@netlify/functions';

export const admin = () =>
  createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

export const json = (statusCode: number, body: unknown): HandlerResponse => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  body: JSON.stringify(body),
});

export async function getUser(ev: HandlerEvent) {
  const token = ev.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error ? null : data.user;
}

// Best-effort per-instance rate limit. Serverless instances do not share memory, so submit.ts
// also enforces a database-backed limit (attempts per hour).
const hits = new Map<string, number[]>();
export function limited(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}
