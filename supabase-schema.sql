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
  begin
    alter publication supabase_realtime add table public.study_groups;
  exception when duplicate_object then null;
  end;
end $$;

-- 9. Official Study Groups Registry (3 Official 3★ Verified Platforms)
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

alter table public.study_groups enable row level security;
drop policy if exists "study_groups_open_all" on public.study_groups;
create policy "study_groups_open_all" on public.study_groups for all using (true) with check (true);

insert into public.study_groups (id, name, subject, description, reason, planned_members, creator_uid, creator_name, status, is_official, post_mode)
values
  (
    'official-topicedge-utme',
    'TopicEdge UTME',
    'all',
    'Official TopicEdge UTME announcements, new past question alerts, mock exam schedules, referral bonus updates, and student notices.',
    'Official announcement channel operated by TopicEdge UTME.',
    5000,
    'owner',
    'TopicEdge UTME',
    'approved',
    true,
    'announcements'
  ),
  (
    'official-topicedge-competition',
    'TopicEdge Competition',
    'all',
    'Official weekly Saturday UTME competition hub (12:00 AM – 11:59 PM WAT). Take the challenge, view rankings, and celebrate the ₦200 airtime winner!',
    'Official weekly Saturday competition channel.',
    5000,
    'owner',
    'TopicEdge UTME',
    'approved',
    true,
    'open'
  ),
  (
    'official-topicedge-interaction',
    'TopicEdge Interaction',
    'all',
    'Open community lounge for EVERY TopicEdge student from different schools! Meet fellow candidates, talk together, ask questions, and share voice notes, photos, and PDF books.',
    'Official open interaction lounge for all registered students across different schools.',
    5000,
    'owner',
    'TopicEdge UTME',
    'approved',
    true,
    'open'
  )
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  post_mode = excluded.post_mode,
  is_official = true,
  status = 'approved',
  updated_at = now();

-- Auto-join EVERY newly registered user into all 3 official platforms immediately
create or replace function public.auto_join_official_groups()
returns trigger
language plpgsql
security definer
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
  for each row
  execute function public.auto_join_official_groups();

-- Backfill ALL existing registered users into the 3 official platforms (preserves any removed bans)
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

-- =========================================================================
-- 10. Fast Instant Unlock Trigger (Payment Approved => ALL Subjects Unlocked!)
-- =========================================================================
create index if not exists idx_questions_subject_status_source
  on public.questions (subject_id, status, source_type);
create index if not exists idx_entitlements_student_subject_active
  on public.entitlements (student_id, subject_id, active);

create or replace function public.auto_unlock_payment_entitlements()
returns trigger
language plpgsql
security definer
as $$
declare
  v_sid text;
  v_uid text;
  v_subjects text[];
begin
  if new.status = 'approved' then
    v_subjects := case
      when new.subject_ids is not null and array_length(new.subject_ids, 1) > 0 then new.subject_ids
      when new.subject_id is not null and new.subject_id <> '' then array[new.subject_id]
      else array[]::text[]
    end;

    -- Unlock for payment.student_id AND any user row matching the same email (zero missed unlocks!)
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
  after insert or update of status, subject_ids on public.payments
  for each row
  execute function public.auto_unlock_payment_entitlements();

-- Backfill: ensure every already-approved payment has all its purchased subjects unlocked!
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

-- =========================================================================
-- 11. Self-Service Account Deletion RPC (Student Footer -> Delete Account)
-- =========================================================================
create or replace function public.delete_my_account(p_uid text, p_email text default '')
returns boolean
language plpgsql
security definer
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

  delete from public.group_members where uid = p_uid;
  delete from public.entitlements where student_id = p_uid;
  delete from public.payments where student_id = p_uid;
  delete from public.competition_scores where user_id = p_uid;
  delete from public.users
    where id::text = p_uid
      and lower(email) <> 'solomonmarvelous01@gmail.com';
  return true;
end;
$$;


