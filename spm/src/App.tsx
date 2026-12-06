import { useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, api, Q, QResult, Results, Ann } from './lib';

const card = 'rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900';
const btn = 'rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50';
const primary = `${btn} bg-stone-900 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300`;
const ghost = `${btn} border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800`;
const input = 'rounded-md border border-stone-300 dark:border-stone-700 bg-transparent px-3 py-2 text-sm';
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [dark, setDark] = useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const [view, setView] = useState<'setup' | 'exam' | 'results'>('setup');
  const [exam, setExam] = useState<{ attempt_id: string; questions: Q[]; subject: string } | null>(null);
  const [results, setResults] = useState<Results | null>(null);

  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (!ready) return null;

  return (
    <div className="min-h-screen">
      {view !== 'exam' && (
        <header className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <span className="font-semibold">SPM Exam Practice</span>
          <div className="flex gap-2">
            <button className={ghost} onClick={() => setDark(!dark)}>{dark ? 'Light' : 'Dark'}</button>
            {session && <button className={ghost} onClick={() => supabase.auth.signOut()}>Sign out</button>}
          </div>
        </header>
      )}
      {!session ? <Auth /> : view === 'setup' ? (
        <Setup onStart={(e) => { setExam(e); setView('exam'); }} onOpen={(r) => { setResults(r); setView('results'); }} />
      ) : view === 'exam' && exam ? (
        <Exam exam={exam} onDone={(r) => { setResults(r); setView('results'); }} />
      ) : results ? (
        <ResultsView r={results} onBack={() => setView('setup')} />
      ) : null}
    </div>
  );
}

function Auth() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in'); const [msg, setMsg] = useState('');
  async function go() {
    const { error } = mode === 'in' ? await supabase.auth.signInWithPassword({ email, password: pw }) : await supabase.auth.signUp({ email, password: pw });
    setMsg(error ? error.message : mode === 'up' ? 'Check your email to confirm your account, then sign in.' : '');
  }
  return (
    <main className={`${card} mx-auto mt-12 flex max-w-sm flex-col gap-3 p-6`}>
      <h1 className="text-lg font-semibold">{mode === 'in' ? 'Sign in' : 'Create account'}</h1>
      <input className={input} placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className={input} placeholder="Password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
      <button className={primary} onClick={go}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
      <button className="text-sm underline" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'Need an account? Sign up' : 'Have an account? Sign in'}</button>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </main>
  );
}

