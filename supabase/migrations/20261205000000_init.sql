-- Hisseki off-chain store.
--
-- Stellar holds the proof (challenges, milestone hashes, seal). This schema
-- holds what the chain cannot: display metadata, the evidence files whose
-- SHA-256 is anchored on-chain, timelapse markers, reports and moderation.
--
-- Writes happen only from trusted server code with the service role, after the
-- matching on-chain call succeeded. The anon role can read public data only.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Artists
-- ---------------------------------------------------------------------------

create table public.artists (
  address     text primary key
              check (address ~ '^[GC][A-Z2-7]{55}$'),
  alias       text not null
              check (char_length(alias) between 1 and 40),
  handle      text unique
              check (handle ~ '^[a-z0-9_]{2,24}$'),
  created_at  timestamptz not null default now()
);

comment on table public.artists is
  'Public display name for a Stellar account or passkey smart account. Never stores keys.';

-- ---------------------------------------------------------------------------
-- Works (mirror of on-chain artist/slug, plus app-only moderation state)
-- ---------------------------------------------------------------------------

create type public.moderation_state as enum ('none', 'under_review', 'revoked', 'hidden');

create table public.works (
  id                uuid primary key default gen_random_uuid(),
  artist_address    text not null references public.artists(address) on delete restrict,
  slug              text not null
                    check (octet_length(slug) between 1 and 64 and position('/' in slug) = 0),
  title             text check (title is null or char_length(title) between 1 and 120),
  medium            text not null default 'digital',
  moderation_state  public.moderation_state not null default 'none',
  created_at        timestamptz not null default now(),
  unique (artist_address, slug)
);

comment on column public.works.moderation_state is
  'App-only. Changed exclusively by a moderator action. Reports never change it.';

-- ---------------------------------------------------------------------------
-- Evidence files (their SHA-256 is what the contract stores)
-- ---------------------------------------------------------------------------

create type public.evidence_kind as enum ('milestone_capture', 'final_export', 'clean_export', 'timelapse');

create table public.evidence_files (
  id               uuid primary key default gen_random_uuid(),
  work_id          uuid not null references public.works(id) on delete cascade,
  kind             public.evidence_kind not null,
  -- 0-based on-chain milestone index for captures; null otherwise.
  milestone_index  integer check (milestone_index is null or milestone_index between 0 and 63),
  sha256           text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path     text not null,
  mime_type        text not null,
  byte_size        bigint not null check (byte_size > 0),
  width            integer,
  height           integer,
  created_at       timestamptz not null default now(),
  check ((kind = 'milestone_capture') = (milestone_index is not null))
);

create unique index evidence_files_capture_uq
  on public.evidence_files (work_id, milestone_index)
  where kind = 'milestone_capture';
create unique index evidence_files_single_uq
  on public.evidence_files (work_id, kind)
  where kind <> 'milestone_capture';

-- ---------------------------------------------------------------------------
-- Timelapse markers (artist marks the second where each code appears)
-- ---------------------------------------------------------------------------

create table public.timelapse_markers (
  work_id          uuid not null references public.works(id) on delete cascade,
  -- 0-based milestone index, or null for the closing (seal) challenge.
  milestone_index  integer check (milestone_index is null or milestone_index between 0 and 63),
  at_seconds       numeric(10, 3) not null check (at_seconds >= 0),
  created_at       timestamptz not null default now()
);

create unique index timelapse_markers_uq
  on public.timelapse_markers (work_id, coalesce(milestone_index, -1));

-- ---------------------------------------------------------------------------
-- Reports (no login) and moderation (allowlisted moderators)
-- ---------------------------------------------------------------------------

create type public.report_reason as enum (
  'fabricated_process',
  'ai_generated',
  'copy_or_plagiarism',
  'impersonation',
  'inappropriate_or_illegal',
  'other'
);

create table public.reports (
  id             uuid primary key default gen_random_uuid(),
  work_id        uuid not null references public.works(id) on delete cascade,
  reason         public.report_reason not null,
  details        text check (details is null or char_length(details) <= 500),
  evidence_url   text check (evidence_url is null or char_length(evidence_url) <= 500),
  contact_email  text check (contact_email is null or char_length(contact_email) <= 254),
  -- Salted hash used for the 3 reports / IP / work / day limit. Never the raw IP.
  reporter_hash  text not null,
  created_at     timestamptz not null default now(),
  check (reason not in ('other', 'fabricated_process') or details is not null)
);

create index reports_work_created_idx on public.reports (work_id, created_at desc);
create index reports_rate_idx on public.reports (work_id, reporter_hash, created_at);

create type public.moderation_action as enum ('dismiss', 'under_review', 'revoke_seal', 'hide', 'restore');

create table public.moderation_actions (
  id                 uuid primary key default gen_random_uuid(),
  work_id            uuid not null references public.works(id) on delete cascade,
  action             public.moderation_action not null,
  note               text not null check (char_length(note) between 1 and 1000),
  moderator_address  text not null check (moderator_address ~ '^[GC][A-Z2-7]{55}$'),
  created_at         timestamptz not null default now()
);

create index moderation_actions_work_idx on public.moderation_actions (work_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row level security: anon reads public data only. No anon writes anywhere.
-- ---------------------------------------------------------------------------

alter table public.artists            enable row level security;
alter table public.works              enable row level security;
alter table public.evidence_files     enable row level security;
alter table public.timelapse_markers  enable row level security;
alter table public.reports            enable row level security;
alter table public.moderation_actions enable row level security;

create policy "artists are public"
  on public.artists for select
  to anon, authenticated
  using (true);

-- Work rows stay readable even when hidden, so the public page can tell
-- "hidden by moderation" (404) apart from "never registered in the studio".
-- Hidden works expose no evidence: see the policies below.
create policy "works are public"
  on public.works for select
  to anon, authenticated
  using (true);

create policy "evidence of visible works is public"
  on public.evidence_files for select
  to anon, authenticated
  using (exists (
    select 1 from public.works w
    where w.id = evidence_files.work_id and w.moderation_state <> 'hidden'
  ));

create policy "markers of visible works are public"
  on public.timelapse_markers for select
  to anon, authenticated
  using (exists (
    select 1 from public.works w
    where w.id = timelapse_markers.work_id and w.moderation_state <> 'hidden'
  ));

-- reports and moderation_actions: no policies, so only the service role can touch them.

-- ---------------------------------------------------------------------------
-- Storage: evidence bucket. Public read (the files are the public proof);
-- uploads go through the server with the service role. The "hide" moderation
-- action must also delete the work's objects, because public bucket URLs do
-- not go through RLS.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('evidence', 'evidence', true)
on conflict (id) do nothing;
