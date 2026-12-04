-- LGS Aile Platformu · şema
-- Tek aile, tek öğrenci. Roller: student, parent, teacher. Velilerden biri ya da ikisi yöneticidir (is_admin).

create schema if not exists app;
grant usage on schema app to authenticated;

-- Türkiye saatine göre bugün
create or replace function app.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Istanbul')::date;
$$;

-- ── Kişiler ─────────────────────────────────────────────────────────────
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  role                  text not null check (role in ('student', 'parent', 'teacher')),
  display_name          text not null check (length(trim(display_name)) between 1 and 60),
  username              text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  is_admin              boolean not null default false,
  is_active             boolean not null default true,
  must_change_password  boolean not null default true,
  privacy_ack_at        timestamptz,
  created_at            timestamptz not null default now(),
  check (not is_admin or role = 'parent')
);
-- Platformda tek öğrenci vardır
create unique index profiles_single_student on public.profiles ((true)) where role = 'student';

create table public.subjects (
  code           text primary key,
  label          text not null,
  lgs_questions  smallint not null,
  minutes_per_question smallint not null default 2,
  color          text not null,
  sort           smallint not null
);
insert into public.subjects (code, label, lgs_questions, minutes_per_question, color, sort) values
  ('turkce',    'Türkçe',          20, 2, '#e07a5f', 1),
  ('matematik', 'Matematik',       20, 3, '#3d7dd8', 2),
  ('fen',       'Fen Bilimleri',   20, 2, '#2a9d8f', 3),
  ('inkilap',   'İnkılap Tarihi',  10, 2, '#c08b2c', 4),
  ('din',       'Din Kültürü',     10, 2, '#8e6bbf', 5),
  ('ingilizce', 'İngilizce',       10, 2, '#d1567d', 6);

create table public.teacher_subjects (
  teacher_id    uuid not null references public.profiles (id) on delete cascade,
  subject_code  text not null references public.subjects (code),
  primary key (teacher_id, subject_code)
);

-- ── Öğrenci ve aile ayarları (tek satır) ───────────────────────────────
create table public.settings (
  id                        boolean primary key default true check (id),
  exam_date                 date not null default '2027-06-13',
  school_year_start         date not null default '2026-09-08',
  show_countdown            boolean not null default true,
  show_quote                boolean not null default true,
  show_rankings_to_student  boolean not null default false,
  capacity_mode             text not null default 'warn' check (capacity_mode in ('warn', 'block')),
  updated_at                timestamptz not null default now()
);
insert into public.settings default values;

-- Günlük bireysel çalışma kapasitesi (dakika). Okul ve özel ders DAHİL DEĞİL.
create table public.study_capacity (
  weekday      smallint primary key check (weekday between 1 and 7),  -- ISO: 1 = Pazartesi
  minutes      smallint not null check (minutes between 0 and 600),
  is_rest_day  boolean not null default false,
  check (not is_rest_day or minutes = 0)
);
insert into public.study_capacity (weekday, minutes, is_rest_day) values
  (1, 90, false), (2, 90, false), (3, 90, false), (4, 90, false), (5, 60, false), (6, 150, false), (7, 0, true);

-- ── Hedef liseler ──────────────────────────────────────────────────────
create table public.target_schools (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (length(trim(name)) between 1 and 120),
  is_primary            boolean not null default false,
  last_year_base_score  numeric(6,3) check (last_year_base_score between 0 and 500),
  last_year_percentile  numeric(5,2) check (last_year_percentile between 0 and 100),
  note                  text check (note is null or length(note) <= 300),
  sort                  smallint not null default 0,
  created_at            timestamptz not null default now()
);
create unique index target_schools_one_primary on public.target_schools ((true)) where is_primary;

-- ── Denemeler ──────────────────────────────────────────────────────────
create table public.exams (
  id                    uuid primary key default gen_random_uuid(),
  title                 text not null check (length(trim(title)) between 1 and 160),
  publisher             text check (publisher is null or length(publisher) <= 80),
  exam_date             date not null,
  pdf_path              text not null unique,
  pdf_sha256            text not null unique check (pdf_sha256 ~ '^[0-9a-f]{64}$'),
  entry_mode            text not null check (entry_mode in ('parsed', 'manual', 'pdf_only')),
  parser_version        text,
  score                 numeric(6,3) check (score between 0 and 500),
  general_rank          integer check (general_rank > 0),
  general_participants  integer check (general_participants > 0),
  uploaded_by           uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now()
);
create index exams_date_idx on public.exams (exam_date desc);

