import type { Handler } from '@netlify/functions';
import { admin, getUser, json } from './_lib';

// Returns a previously submitted attempt (owner only) for review.
export const handler: Handler = async (ev) => {
  const user = await getUser(ev);
  if (!user) return json(401, { error: 'Sign in required' });
  const id = ev.queryStringParameters?.attempt_id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: 'Invalid attempt id' });
  const db = admin();
  const { data: a } = await db.from('attempts').select('*').eq('id', id).eq('user_id', user.id).single();
  if (!a || !a.submitted_at) return json(404, { error: 'Not found' });
  const { data: rows } = await db.from('attempt_answers').select('feedback').eq('attempt_id', id);
  return json(200, { attempt_id: id, total: a.total_marks, max: a.max_marks, duration_seconds: a.duration_seconds, questions: (rows ?? []).map((r: any) => r.feedback) });
};