function Setup({ onStart, onOpen }: { onStart: (e: { attempt_id: string; questions: Q[]; subject: string }) => void; onOpen: (r: Results) => void }) {
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [topics, setTopics] = useState<{ id: string; name: string; form: number; subject_id: string }[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [f, setF] = useState({ subject_id: '', form: '4', topic_id: '', paper: '', type: '', difficulty: '', count: '10', mode: 'practice' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    supabase.from('subjects').select('id,name').order('name').then(({ data }) => { setSubjects(data ?? []); if (data?.[0]) set('subject_id', data[0].id); });
    supabase.from('topics').select('id,name,form,subject_id').then(({ data }) => setTopics(data ?? []));
    supabase.from('attempts').select('id,submitted_at,total_marks,max_marks,duration_seconds,subjects(name)').not('submitted_at', 'is', null).order('submitted_at', { ascending: false }).limit(8).then(({ data }) => setHistory(data ?? []));
  }, []);
  const topicOpts = topics.filter((t) => t.subject_id === f.subject_id && String(t.form) === f.form);

  async function start() {
    setBusy(true); setErr('');
    try {
      const qs = new URLSearchParams({ subject_id: f.subject_id, form: f.form, count: f.count, mode: f.mode });
      (['topic_id', 'paper', 'type', 'difficulty'] as const).forEach((k) => f[k] && qs.set(k, f[k]));
      const r = await api<{ attempt_id: string; questions: Q[] }>(`questions?${qs}`);
      onStart({ ...r, subject: subjects.find((s) => s.id === f.subject_id)?.name ?? '' });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const Sel = (k: string, label: string, opts: [string, string][]) => (
    <label className="flex flex-col gap-1 text-sm">{label}
      <select className={input} value={(f as any)[k]} onChange={(e) => set(k, e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v} className="text-black">{l}</option>)}</select>
    </label>);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 pb-12">
      <section className={`${card} grid gap-4 p-5 sm:grid-cols-2`}>
        {Sel('mode', 'Mode', [['practice', 'Practice'], ['full', 'Full examination']])}
        {Sel('form', 'Form', [['4', 'Form 4'], ['5', 'Form 5']])}
        {Sel('subject_id', 'Subject', subjects.map((s) => [s.id, s.name]))}
        {f.mode === 'practice' && Sel('topic_id', 'Chapter / topic', [['', 'All topics'], ...topicOpts.map((t) => [t.id, t.name] as [string, string])])}
        {Sel('paper', 'Paper', [['', 'Any'], ['1', 'Paper 1'], ['2', 'Paper 2'], ['3', 'Paper 3']])}
        {Sel('type', 'Question type', [['', 'Objective and subjective'], ['objective', 'Objective'], ['subjective', 'Subjective']])}
        {f.mode === 'practice' && Sel('difficulty', 'Difficulty', [['', 'Any'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']])}
        {f.mode === 'practice' && Sel('count', 'Questions', [['5', '5'], ['10', '10'], ['20', '20']])}
        <div className="sm:col-span-2 flex items-center gap-3">
          <button className={primary} disabled={busy || !f.subject_id} onClick={start}>{busy ? 'Loading…' : 'Start'}</button>
          {err && <span className="text-sm text-red-600">{err}</span>}
        </div>
      </section>
      {history.length > 0 && (
        <section className={`${card} p-5`}>
          <h2 className="mb-3 font-semibold">Recent attempts</h2>
          <ul className="divide-y divide-stone-200 dark:divide-stone-800 text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex items-center justify-between py-2">
                <span>{h.subjects?.name} · {new Date(h.submitted_at).toLocaleDateString()} · {h.total_marks}/{h.max_marks} · {fmt(h.duration_seconds ?? 0)}</span>
                <button className="underline" onClick={async () => onOpen(await api<Results>(`results?attempt_id=${h.id}`))}>Review</button>
              </li>))}
          </ul>
        </section>)}
    </main>
  );
}

const SYMBOLS = ['²', '³', '⁺', '⁻', '₂', '₃', '₄', '→', '⇌', '≤', '≥', '≠', '±', '×', '÷', '√', 'π', 'θ', 'Δ', 'α', 'β', 'λ', 'µ', '°'];

function Exam({ exam, onDone }: { exam: { attempt_id: string; questions: Q[]; subject: string }; onDone: (r: Results) => void }) {
  const { questions: qs } = exam;
  const [i, setI] = useState(0);
  const [sel, setSel] = useState<Record<string, string>>({});
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const start = useRef(Date.now()); const spent = useRef<Record<string, number>>({}); const mark = useRef(Date.now());
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { const t = setInterval(() => setElapsed(Math.floor((Date.now() - start.current) / 1000)), 1000); return () => clearInterval(t); }, []);
  function flush() { const q = qs[i]; spent.current[q.id] = (spent.current[q.id] ?? 0) + (Date.now() - mark.current) / 1000; mark.current = Date.now(); }
  function go(n: number) { flush(); setI(n); }
  const q = qs[i];
  const answered = (x: Q) => (x.type === 'objective' ? !!sel[x.id] : !!txt[x.id]?.trim());

  function insert(sym: string) {
    const el = area.current; const cur = txt[q.id] ?? '';
    const [a, b] = el ? [el.selectionStart, el.selectionEnd] : [cur.length, cur.length];
    setTxt({ ...txt, [q.id]: cur.slice(0, a) + sym + cur.slice(b) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + sym.length, a + sym.length); });
  }
  async function submit() {
    const left = qs.filter((x) => !answered(x)).length;
    if (left && !confirm(`${left} question(s) unanswered. Submit anyway?`)) return;
    flush(); setBusy(true); setErr('');
    try {
      const r = await api<Results>('submit', { method: 'POST', body: { attempt_id: exam.attempt_id, answers: qs.map((x) => ({ question_id: x.id, selected: sel[x.id], text: txt[x.id], seconds: Math.round(spent.current[x.id] ?? 0) })) } });
      onDone(r);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  return (
    <div>
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-stone-50/95 dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div><div className="font-semibold">{exam.subject}</div><div className="text-sm text-stone-500">Question {i + 1} of {qs.length}</div></div>
          <div className="flex items-center gap-3">
            <span aria-label="Elapsed seconds" className="font-mono text-lg tabular-nums">{elapsed}s</span>
            <button className={primary} disabled={busy} onClick={submit}>{busy ? 'Marking…' : 'DONE'}</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <nav className="flex flex-wrap gap-2">
          {qs.map((x, n) => (
            <button key={x.id} onClick={() => go(n)} aria-label={`Question ${n + 1}${answered(x) ? ', answered' : ', unanswered'}`}
              className={`h-9 w-9 rounded-md border text-sm ${n === i ? 'border-stone-900 dark:border-stone-100' : 'border-stone-300 dark:border-stone-700'} ${answered(x) ? 'bg-stone-200 dark:bg-stone-700' : ''}`}>{n + 1}</button>))}
        </nav>
        <section className={`${card} space-y-4 p-5`}>
          <div className="text-sm text-stone-500">{q.topic} · {q.marks} mark{q.marks > 1 ? 's' : ''}</div>
          <p className="whitespace-pre-wrap text-lg">{q.stem}</p>
          {q.type === 'objective' ? (
            <div className="space-y-2">
              {q.options?.map((o) => (
                <label key={o.key} className={`flex cursor-pointer gap-3 rounded-md border p-3 ${sel[q.id] === o.key ? 'border-stone-900 dark:border-stone-100' : 'border-stone-300 dark:border-stone-700'}`}>
                  <input type="radio" name={q.id} checked={sel[q.id] === o.key} onChange={() => setSel({ ...sel, [q.id]: o.key })} />
                  <span><b>{o.key}.</b> {o.text}</span>
                </label>))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">{SYMBOLS.map((s) => <button key={s} type="button" className="h-8 w-8 rounded border border-stone-300 text-sm hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800" onClick={() => insert(s)}>{s}</button>)}</div>
              <textarea ref={area} rows={9} maxLength={4000} className={`${input} w-full`} placeholder="Type your answer. Use the symbols above for formulas, e.g. H₂O, x², →." value={txt[q.id] ?? ''} onChange={(e) => setTxt({ ...txt, [q.id]: e.target.value })} />
            </div>)}
        </section>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-between">
          <button className={ghost} disabled={i === 0} onClick={() => go(i - 1)}>Previous</button>
          <button className={ghost} disabled={i === qs.length - 1} onClick={() => go(i + 1)}>Next</button>
        </div>
      </main>
    </div>
  );
}

const tone = {
  correct: 'bg-green-200 dark:bg-green-900/60', incorrect: 'bg-red-200 dark:bg-red-900/60', partial: 'bg-yellow-200 dark:bg-yellow-800/60',
} as const;

// Renders annotations as plain React text nodes over the student's original string (never raw HTML).
function Annotated({ text, anns }: { text: string; anns: Ann[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const parts: JSX.Element[] = []; let pos = 0;
  anns.forEach((a, n) => {
    if (a.start > pos) parts.push(<span key={`t${n}`}>{text.slice(pos, a.start)}</span>);
    parts.push(<mark key={`m${n}`} tabIndex={0} role="button" onClick={() => setOpen(open === n ? null : n)} onKeyDown={(e) => e.key === 'Enter' && setOpen(open === n ? null : n)}
      className={`${tone[a.status]} cursor-pointer rounded-sm px-0.5 text-inherit`}>{text.slice(a.start, a.end)}</mark>);
    pos = a.end;
  });
  if (pos < text.length) parts.push(<span key="end">{text.slice(pos)}</span>);
  const a = open !== null ? anns[open] : null;
  return (<div>
    <p className="whitespace-pre-wrap leading-relaxed">{parts}</p>
    {a && <p className={`mt-2 rounded-md p-2 text-sm ${tone[a.status]}`}><b>{a.status === 'correct' ? 'Correct' : a.status === 'incorrect' ? 'Incorrect' : 'Partly correct'}:</b> {a.explanation}</p>}
  </div>);
}

function ResultsView({ r, onBack }: { r: Results; onBack: () => void }) {
  const stats = useMemo(() => {
    const sum = (t: string, k: 'marks' | 'max') => r.questions.filter((q) => q.type === t).reduce((s, q) => s + q[k], 0);
    const topics: Record<string, [number, number]> = {};
    r.questions.forEach((q) => { const t = (topics[q.topic] ??= [0, 0]); t[0] += q.marks; t[1] += q.max; });
    const weak = Object.entries(topics).filter(([, [m, x]]) => x > 0 && m / x < 0.6).map(([n, [m, x]]) => `${n} (${m}/${x})`);
    return { om: sum('objective', 'marks'), ox: sum('objective', 'max'), sm: sum('subjective', 'marks'), sx: sum('subjective', 'max'), weak };
  }, [r]);
  const pct = r.max ? Math.round((r.total / r.max) * 100) : 0;
  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 pb-12">
      <section className={`${card} grid gap-4 p-5 sm:grid-cols-4`}>
        <Stat l="Marks" v={`${r.total}/${r.max}`} /><Stat l="Percentage" v={`${pct}%`} />
        <Stat l="Time taken" v={fmt(r.duration_seconds)} /><Stat l="Avg per question" v={`${Math.round(r.duration_seconds / Math.max(1, r.questions.length))}s`} />
        <Stat l="Objective" v={`${stats.om}/${stats.ox}`} /><Stat l="Subjective" v={`${stats.sm}/${stats.sx}`} />
        <div className="sm:col-span-2 text-sm"><div className="text-stone-500">Revise these topics</div>{stats.weak.length ? stats.weak.join(', ') : 'No weak topics in this attempt.'}</div>
      </section>
      {r.questions.map((q, n) => <QCard key={q.question_id} q={q} n={n + 1} />)}
      <button className={primary} onClick={onBack}>Back to start</button>
    </main>
  );
}
const Stat = ({ l, v }: { l: string; v: string }) => <div><div className="text-sm text-stone-500">{l}</div><div className="text-2xl font-semibold">{v}</div></div>;

function QCard({ q, n }: { q: QResult; n: number }) {
  return (
    <section className={`${card} space-y-3 p-5`}>
      <div className="flex justify-between text-sm text-stone-500"><span>Question {n} · {q.topic} · {q.seconds}s</span><b>{q.marks}/{q.max}</b></div>
      <p className="whitespace-pre-wrap">{q.stem}</p>
      {q.type === 'objective' ? (
        <div className="space-y-1">
          {q.options?.map((o) => {
            const cls = o.key === q.correct ? tone.correct : o.key === q.selected ? tone.incorrect : '';
            return <div key={o.key} className={`rounded-md border border-stone-200 p-2 dark:border-stone-800 ${cls}`}>{o.key}. {o.text}{o.key === q.correct ? ' (correct answer)' : o.key === q.selected ? ' (your answer)' : ''}</div>;
          })}
          {!q.selected && <p className="text-sm text-stone-500">Not answered. Correct answer: {q.correct}</p>}
        </div>
      ) : (<>
        {q.notice && <p className="rounded-md bg-yellow-100 p-2 text-sm dark:bg-yellow-900/40">{q.notice}</p>}
        {q.text ? <Annotated text={q.text} anns={q.annotations ?? []} /> : <p className="text-sm text-stone-500">No answer given.</p>}
        {q.points && (<ul className="space-y-1 text-sm">{q.points.map((p, k) => <li key={k}>{p.awarded ? '✓' : '✗'} {p.criterion} <span className="text-stone-500">({p.awarded ? p.marks : 0}/{p.marks})</span></li>)}</ul>)}
        {!!q.missing?.length && <p className="text-sm"><b>Missing:</b> {q.missing.join('; ')}</p>}
        {!!q.incorrect_statements?.length && <p className="text-sm"><b>Incorrect statements:</b> {q.incorrect_statements.join('; ')}</p>}
        {q.model_answer && <p className="text-sm"><b>Model answer{q.official ? '' : ' (unofficial)'}:</b> {q.model_answer}</p>}
      </>)}
    </section>
  );
}
