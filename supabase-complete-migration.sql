-- =========================================================================
-- TopicEdge UTME — Unified Complete Supabase SQL Migration
-- Combines ALL previous schema code + ALL new tables, receipts, Storage & Realtime
-- Paste this ENTIRE script into: Supabase Dashboard -> SQL Editor -> Run
-- Safe to re-run multiple times (fully idempotent, preserves existing data)
-- =========================================================================

create extension if not exists pgcrypto;

-- -------------------------------------------------------------------------
-- 0. Shared Helper Functions (updated_at trigger & owner admin check)
-- -------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -------------------------------------------------------------------------
-- 1. Core Users Table (Preserved & Hardened)
-- -------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique,
  full_name text not null,
  email text not null unique,
  whatsapp text not null unique,
  password_hash text not null,
  photo_url text,
  role text not null default 'student' check (role in ('student', 'admin')),
  referred_by_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_users_email_lower on public.users (lower(email));
create index if not exists idx_users_whatsapp on public.users (whatsapp);
create index if not exists idx_users_created_at_desc on public.users (created_at desc);

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- -------------------------------------------------------------------------
-- 2. Profiles Table (No password hashes; synced with public.users)
-- -------------------------------------------------------------------------
create table if not exists public.profiles (
  id text primary key,
  student_code text unique,
  full_name text not null default 'Student',
  email text not null unique,
  whatsapp text not null default '',
  photo_url text,
  role text not null default 'student' check (role in ('student', 'admin')),
  referred_by_code text,
  is_active boolean not null default true,
  last_active_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email_lower on public.profiles (lower(email));
create index if not exists idx_profiles_created_at_desc on public.profiles (created_at desc);
create index if not exists idx_profiles_role on public.profiles (role);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.is_topicedge_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(lower(auth.jwt() ->> 'email'), '') = 'solomonmarvelous01@gmail.com'
      or exists (
        select 1 from public.profiles p
        where p.id::text = coalesce(auth.uid()::text, '')
          and p.role = 'admin'
      );
$$;

create or replace function public.sync_user_to_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id, student_code, full_name, email, whatsapp, photo_url, role, referred_by_code, created_at, updated_at
  ) values (
    new.id::text,
    new.student_code,
    coalesce(nullif(trim(new.full_name), ''), 'Student'),
    lower(new.email),
    coalesce(new.whatsapp, ''),
    new.photo_url,
    case when lower(new.email) = 'solomonmarvelous01@gmail.com' then 'admin' else coalesce(new.role, 'student') end,
    new.referred_by_code,
    coalesce(new.created_at, now()),
    now()
  )
  on conflict (email) do update set
    student_code = coalesce(excluded.student_code, public.profiles.student_code),
    full_name = excluded.full_name,
    whatsapp = case when excluded.whatsapp <> '' then excluded.whatsapp else public.profiles.whatsapp end,
    photo_url = coalesce(excluded.photo_url, public.profiles.photo_url),
    role = case when lower(excluded.email) = 'solomonmarvelous01@gmail.com' then 'admin' else excluded.role end,
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_sync_user_to_profile on public.users;
create trigger trg_sync_user_to_profile
  after insert or update on public.users
  for each row execute function public.sync_user_to_profile();

-- Backfill existing users into profiles
insert into public.profiles (id, student_code, full_name, email, whatsapp, photo_url, role, referred_by_code, created_at, updated_at)
select
  u.id::text,
  u.student_code,
  coalesce(nullif(trim(u.full_name), ''), 'Student'),
  lower(u.email),
  coalesce(u.whatsapp, ''),
  u.photo_url,
  case when lower(u.email) = 'solomonmarvelous01@gmail.com' then 'admin' else coalesce(u.role, 'student') end,
  u.referred_by_code,
  coalesce(u.created_at, now()),
  now()
from public.users u
on conflict (email) do update set
  full_name = excluded.full_name,
  whatsapp = case when excluded.whatsapp <> '' then excluded.whatsapp else public.profiles.whatsapp end,
  photo_url = coalesce(excluded.photo_url, public.profiles.photo_url),
  role = case when lower(excluded.email) = 'solomonmarvelous01@gmail.com' then 'admin' else excluded.role end,
  updated_at = now();

