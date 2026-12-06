import type { Handler } from '@netlify/functions';
import { z } from 'zod';
import { admin, getUser, json, limited } from './_lib';

const Params = z.object({
  subject_id: z.string().uuid(),
  form: z.coerce.number().int().min(4).max(5),
  topic_id: z.string().uuid().optional(),
  paper: z.coerce.number().int().min(1).max(3).optional(),
  type: z.enum(['objective', 'subjective']).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  count: z.coerce.number().int().min(1).max(60).default(10),
  mode: z.enum(['practice', 'full']).default('practice'),
});

// Starts an attempt: returns questions WITHOUT answer keys or marking schemes, and records the
// server-side start time and the exact question set so the browser cannot swap questions later.
export const handler: Handler = async (ev) => {
  if (ev.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  const user = await getUser(ev);
  if (!user) return json(401, { error: 'Sign in required' });
  if (limited(`q:${user.id}`, 30, 60_000)) return json(429, { error: 'Too many requests' });

  const p = Params.safeParse(ev.queryStringParameters ?? {});
  if (!p.success) return json(400, { error: 'Invalid parameters' });
  const f = p.data;
  const db = admin();

  let q = db
    .from('questions')
    .select('id,stem,type,marks,options,paper,difficulty,topics!inner(id,name,form,subject_id)')
    .eq('topics.subject_id', f.subject_id)
    .eq('topics.form', f.form)
    .eq('active', true);
  if (f.mode === 'practice') {
    if (f.topic_id) q = q.eq('topic_id', f.topic_id);
    if (f.difficulty) q = q.eq('difficulty', f.difficulty);
  }
  if (f.paper) q = q.eq('paper', f.paper);
  if (f.type) q = q.eq('type', f.type);

  const { data, error } = await q.limit(500);
  if (error) return json(500, { error: 'Could not load questions' });
  if (!data?.length) return json(404, { error: 'No questions match these filters yet' });

  const picked = [...data].sort(() => Math.random() - 0.5).slice(0, f.mode === 'full' ? 40 : f.count);
  const { data: attempt, error: aerr } = await db
    .from('attempts')
    .insert({
      user_id: user.id, subject_id: f.subject_id, mode: f.mode,
      question_ids: picked.map((x: any) => x.id),
      max_marks: picked.reduce((s: number, x: any) => s + x.marks, 0),
    })
    .select('id')
    .single();
  if (aerr) return json(500, { error: 'Could not start attempt' });

  return json(200, {
    attempt_id: attempt.id,
    questions: picked.map((x: any) => ({
      id: x.id, stem: x.stem, type: x.type, marks: x.marks, options: x.options, topic: x.topics.name,
    })),
  });
};
