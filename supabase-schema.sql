-- =========================================================================
-- TopicEdge UTME — Supabase Cloud Database Schema
-- Paste this entire script into your Supabase Dashboard -> SQL Editor -> Run
-- =========================================================================

-- 1. Students & Users table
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

-- 2. Past & AI Questions table (synced live from Admin image upload / bulk import)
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
create index if not exists idx_questions_topic on public.questions (topic_id);

-- 3. Live Study Sessions table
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

-- 4. Weekly Saturday Competition Scores table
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

-- 5. Group Chat Messages & Voice Notes table (WhatsApp-style live chat across all devices)
create table if not exists public.group_messages (
  id text primary key,
  group_id text not null,
  sender_uid text not null,
  sender_name text not null,
  sender_photo_url text,
  sender_is_host boolean not null default false,
  sender_is_official boolean not null default false,
  type text not null check (type in ('text', 'voice')),
  text text not null default '',
  audio_url text,
  audio_duration_sec integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_group_messages_group_created
  on public.group_messages (group_id, created_at asc);

-- Upgrade existing group_messages table to support images, files & 20-minute voice notes
alter table public.group_messages drop constraint if exists group_messages_type_check;
alter table public.group_messages
  add constraint group_messages_type_check check (type in ('text', 'voice', 'image', 'file'));
alter table public.group_messages add column if not exists media_url text;
alter table public.group_messages add column if not exists file_name text;
alter table public.group_messages add column if not exists file_mime text;
alter table public.group_messages add column if not exists file_size_bytes bigint;

-- 6. Group Members table (Admin can add, approve, remove & restore members across devices)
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

create index if not exists idx_group_members_group_status
  on public.group_members (group_id, status);

-- 7. Payments table (Submission proofs sync instantly to Admin Portal)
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
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 minutes'),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text
);

create index if not exists idx_payments_student on public.payments (student_id, created_at desc);
create index if not exists idx_payments_status on public.payments (status, created_at desc);

-- 8. Entitlements table (Unlocks the student's 4 purchased subjects INSTANTLY on approval)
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

-- Enable Row Level Security (RLS)
alter table public.users enable row level security;
alter table public.questions enable row level security;
alter table public.live_sessions enable row level security;
alter table public.competition_scores enable row level security;
alter table public.group_messages enable row level security;
alter table public.group_members enable row level security;
alter table public.payments enable row level security;
alter table public.entitlements enable row level security;

-- Open read/write policies for client anon key (zero RLS / permission errors)
-- NOTE: Passwords in public.users are stored strictly as salted PBKDF2 hashes (never plaintext).
drop policy if exists "users_open_all" on public.users;
create policy "users_open_all" on public.users for all using (true) with check (true);

drop policy if exists "questions_open_all" on public.questions;
create policy "questions_open_all" on public.questions for all using (true) with check (true);

drop policy if exists "live_sessions_open_all" on public.live_sessions;
create policy "live_sessions_open_all" on public.live_sessions for all using (true) with check (true);

drop policy if exists "competition_scores_open_all" on public.competition_scores;
create policy "competition_scores_open_all" on public.competition_scores for all using (true) with check (true);

drop policy if exists "group_messages_open_all" on public.group_messages;
create policy "group_messages_open_all" on public.group_messages for all using (true) with check (true);

drop policy if exists "group_members_open_all" on public.group_members;
create policy "group_members_open_all" on public.group_members for all using (true) with check (true);

drop policy if exists "payments_open_all" on public.payments;
create policy "payments_open_all" on public.payments for all using (true) with check (true);

drop policy if exists "entitlements_open_all" on public.entitlements;
create policy "entitlements_open_all" on public.entitlements for all using (true) with check (true);

-- Storage bucket for 20-minute voice notes, camera photos, gallery pictures & PDF books/files
insert into storage.buckets (id, name, public)
values ('group-media', 'group-media', true)
on conflict (id) do update set public = true;

drop policy if exists "group_media_read" on storage.objects;
create policy "group_media_read" on storage.objects
  for select using (bucket_id = 'group-media');

drop policy if exists "group_media_insert" on storage.objects;
create policy "group_media_insert" on storage.objects
  for insert with check (bucket_id = 'group-media');

drop policy if exists "group_media_update" on storage.objects;
create policy "group_media_update" on storage.objects
  for update using (bucket_id = 'group-media');

drop policy if exists "group_media_delete" on storage.objects;
create policy "group_media_delete" on storage.objects
  for delete using (bucket_id = 'group-media');

-- Enable Realtime subscriptions so questions, chat, members, payments & unlocks sync instantly across devices
do $$
begin
  begin
    alter publication supabase_realtime add table public.questions;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.live_sessions;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.competition_scores;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.group_messages;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.group_members;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.payments;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.entitlements;
  exception when duplicate_object then null;
  end;
end $$;
