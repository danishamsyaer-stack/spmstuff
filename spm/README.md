# SPM AI Exam Platform

React + Vite + TypeScript + Tailwind frontend, Netlify Functions backend, Supabase (Postgres + Auth), Claude for subjective marking.

## How marking works
- `questions` function starts an attempt and returns questions **without** answer keys. The start time and question set are stored server-side.
- `submit` function marks objective questions from `objective_keys` (no AI), and sends subjective answers to Claude together with the stored marking points and alternatives.
- Claude only says which stored points were earned. The **server** applies the stored marks per point, caps at the maximum, and finds annotation offsets in the original answer (segments not found verbatim are dropped). Output is validated with zod.
- Students have read-only RLS on their own attempts; there is no insert/update policy, so marks cannot be written from the browser.
- Questions without a scheme are not marked (flagged "reliable marking cannot be guaranteed"). Schemes with `is_official = false` are labelled unofficial. The sample data is unofficial demo content.

## 1. Supabase
1. Create a project at supabase.com.
2. SQL Editor: run `supabase/schema.sql`.
3. Authentication > Providers: enable Email.
4. Sign up in the app once, then make yourself admin (SQL at the bottom of `schema.sql`).
5. Add or edit questions, `objective_keys`, `marking_schemes` and `marking_points` in the Supabase Table Editor (admin RLS policies allow this). No admin UI is built yet.
6. Settings > API: copy the URL, anon key and service_role key.

## 2. Anthropic
Create a key at console.anthropic.com. `ANTHROPIC_MODEL` defaults to `claude-sonnet-5-5`.

## 3. Netlify
1. Push this folder to a GitHub repo (`.env` is git-ignored).
2. Netlify > Add new site > Import from Git > pick the repo. Build command `npm run build`, publish `dist` (also set in `netlify.toml`).
3. Site configuration > Environment variables: add everything in `.env.example`. The `VITE_` values are public by design; `ANTHROPIC_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` must never be prefixed `VITE_`.
4. Deploy. If marking many subjective answers times out, raise the function timeout in Netlify's site settings (synchronous functions default to 10 s).

## Local dev
`npm i -g netlify-cli && npm install && cp .env.example .env` (fill in), then `netlify dev`.

## Not built yet
Progress charts, admin upload UI, mid-exam progress saving, persistent (DB-backed) rate limits beyond per-instance limits, more subject content.
