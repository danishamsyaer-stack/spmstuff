-- SPM AI Exam Platform schema. Run in Supabase SQL editor.
create extension if not exists pgcrypto;

create table profiles (id uuid primary key references auth.users on delete cascade, role text not null default 'student' check (role in ('student','admin')));
create or replace function is_admin() returns boolean language sql security definer stable as
  $$ select exists (select 1 from profiles where id = auth.uid() and role = 'admin') $$;
create or replace function handle_new_user() returns trigger language plpgsql security definer as
  $$ begin insert into profiles (id) values (new.id); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create table subjects (id uuid primary key default gen_random_uuid(), name text unique not null, slug text unique not null);
create table topics (id uuid primary key default gen_random_uuid(), subject_id uuid not null references subjects on delete cascade, form int not null check (form in (4,5)), name text not null);
create table questions (
  id uuid primary key default gen_random_uuid(), topic_id uuid not null references topics on delete cascade,
  paper int not null default 1, type text not null check (type in ('objective','subjective')),
  difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard')),
  stem text not null, marks int not null check (marks > 0), options jsonb, active boolean not null default true
);
-- Answer keys and schemes: RLS on, NO student policies => readable only via service role (Netlify Functions).
create table objective_keys (question_id uuid primary key references questions on delete cascade, correct_option text not null);
create table marking_schemes (question_id uuid primary key references questions on delete cascade, is_official boolean not null default false, source text, model_answer text, instructions text);
create table marking_points (id uuid primary key default gen_random_uuid(), question_id uuid not null references questions on delete cascade, position int not null, criterion text not null, marks int not null default 1, alternatives text[] not null default '{}');

create table attempts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
  subject_id uuid references subjects, mode text not null default 'practice', question_ids uuid[] not null,
  started_at timestamptz not null default now(), submitted_at timestamptz,
  total_marks int, max_marks int, duration_seconds int
);
create table attempt_answers (
  id uuid primary key default gen_random_uuid(), attempt_id uuid not null references attempts on delete cascade,
  question_id uuid not null references questions, selected text, answer_text text,
  marks_awarded int not null, max_marks int not null, seconds_spent int not null default 0, feedback jsonb
);

alter table profiles enable row level security; alter table subjects enable row level security; alter table topics enable row level security;
alter table questions enable row level security; alter table objective_keys enable row level security; alter table marking_schemes enable row level security;
alter table marking_points enable row level security; alter table attempts enable row level security; alter table attempt_answers enable row level security;

create policy "read own profile" on profiles for select using (id = auth.uid());
create policy "read subjects" on subjects for select to authenticated using (true);
create policy "read topics" on topics for select to authenticated using (true);
create policy "admin manage subjects" on subjects for all using (is_admin()) with check (is_admin());
create policy "admin manage topics" on topics for all using (is_admin()) with check (is_admin());
create policy "admin manage questions" on questions for all using (is_admin()) with check (is_admin());
create policy "admin manage keys" on objective_keys for all using (is_admin()) with check (is_admin());
create policy "admin manage schemes" on marking_schemes for all using (is_admin()) with check (is_admin());
create policy "admin manage points" on marking_points for all using (is_admin()) with check (is_admin());
-- Students: read-only access to their own records. No insert/update policy => marks cannot be written from the browser.
create policy "own attempts" on attempts for select using (user_id = auth.uid());
create policy "own answers" on attempt_answers for select using (exists (select 1 from attempts a where a.id = attempt_id and a.user_id = auth.uid()));

-- ===== SAMPLE DATA (unofficial demonstration content, not LPM material) =====
insert into subjects (name, slug) values ('Mathematics','mathematics'),('Additional Mathematics','add-maths'),('Physics','physics'),('Chemistry','chemistry'),('Biology','biology'),('Science','science'),('Sejarah','sejarah'),('Bahasa Melayu','bahasa-melayu'),('English','english'),('Pendidikan Islam','pendidikan-islam'),('Prinsip Perakaunan','perakaunan'),('Ekonomi','ekonomi');

with s as (select id from subjects where slug='chemistry'), t as (insert into topics (subject_id, form, name) select id, 4, 'Chemical Bonds' from s returning id),
q1 as (insert into questions (topic_id, type, stem, marks, options, difficulty) select id,'objective','Which substance conducts electricity in the molten state?',1,'[{"key":"A","text":"Sugar"},{"key":"B","text":"Sodium chloride"},{"key":"C","text":"Ethanol"},{"key":"D","text":"Naphthalene"}]'::jsonb,'easy' from t returning id),
k as (insert into objective_keys select id,'B' from q1),
q2 as (insert into questions (topic_id, type, stem, marks, difficulty) select id,'subjective','Explain why water is a good solvent.',3,'medium' from t returning id),
sc as (insert into marking_schemes (question_id,is_official,source,model_answer) select id,false,'DEMO - unofficial','Water is polar and can attract ions and other polar molecules, allowing many of these substances to dissolve.' from q2)
insert into marking_points (question_id, position, criterion, marks, alternatives) select id,1,'Water is polar',1,'{"water molecules have partial charges","water has a dipole"}' from q2
union all select id,2,'Water molecules attract ions or polar molecules',1,'{"water interacts with solute particles"}' from q2
union all select id,3,'This enables substances to dissolve',1,'{"solute particles separate and disperse"}' from q2;

-- To make yourself an admin after signing up:
-- update profiles set role='admin' where id = (select id from auth.users where email='you@example.com');