create table public.exam_subject_results (
  exam_id          uuid not null references public.exams (id) on delete cascade,
  subject_code     text not null references public.subjects (code),
  questions        smallint not null check (questions > 0),
  correct          smallint not null check (correct >= 0),
  wrong            smallint not null check (wrong >= 0),
  blank            smallint not null check (blank >= 0),
  net              numeric(5,2) not null,
  wrong_questions  smallint[] not null default '{}',
  blank_questions  smallint[] not null default '{}',
  primary key (exam_id, subject_code),
  check (correct + wrong + blank = questions)
);

create table public.exam_outcomes (
  id             uuid primary key default gen_random_uuid(),
  exam_id        uuid not null references public.exams (id) on delete cascade,
  subject_code   text not null references public.subjects (code),
  row_no         smallint not null,
  text           text not null,
  questions      smallint not null,
  correct        smallint not null,
  wrong          smallint not null,
  success_pct    numeric(5,2),
  is_consistent  boolean not null default true
);
create index exam_outcomes_exam_idx on public.exam_outcomes (exam_id);

-- ── Ödevler ve günlük görevler ─────────────────────────────────────────
create table public.assignments (
  id                  uuid primary key default gen_random_uuid(),
  teacher_id          uuid not null references public.profiles (id) on delete cascade,
  subject_code        text not null references public.subjects (code),
  title               text not null check (length(trim(title)) between 1 and 120),
  description         text check (description is null or length(description) <= 1000),
  source              text check (source is null or length(source) <= 200),
  question_count      smallint check (question_count is null or question_count between 1 and 1000),
  estimated_minutes   smallint not null check (estimated_minutes between 5 and 900),
  due_date            date not null,
  priority            text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  teacher_checked_at  timestamptz,
  teacher_note        text check (teacher_note is null or length(teacher_note) <= 500),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index assignments_due_idx on public.assignments (due_date);

create table public.assignment_tasks (
  id                   uuid primary key default gen_random_uuid(),
  assignment_id        uuid not null references public.assignments (id) on delete cascade,
  planned_date         date not null,
  question_count       smallint check (question_count is null or question_count >= 1),
  estimated_minutes    smallint not null check (estimated_minutes between 1 and 600),
  status               text not null default 'todo' check (status in ('todo', 'done', 'not_finished')),
  difficulty           text check (difficulty in ('easy', 'ok', 'hard')),
  not_finished_reason  text check (not_finished_reason in ('time', 'understanding', 'tired', 'other')),
  completed_at         timestamptz,
  student_order        smallint,
  check (status = 'done' or difficulty is null),
  check (status = 'not_finished' or not_finished_reason is null)
);
create index assignment_tasks_date_idx on public.assignment_tasks (planned_date);
create index assignment_tasks_assignment_idx on public.assignment_tasks (assignment_id);

-- ── Koordinasyon talepleri ─────────────────────────────────────────────
create table public.coordination_requests (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references public.assignments (id) on delete cascade,
  from_user      uuid not null references public.profiles (id) on delete cascade,
  kind           text not null check (kind in ('postpone', 'reduce', 'split', 'move_day', 'other')),
  message        text not null check (length(trim(message)) between 1 and 500),
  status         text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  response       text check (response is null or length(response) <= 500),
  responded_at   timestamptz,
  created_at     timestamptz not null default now()
);

-- ── Tebrik notları, haftalık yansıtma, günün sözü ──────────────────────
create table public.kudos (
  id          uuid primary key default gen_random_uuid(),
  from_user   uuid not null references public.profiles (id) on delete cascade,
  message     text not null check (length(trim(message)) between 1 and 200),
  created_at  timestamptz not null default now(),
  seen_at     timestamptz
);

create table public.weekly_reflections (
  week_start           date primary key check (extract(isodow from week_start) = 1),
  best_thing           text check (best_thing is null or length(best_thing) <= 500),
  change_next          text check (change_next is null or length(change_next) <= 500),
  shared_with_parents  boolean not null default false,
  updated_at           timestamptz not null default now()
);

create table public.quotes (
  id         serial primary key,
  text       text not null check (length(trim(text)) between 1 and 240),
  author     text check (author is null or length(author) <= 80),
  tag        text not null default 'general' check (tag in ('general', 'calm')),
  is_active  boolean not null default true
);