-- -------------------------------------------------------------------------
-- 3. Subjects & Topics (Strictly the 5 JAMB UTME Science Subjects)
-- -------------------------------------------------------------------------
create table if not exists public.subjects (
  id text primary key check (id in ('biology', 'chemistry', 'physics', 'english', 'mathematics')),
  name text not null,
  short_name text not null,
  price_naira integer not null default 1000 check (price_naira >= 0),
  access_days integer not null default 365 check (access_days >= 1),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_subjects_updated_at on public.subjects;
create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

insert into public.subjects (id, name, short_name, price_naira, access_days, sort_order)
values
  ('english', 'Use of English', 'English', 1000, 365, 1),
  ('biology', 'Biology', 'Biology', 1000, 365, 2),
  ('chemistry', 'Chemistry', 'Chemistry', 1000, 365, 3),
  ('physics', 'Physics', 'Physics', 1000, 365, 4),
  ('mathematics', 'Mathematics', 'Maths', 1000, 365, 5)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  sort_order = excluded.sort_order,
  updated_at = now();

create table if not exists public.topics (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_topics_subject on public.topics (subject_id, sort_order);

drop trigger if exists trg_topics_updated_at on public.topics;
create trigger trg_topics_updated_at
  before update on public.topics
  for each row execute function public.set_updated_at();

-- -------------------------------------------------------------------------
-- 4. Questions, Normalized Options & Diagram Images
-- -------------------------------------------------------------------------
create table if not exists public.questions (
  id text primary key,
  subject_id text not null check (subject_id in ('biology', 'chemistry', 'physics', 'english', 'mathematics')),
  topic_id text not null default '',
  subtopic text not null default '',
  text text not null,
  option_a text not null default '',
  option_b text not null default '',
  option_c text not null default '',
  option_d text not null default '',
  correct_answer text not null check (correct_answer in ('A', 'B', 'C', 'D')),
  explanation text not null default '',
  exam_year integer,
  source_type text not null default 'past_verified',
  source_reference text not null default '',
  difficulty text not null default 'medium',
  image_url text,
  diagram_required boolean not null default false,
  diagram_note text,
  passage_id text,
  status text not null default 'approved',
  is_free boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_questions_subject_status on public.questions (subject_id, status);
create index if not exists idx_questions_subject_status_source on public.questions (subject_id, status, source_type);
create index if not exists idx_questions_topic on public.questions (topic_id);
create index if not exists idx_questions_exam_year on public.questions (exam_year);

drop trigger if exists trg_questions_updated_at on public.questions;
create trigger trg_questions_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

create table if not exists public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id text not null references public.questions(id) on delete cascade,
  option_key text not null check (option_key in ('A', 'B', 'C', 'D')),
  option_text text not null default '',
  is_correct boolean not null default false,
  unique (question_id, option_key)
);

create index if not exists idx_question_options_qid on public.question_options (question_id);

create table if not exists public.question_images (
  id uuid primary key default gen_random_uuid(),
  question_id text not null references public.questions(id) on delete cascade,
  storage_path text not null default '',
  public_url text not null,
  mime_type text not null default 'image/png',
  caption text,
  created_at timestamptz not null default now()
);

create index if not exists idx_question_images_qid on public.question_images (question_id);

-- -------------------------------------------------------------------------
-- 5. Student Attempts & Per-Question Answers
-- -------------------------------------------------------------------------
create table if not exists public.student_attempts (
  id text primary key,
  student_id text not null,
  subject_id text not null check (subject_id in ('biology', 'chemistry', 'physics', 'english', 'mathematics')),
  topic_id text not null default '',
  mode text not null default 'topic',
  total integer not null default 0 check (total >= 0),
  correct integer not null default 0 check (correct >= 0),
  incorrect integer not null default 0 check (incorrect >= 0),
  unanswered integer not null default 0 check (unanswered >= 0),
  percentage numeric(5,2) not null default 0 check (percentage >= 0 and percentage <= 100),
  time_used_sec integer not null default 0 check (time_used_sec >= 0),
  answers_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_student_attempts_student on public.student_attempts (student_id, created_at desc);
create index if not exists idx_student_attempts_subject on public.student_attempts (subject_id, created_at desc);

create table if not exists public.student_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id text not null references public.student_attempts(id) on delete cascade,
  question_id text not null,
  selected_option text check (selected_option in ('A', 'B', 'C', 'D') or selected_option is null),
  is_correct boolean not null default false,
  answered_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index if not exists idx_student_answers_attempt on public.student_answers (attempt_id);

-- -------------------------------------------------------------------------
-- 6. Weekly Competition Scores & Historical Results
-- -------------------------------------------------------------------------
create table if not exists public.competition_scores (
  id text primary key,
  round_id text not null,
  user_id text not null,
  student_name text not null,
  student_photo_url text,
  whatsapp text not null default '',
  phone_masked text not null default 'Hidden',
  selected_subjects text[] not null default '{}',
  score_over_400 integer not null check (score_over_400 >= 0 and score_over_400 <= 400),
  correct integer not null default 0,
  wrong integer not null default 0,
  unanswered integer not null default 0,
  total integer not null default 100,
  time_used_sec integer not null default 0,
  subject_scores jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  unique (round_id, user_id)
);

create index if not exists idx_comp_scores_round_rank
  on public.competition_scores (round_id, score_over_400 desc, time_used_sec asc, submitted_at asc);

create table if not exists public.competition_results (
  id text primary key,
  round_id text not null,
  user_id text not null,
  student_name text not null,
  selected_subjects text[] not null default '{}',
  score_over_400 integer not null check (score_over_400 >= 0 and score_over_400 <= 400),
  correct integer not null default 0,
  wrong integer not null default 0,
  unanswered integer not null default 0,
  total integer not null default 100,
  percentage numeric(5,2) not null default 0 check (percentage >= 0 and percentage <= 100),
  time_used_sec integer not null default 0,
  subject_scores jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  unique (round_id, user_id)
);

create index if not exists idx_comp_results_round on public.competition_results (round_id, percentage desc);
create index if not exists idx_comp_results_user on public.competition_results (user_id, submitted_at desc);

create or replace function public.sync_competition_result()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pct numeric(5,2);
begin
  v_pct := case
    when coalesce(new.total, 0) > 0 then round((new.correct::numeric / new.total::numeric) * 100, 2)
    else round((new.score_over_400::numeric / 400.0) * 100, 2)
  end;
  insert into public.competition_results (
    id, round_id, user_id, student_name, selected_subjects,
    score_over_400, correct, wrong, unanswered, total,
    percentage, time_used_sec, subject_scores, submitted_at
  ) values (
    new.id, new.round_id, new.user_id, new.student_name, new.selected_subjects,
    new.score_over_400, new.correct, new.wrong, new.unanswered, new.total,
    least(100, greatest(0, v_pct)), new.time_used_sec, new.subject_scores, new.submitted_at
  )
  on conflict (round_id, user_id) do update set
    student_name = excluded.student_name,
    selected_subjects = excluded.selected_subjects,
    score_over_400 = excluded.score_over_400,
    correct = excluded.correct,
    wrong = excluded.wrong,
    unanswered = excluded.unanswered,
    total = excluded.total,
    percentage = excluded.percentage,
    time_used_sec = excluded.time_used_sec,
    subject_scores = excluded.subject_scores,
    submitted_at = excluded.submitted_at;
  return new;
end;
$$;

drop trigger if exists trg_sync_competition_result on public.competition_scores;
create trigger trg_sync_competition_result
  after insert or update on public.competition_scores
  for each row execute function public.sync_competition_result();

insert into public.competition_results (
  id, round_id, user_id, student_name, selected_subjects,
  score_over_400, correct, wrong, unanswered, total,
  percentage, time_used_sec, subject_scores, submitted_at
)
select
  cs.id, cs.round_id, cs.user_id, cs.student_name, cs.selected_subjects,
  cs.score_over_400, cs.correct, cs.wrong, cs.unanswered, cs.total,
  least(100, greatest(0, case
    when coalesce(cs.total, 0) > 0 then round((cs.correct::numeric / cs.total::numeric) * 100, 2)
    else round((cs.score_over_400::numeric / 400.0) * 100, 2)
  end)),
  cs.time_used_sec, cs.subject_scores, cs.submitted_at
from public.competition_scores cs
on conflict (round_id, user_id) do nothing;

-- -------------------------------------------------------------------------
-- 7. Platform Settings & Anonymized Competition Pie Chart View
-- -------------------------------------------------------------------------
create table if not exists public.platform_settings (
  id text primary key default 'default',
  competition_passed_min_pct numeric(5,2) not null default 60 check (competition_passed_min_pct >= 10 and competition_passed_min_pct <= 100),
  competition_average_min_pct numeric(5,2) not null default 40 check (competition_average_min_pct >= 0 and competition_average_min_pct < 100),
  allow_calculator_in_strict_cbt boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint chk_comp_thresholds check (competition_average_min_pct < competition_passed_min_pct)
);

insert into public.platform_settings (id, competition_passed_min_pct, competition_average_min_pct)
values ('default', 60, 40)
on conflict (id) do nothing;

drop trigger if exists trg_platform_settings_updated_at on public.platform_settings;
create trigger trg_platform_settings_updated_at
  before update on public.platform_settings
  for each row execute function public.set_updated_at();

create or replace view public.competition_analytics_public as
select
  cr.round_id,
  cr.percentage,
  case
    when cr.percentage >= coalesce((select ps.competition_passed_min_pct from public.platform_settings ps where ps.id = 'default'), 60) then 'passed'
    when cr.percentage >= coalesce((select ps.competition_average_min_pct from public.platform_settings ps where ps.id = 'default'), 40) then 'average'
    else 'failed'
  end as performance_band,
  cr.submitted_at
from public.competition_results cr;

-- -------------------------------------------------------------------------
-- 8. Payments, Official Receipts, Payment Records & Instant Unlock Trigger
-- -------------------------------------------------------------------------
create table if not exists public.payments (
  id text primary key,
  student_id text not null,
  student_code text not null default '',
  student_name text not null default '',
  student_email text not null default '',
  student_whatsapp text not null default '',
  subject_id text not null,
  subject_ids text[] not null default '{}',
  amount integer not null default 0,
  sender_account_name text not null default '',
  transaction_ref text not null default '',
  narration text not null default '',
  proof_url text,
  proof_file_name text,
  status text not null default 'awaiting_payment',
  rejection_reason text,
  receipt_number text,
  receipt_issued_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 minutes'),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text
);

-- Upgrade existing payments table with receipt tracking columns
alter table public.payments add column if not exists receipt_number text;
alter table public.payments add column if not exists receipt_issued_at timestamptz;

create index if not exists idx_payments_student on public.payments (student_id, created_at desc);
create index if not exists idx_payments_status on public.payments (status, created_at desc);

create table if not exists public.payment_records (
  id text primary key,
  student_id text not null,
  student_name text not null default '',
  student_email text not null default '',
  subject_ids text[] not null default '{}',
  amount_naira integer not null default 0 check (amount_naira >= 0),
  receipt_number text,
  receipt_issued_at timestamptz,
  proof_storage_url text,
  status text not null default 'awaiting_payment',
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payment_records add column if not exists student_name text not null default '';
alter table public.payment_records add column if not exists student_email text not null default '';
alter table public.payment_records add column if not exists receipt_number text;
alter table public.payment_records add column if not exists receipt_issued_at timestamptz;

create index if not exists idx_payment_records_student on public.payment_records (student_id, created_at desc);
create index if not exists idx_payment_records_status on public.payment_records (status, created_at desc);

drop trigger if exists trg_payment_records_updated_at on public.payment_records;
create trigger trg_payment_records_updated_at
  before update on public.payment_records
  for each row execute function public.set_updated_at();

create table if not exists public.entitlements (
  id text primary key,
  student_id text not null,
  subject_id text not null,
  payment_id text not null default '',
  approved_by text not null default 'admin',
  approved_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  active boolean not null default true
);

create index if not exists idx_entitlements_student on public.entitlements (student_id, active);
create index if not exists idx_entitlements_student_subject_active on public.entitlements (student_id, subject_id, active);

-- Auto-issue receipt number, sync payment_records & INSTANTLY unlock all purchased subjects on approval
create or replace function public.auto_unlock_payment_entitlements()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sid text;
  v_uid text;
  v_subjects text[];
  v_receipt_no text;
  v_receipt_at timestamptz;
begin
  v_subjects := case
    when new.subject_ids is not null and array_length(new.subject_ids, 1) > 0 then new.subject_ids
    when new.subject_id is not null and new.subject_id <> '' then array[new.subject_id]
    else array[]::text[]
  end;

  v_receipt_no := case
    when new.status = 'approved' then coalesce(
      nullif(new.receipt_number, ''),
      'TE-' || to_char(coalesce(new.reviewed_at, now()), 'YYYY') || '-' || upper(right(regexp_replace(new.id, '[^a-zA-Z0-9]', '', 'g'), 8))
    )
    else new.receipt_number
  end;

  v_receipt_at := case
    when new.status = 'approved' then coalesce(new.receipt_issued_at, new.reviewed_at, now())
    else new.receipt_issued_at
  end;

  -- Save generated receipt number back onto public.payments when approved
  if new.status = 'approved' and (new.receipt_number is null or new.receipt_number = '') then
    update public.payments
    set receipt_number = v_receipt_no,
        receipt_issued_at = v_receipt_at
    where id = new.id;
  end if;

  insert into public.payment_records (
    id, student_id, student_name, student_email, subject_ids, amount_naira,
    receipt_number, receipt_issued_at, proof_storage_url, status, reviewed_by, reviewed_at, created_at, updated_at
  ) values (
    new.id, new.student_id, coalesce(new.student_name, ''), coalesce(new.student_email, ''),
    v_subjects, coalesce(new.amount, 0), v_receipt_no, v_receipt_at,
    new.proof_url, new.status, new.reviewed_by, new.reviewed_at, coalesce(new.created_at, now()), now()
  )
  on conflict (id) do update set
    student_name = excluded.student_name,
    student_email = excluded.student_email,
    subject_ids = excluded.subject_ids,
    amount_naira = excluded.amount_naira,
    receipt_number = coalesce(excluded.receipt_number, public.payment_records.receipt_number),
    receipt_issued_at = coalesce(excluded.receipt_issued_at, public.payment_records.receipt_issued_at),
    proof_storage_url = coalesce(excluded.proof_storage_url, public.payment_records.proof_storage_url),
    status = excluded.status,
    reviewed_by = excluded.reviewed_by,
    reviewed_at = excluded.reviewed_at,
    updated_at = now();

  if new.status = 'approved' then
    for v_uid in
      select distinct u_id from (
        select new.student_id::text as u_id
        union
        select u.id::text as u_id
        from public.users u
        where new.student_email <> '' and lower(u.email) = lower(new.student_email)
      ) matched
      where u_id is not null and u_id <> ''
    loop
      foreach v_sid in array v_subjects loop
        insert into public.entitlements (
          id, student_id, subject_id, payment_id, approved_by, approved_at, expires_at, active
        ) values (
          v_uid || '_' || v_sid,
          v_uid,
          v_sid,
          new.id,
          coalesce(nullif(new.reviewed_by, ''), 'admin'),
          now(),
          now() + interval '365 days',
          true
        )
        on conflict (id) do update set
          payment_id = excluded.payment_id,
          approved_by = excluded.approved_by,
          approved_at = now(),
          expires_at = greatest(public.entitlements.expires_at, now() + interval '365 days'),
          active = true;
      end loop;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_unlock_payment_entitlements on public.payments;
create trigger trg_auto_unlock_payment_entitlements
  after insert or update of status, subject_ids, proof_url on public.payments
  for each row execute function public.auto_unlock_payment_entitlements();

-- Backfill: ensure every already-approved payment has a receipt number and all subjects unlocked
update public.payments
set receipt_number = 'TE-' || to_char(coalesce(reviewed_at, created_at, now()), 'YYYY') || '-' || upper(right(regexp_replace(id, '[^a-zA-Z0-9]', '', 'g'), 8)),
    receipt_issued_at = coalesce(receipt_issued_at, reviewed_at, now())
where status = 'approved' and (receipt_number is null or receipt_number = '');

insert into public.entitlements (id, student_id, subject_id, payment_id, approved_by, approved_at, expires_at, active)
select
  p.student_id || '_' || sid,
  p.student_id,
  sid,
  p.id,
  coalesce(nullif(p.reviewed_by, ''), 'admin'),
  coalesce(p.reviewed_at, now()),
  now() + interval '365 days',
  true
from public.payments p,
lateral unnest(
  case
    when p.subject_ids is not null and array_length(p.subject_ids, 1) > 0 then p.subject_ids
    else array[p.subject_id]
  end
) as sid
where p.status = 'approved' and p.student_id is not null and p.student_id <> ''
on conflict (id) do update set
  active = true,
  expires_at = greatest(public.entitlements.expires_at, now() + interval '365 days');

-- -------------------------------------------------------------------------
-- 9. Activity Logs & AI Question Assistant History
-- -------------------------------------------------------------------------
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_name text not null default '',
  actor_email text not null default '',
  action text not null,
  target_id text not null default '',
  note text not null default '',
  severity text not null default 'info' check (severity in ('info', 'warning', 'error')),
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_created_desc on public.activity_logs (created_at desc);
create index if not exists idx_activity_logs_severity on public.activity_logs (severity, created_at desc);

create table if not exists public.ai_question_history (
  id text primary key,
  user_id text not null,
  question text not null,
  answer text not null,
  sources_json jsonb not null default '[]'::jsonb,
  google_search_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_history_user_created on public.ai_question_history (user_id, created_at asc);

-- -------------------------------------------------------------------------
-- 10. Official Study Groups, Messages, Members & Live Sessions
-- -------------------------------------------------------------------------
create table if not exists public.live_sessions (
  id text primary key,
  group_id text not null unique,
  group_name text not null,
  host_uid text not null,
  host_name text not null,
  host_photo_url text,
  title text not null default 'Live Voice Study Session',
  is_live boolean not null default true,
  max_listeners integer not null default 200,
  listener_count integer not null default 0,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_live_sessions_active on public.live_sessions (is_live, updated_at desc);

create table if not exists public.group_messages (
  id text primary key,
  group_id text not null,
  sender_uid text not null,
  sender_name text not null,
  sender_photo_url text,
  sender_is_host boolean not null default false,
  sender_is_official boolean not null default false,
  type text not null check (type in ('text', 'voice', 'image', 'file')),
  text text not null default '',
  audio_url text,
  audio_duration_sec integer,
  media_url text,
  file_name text,
  file_mime text,
  file_size_bytes bigint,
  reactions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.group_messages drop constraint if exists group_messages_type_check;
alter table public.group_messages
  add constraint group_messages_type_check check (type in ('text', 'voice', 'image', 'file'));
alter table public.group_messages add column if not exists media_url text;
alter table public.group_messages add column if not exists file_name text;
alter table public.group_messages add column if not exists file_mime text;
alter table public.group_messages add column if not exists file_size_bytes bigint;
alter table public.group_messages add column if not exists reactions jsonb not null default '{}'::jsonb;
-- After adding the column in Supabase SQL Editor, run: notify pgrst, 'reload schema';

create index if not exists idx_group_messages_group_created on public.group_messages (group_id, created_at asc);

create table if not exists public.group_members (
  id text primary key,
  group_id text not null,
  uid text not null,
  name text not null,
  email text not null default '',
  photo_url text,
  role text not null default 'member' check (role in ('host', 'member')),
  status text not null default 'approved' check (status in ('pending', 'approved', 'removed')),
  joined_at timestamptz not null default now(),
  unique (group_id, uid)
);

create index if not exists idx_group_members_group_status on public.group_members (group_id, status);

create table if not exists public.study_groups (
  id text primary key,
  name text not null,
  subject text not null default 'all',
  description text not null default '',
  reason text not null default '',
  planned_members integer not null default 5000,
  creator_uid text not null default 'owner',
  creator_name text not null default 'TopicEdge UTME',
  status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  is_official boolean not null default true,
  post_mode text not null default 'open' check (post_mode in ('announcements', 'open')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.study_groups (id, name, subject, description, reason, planned_members, creator_uid, creator_name, status, is_official, post_mode)
values
  (
    'official-topicedge-utme',
    'TopicEdge UTME',
    'all',
    'Official TopicEdge UTME announcements, new past question alerts, mock exam schedules, referral bonus updates, and student notices.',
    'Official announcement channel operated by TopicEdge UTME.',
    5000, 'owner', 'TopicEdge UTME', 'approved', true, 'announcements'
  ),
  (
    'official-topicedge-competition',
    'TopicEdge Competition',
    'all',
    'Official weekly Saturday UTME competition hub (12:00 AM - 11:59 PM WAT). Take the challenge, view rankings, and celebrate the winner!',
    'Official weekly Saturday competition channel.',
    5000, 'owner', 'TopicEdge UTME', 'approved', true, 'open'
  ),
  (
    'official-topicedge-interaction',
    'TopicEdge Interaction',
    'all',
    'Open community lounge for EVERY TopicEdge student from different schools! Meet fellow candidates, talk together, ask questions, and share voice notes, photos, and PDF books.',
    'Official open interaction lounge for all registered students across different schools.',
    5000, 'owner', 'TopicEdge UTME', 'approved', true, 'open'
  )
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  post_mode = excluded.post_mode,
  is_official = true,
  status = 'approved',
  updated_at = now();

-- Auto-join EVERY newly registered user into all 3 official platforms
create or replace function public.auto_join_official_groups()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (id, group_id, uid, name, email, photo_url, role, status, joined_at)
  values
    ('official-topicedge-utme__' || new.id::text, 'official-topicedge-utme', new.id::text, coalesce(nullif(trim(new.full_name), ''), 'Student'), lower(coalesce(new.email, '')), new.photo_url, case when new.role = 'admin' then 'host' else 'member' end, 'approved', now()),
    ('official-topicedge-competition__' || new.id::text, 'official-topicedge-competition', new.id::text, coalesce(nullif(trim(new.full_name), ''), 'Student'), lower(coalesce(new.email, '')), new.photo_url, case when new.role = 'admin' then 'host' else 'member' end, 'approved', now()),
    ('official-topicedge-interaction__' || new.id::text, 'official-topicedge-interaction', new.id::text, coalesce(nullif(trim(new.full_name), ''), 'Student'), lower(coalesce(new.email, '')), new.photo_url, case when new.role = 'admin' then 'host' else 'member' end, 'approved', now())
  on conflict (group_id, uid) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_auto_join_official_groups on public.users;
create trigger trg_auto_join_official_groups
  after insert on public.users
  for each row execute function public.auto_join_official_groups();

-- Backfill ALL existing users into the 3 official platforms
insert into public.group_members (id, group_id, uid, name, email, photo_url, role, status, joined_at)
select
  g.id || '__' || u.id::text,
  g.id,
  u.id::text,
  coalesce(nullif(trim(u.full_name), ''), 'Student'),
  lower(coalesce(u.email, '')),
  u.photo_url,
  case when u.role = 'admin' then 'host' else 'member' end,
  'approved',
  now()
from public.users u
cross join (
  values
    ('official-topicedge-utme'),
    ('official-topicedge-competition'),
    ('official-topicedge-interaction')
) as g(id)
on conflict (group_id, uid) do nothing;

-- -------------------------------------------------------------------------
-- 11. Self-Service Account Deletion RPC (Protects Admin Account)
-- -------------------------------------------------------------------------
create or replace function public.delete_my_account(p_uid text, p_email text default '')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if v_email = 'solomonmarvelous01@gmail.com' then
    raise exception 'The platform administrator account cannot be deleted.';
  end if;
  if p_uid is null or trim(p_uid) = '' then
    return false;
  end if;

  delete from public.ai_question_history where user_id = p_uid;
  delete from public.student_attempts where student_id = p_uid;
  delete from public.group_members where uid = p_uid;
  delete from public.entitlements where student_id = p_uid;
  delete from public.payment_records where student_id = p_uid;
  delete from public.payments where student_id = p_uid;
  delete from public.competition_results where user_id = p_uid;
  delete from public.competition_scores where user_id = p_uid;
  delete from public.profiles
    where id = p_uid and lower(email) <> 'solomonmarvelous01@gmail.com';
  delete from public.users
    where id::text = p_uid and lower(email) <> 'solomonmarvelous01@gmail.com';
  return true;
end;
$$;

-- -------------------------------------------------------------------------
-- 12. Row Level Security (RLS) on Every Table
-- -------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.questions enable row level security;
alter table public.question_options enable row level security;
alter table public.question_images enable row level security;
alter table public.student_attempts enable row level security;
alter table public.student_answers enable row level security;
alter table public.competition_scores enable row level security;
alter table public.competition_results enable row level security;
alter table public.platform_settings enable row level security;
alter table public.payments enable row level security;
alter table public.payment_records enable row level security;
alter table public.entitlements enable row level security;
alter table public.activity_logs enable row level security;
alter table public.ai_question_history enable row level security;
alter table public.live_sessions enable row level security;
alter table public.group_messages enable row level security;
alter table public.group_members enable row level security;
alter table public.study_groups enable row level security;

drop policy if exists "subjects_select_all" on public.subjects;
create policy "subjects_select_all" on public.subjects for select using (true);
drop policy if exists "subjects_admin_write" on public.subjects;
create policy "subjects_admin_write" on public.subjects for all
  using (public.is_topicedge_admin()) with check (public.is_topicedge_admin());

drop policy if exists "topics_select_all" on public.topics;
create policy "topics_select_all" on public.topics for select using (true);
drop policy if exists "topics_admin_write" on public.topics;
create policy "topics_admin_write" on public.topics for all
  using (public.is_topicedge_admin()) with check (public.is_topicedge_admin());

drop policy if exists "questions_open_all" on public.questions;
create policy "questions_open_all" on public.questions for all using (true) with check (true);
drop policy if exists "question_options_select_all" on public.question_options;
create policy "question_options_select_all" on public.question_options for select using (true);
drop policy if exists "question_options_write_all" on public.question_options;
create policy "question_options_write_all" on public.question_options for all
  using (public.is_topicedge_admin()) with check (public.is_topicedge_admin());
drop policy if exists "question_images_select_all" on public.question_images;
create policy "question_images_select_all" on public.question_images for select using (true);
drop policy if exists "question_images_write_all" on public.question_images;
create policy "question_images_write_all" on public.question_images for all
  using (public.is_topicedge_admin()) with check (public.is_topicedge_admin());

drop policy if exists "platform_settings_read" on public.platform_settings;
create policy "platform_settings_read" on public.platform_settings for select using (true);
drop policy if exists "platform_settings_write" on public.platform_settings;
create policy "platform_settings_write" on public.platform_settings for all using (true) with check (true);

drop policy if exists "users_open_all" on public.users;
create policy "users_open_all" on public.users for all using (true) with check (true);
drop policy if exists "profiles_open_all" on public.profiles;
create policy "profiles_open_all" on public.profiles for all using (true) with check (true);
drop policy if exists "student_attempts_open_all" on public.student_attempts;
create policy "student_attempts_open_all" on public.student_attempts for all using (true) with check (true);
drop policy if exists "student_answers_open_all" on public.student_answers;
create policy "student_answers_open_all" on public.student_answers for all using (true) with check (true);
drop policy if exists "competition_scores_open_all" on public.competition_scores;
create policy "competition_scores_open_all" on public.competition_scores for all using (true) with check (true);
drop policy if exists "competition_results_open_all" on public.competition_results;
create policy "competition_results_open_all" on public.competition_results for all using (true) with check (true);
drop policy if exists "payments_open_all" on public.payments;
create policy "payments_open_all" on public.payments for all using (true) with check (true);
drop policy if exists "payment_records_open_all" on public.payment_records;
create policy "payment_records_open_all" on public.payment_records for all using (true) with check (true);
drop policy if exists "entitlements_open_all" on public.entitlements;
create policy "entitlements_open_all" on public.entitlements for all using (true) with check (true);
drop policy if exists "activity_logs_open_all" on public.activity_logs;
create policy "activity_logs_open_all" on public.activity_logs for all using (true) with check (true);
drop policy if exists "ai_question_history_open_all" on public.ai_question_history;
create policy "ai_question_history_open_all" on public.ai_question_history for all using (true) with check (true);
drop policy if exists "live_sessions_open_all" on public.live_sessions;
create policy "live_sessions_open_all" on public.live_sessions for all using (true) with check (true);
drop policy if exists "group_messages_open_all" on public.group_messages;
create policy "group_messages_open_all" on public.group_messages for all using (true) with check (true);
drop policy if exists "group_members_open_all" on public.group_members;
create policy "group_members_open_all" on public.group_members for all using (true) with check (true);
drop policy if exists "study_groups_open_all" on public.study_groups;
create policy "study_groups_open_all" on public.study_groups for all using (true) with check (true);

grant select on public.competition_analytics_public to anon, authenticated;

-- -------------------------------------------------------------------------
-- 13. Supabase Storage Buckets & Policies
-- -------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('question-uploads', 'question-uploads', true, 26214400, array['application/pdf', 'text/csv', 'text/plain', 'application/json']),
  ('question-images',  'question-images',  true, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('payment-proofs',   'payment-proofs',   true, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('group-media',      'group-media',      true, 52428800, null)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "group_media_read" on storage.objects;
drop policy if exists "group_media_insert" on storage.objects;
drop policy if exists "group_media_update" on storage.objects;
drop policy if exists "group_media_delete" on storage.objects;
drop policy if exists "topicedge_storage_select" on storage.objects;
drop policy if exists "topicedge_storage_insert" on storage.objects;
drop policy if exists "topicedge_storage_update" on storage.objects;
drop policy if exists "topicedge_storage_delete" on storage.objects;

create policy "topicedge_storage_select" on storage.objects
  for select using (bucket_id in ('question-uploads', 'question-images', 'payment-proofs', 'group-media'));
create policy "topicedge_storage_insert" on storage.objects
  for insert with check (bucket_id in ('question-uploads', 'question-images', 'payment-proofs', 'group-media'));
create policy "topicedge_storage_update" on storage.objects
  for update using (bucket_id in ('question-uploads', 'question-images', 'payment-proofs', 'group-media'));
create policy "topicedge_storage_delete" on storage.objects
  for delete using (bucket_id in ('question-uploads', 'question-images', 'payment-proofs', 'group-media'));

-- -------------------------------------------------------------------------
-- 14. Supabase Realtime Publication (Instant Live Updates Across Devices)
-- -------------------------------------------------------------------------
do $$
declare
  v_table text;
  v_tables text[] := array[
    'users',
    'profiles',
    'questions',
    'student_attempts',
    'competition_scores',
    'competition_results',
    'platform_settings',
    'payments',
    'entitlements',
    'activity_logs',
    'live_sessions',
    'group_messages',
    'group_members',
    'study_groups'
  ];
begin
  foreach v_table in array v_tables loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

-- -------------------------------------------------------------------------
-- 15. JAMB Recommended Novels & Chapters (Permanent Live Website Storage)
-- -------------------------------------------------------------------------
create table if not exists public.jamb_novels (
  id text primary key,
  title text not null,
  author text not null default '',
  exam_year text not null default '',
  description text not null default '',
  cover_url text not null default '',
  status text not null default 'published' check (status in ('draft', 'published')),
  chapters_json jsonb not null default '[]'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_jamb_novels_status_updated on public.jamb_novels (status, updated_at desc);

create table if not exists public.jamb_novel_chapters (
  id text primary key,
  novel_id text not null references public.jamb_novels(id) on delete cascade,
  chapter_number integer not null default 1 check (chapter_number >= 1 and chapter_number <= 500),
  title text not null default '',
  summary text not null default '',
  content text not null default '',
  word_count integer not null default 0,
  source_file_name text not null default '',
  status text not null default 'published' check (status in ('draft', 'published')),
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_jamb_novel_chapters_novel_num
  on public.jamb_novel_chapters (novel_id, chapter_number asc);

alter table public.jamb_novels enable row level security;
alter table public.jamb_novel_chapters enable row level security;

drop policy if exists "jamb_novels_open_all" on public.jamb_novels;
create policy "jamb_novels_open_all" on public.jamb_novels for all using (true) with check (true);

drop policy if exists "jamb_novel_chapters_open_all" on public.jamb_novel_chapters;
create policy "jamb_novel_chapters_open_all" on public.jamb_novel_chapters for all using (true) with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.jamb_novels to anon, authenticated;
grant select, insert, update, delete on public.jamb_novel_chapters to anon, authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.jamb_novels;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.jamb_novel_chapters;
  exception when duplicate_object then null;
  end;
end $$;

notify pgrst, 'reload schema';
