import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`/api/${path}`, {
    method: init?.method ?? 'GET',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json as T;
}
export type Opt = { key: string; text: string };
export type Q = { id: string; stem: string; type: 'objective' | 'subjective'; marks: number; options: Opt[] | null; topic: string };
export type Ann = { start: number; end: number; status: 'correct' | 'incorrect' | 'partial'; explanation: string };
export type QResult = {
  question_id: string; type: 'objective' | 'subjective'; stem: string; topic: string; marks: number; max: number;
  selected?: string; correct?: string; options?: Opt[] | null; text?: string; seconds: number;
  points?: { criterion: string; marks: number; awarded: boolean }[]; annotations?: Ann[];
  missing?: string[]; incorrect_statements?: string[]; model_answer?: string | null;
  official?: boolean; notice?: string | null; unmarked?: boolean;
};
export type Results = { attempt_id: string; total: number; max: number; duration_seconds: number; questions: QResult[] };
