-- Execute this file as one operation in Supabase SQL Editor.
-- The explicit transaction prevents a partially applied achievement system.
begin;

create extension if not exists pgcrypto;

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  category text not null,
  title text not null,
  description text not null,
  threshold integer,
  priority integer not null default 0,
  card_variant text not null,
  image_strategy text not null,
  share_text text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint achievements_category_check
    check (category in ('origin', 'species', 'countries', 'rarity', 'score')),
  constraint achievements_card_variant_check
    check (card_variant in ('origin', 'wildlife_milestone', 'explorer', 'rare_wildlife', 'score')),
  constraint achievements_image_strategy_check
    check (image_strategy in ('related_taxon', 'fallback', 'none')),
  constraint achievements_threshold_check check (threshold is null or threshold > 0)
);

-- CTAS preserves the source column types without copying constraints, defaults,
-- keys or indexes. Both relationship columns intentionally remain nullable.
do $$
begin
  if to_regclass('public.user_achievements') is null then
    create table public.user_achievements as
      select e.encounter_id, e.taxon_id
      from public.encounters e
      with no data;
  end if;
end
$$;

alter table public.user_achievements
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists user_id uuid,
  add column if not exists achievement_id uuid,
  add column if not exists earned_on date,
  add column if not exists earned_at timestamptz,
  add column if not exists unlocked_at timestamptz default now(),
  add column if not exists metadata jsonb default '{}'::jsonb,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

alter table public.user_achievements
  alter column id set not null,
  alter column id set default gen_random_uuid(),
  alter column user_id set not null,
  alter column achievement_id set not null,
  alter column earned_on set not null,
  alter column earned_at set not null,
  alter column unlocked_at set not null,
  alter column unlocked_at set default now(),
  alter column metadata set not null,
  alter column metadata set default '{}'::jsonb,
  alter column created_at set not null,
  alter column created_at set default now(),
  alter column updated_at set not null,
  alter column updated_at set default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_achievements'::regclass
      and contype = 'p'
  ) then
    alter table public.user_achievements
      add constraint user_achievements_pkey primary key (id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_achievements'::regclass
      and conname = 'user_achievements_user_achievement_key'
  ) then
    alter table public.user_achievements
      add constraint user_achievements_user_achievement_key
      unique (user_id, achievement_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_achievements'::regclass
      and conname = 'user_achievements_user_id_fkey'
  ) then
    alter table public.user_achievements
      add constraint user_achievements_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_achievements'::regclass
      and conname = 'user_achievements_achievement_id_fkey'
  ) then
    alter table public.user_achievements
      add constraint user_achievements_achievement_id_fkey
      foreign key (achievement_id) references public.achievements(id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_achievements'::regclass
      and conname = 'user_achievements_encounter_id_fkey'
  ) then
    alter table public.user_achievements
      add constraint user_achievements_encounter_id_fkey
      foreign key (encounter_id) references public.encounters(encounter_id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_achievements'::regclass
      and conname = 'user_achievements_taxon_id_fkey'
  ) then
    alter table public.user_achievements
      add constraint user_achievements_taxon_id_fkey
      foreign key (taxon_id) references public.taxa(taxon_id) on delete set null;
  end if;
end
$$;

create index if not exists user_achievements_user_id_idx
  on public.user_achievements (user_id);
create index if not exists user_achievements_recent_idx
  on public.user_achievements (user_id, earned_on desc, earned_at desc);
create index if not exists user_achievements_achievement_id_idx
  on public.user_achievements (achievement_id);
create index if not exists user_achievements_encounter_id_idx
  on public.user_achievements (encounter_id);
create index if not exists user_achievements_taxon_id_idx
  on public.user_achievements (taxon_id);

create or replace function public.set_achievement_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists achievements_set_updated_at on public.achievements;
create trigger achievements_set_updated_at
before update on public.achievements
for each row execute function public.set_achievement_updated_at();

drop trigger if exists user_achievements_set_updated_at on public.user_achievements;
create trigger user_achievements_set_updated_at
before update on public.user_achievements
for each row execute function public.set_achievement_updated_at();

insert into public.achievements (
  code, category, title, description, threshold, priority,
  card_variant, image_strategy, share_text, is_active
) values
  ('first_encounter', 'origin', 'Primer avistamiento', 'Tu colección Seen comenzó aquí.', 1, 10, 'origin', 'related_taxon', 'He conseguido «Primer avistamiento» en Seen. Mi colección comienza aquí.', true),
  ('species_5', 'species', '5 especies vistas', 'Has registrado 5 especies diferentes.', 5, 20, 'wildlife_milestone', 'related_taxon', 'He conseguido «5 especies vistas» en Seen. He registrado 5 especies diferentes.', true),
  ('species_10', 'species', '10 especies vistas', 'Has registrado 10 especies diferentes.', 10, 30, 'wildlife_milestone', 'related_taxon', 'He conseguido «10 especies vistas» en Seen. He registrado 10 especies diferentes.', true),
  ('species_25', 'species', '25 especies vistas', 'Has registrado 25 especies diferentes.', 25, 40, 'wildlife_milestone', 'related_taxon', 'He conseguido «25 especies vistas» en Seen. He registrado 25 especies diferentes.', true),
  ('species_50', 'species', '50 especies vistas', 'Has registrado 50 especies diferentes.', 50, 50, 'wildlife_milestone', 'related_taxon', 'He conseguido «50 especies vistas» en Seen. He registrado 50 especies diferentes.', true),
  ('species_100', 'species', '100 especies vistas', 'Has registrado 100 especies diferentes.', 100, 60, 'wildlife_milestone', 'related_taxon', 'He conseguido «100 especies vistas» en Seen. He registrado 100 especies diferentes.', true),
  ('countries_5', 'countries', '5 países explorados', 'Tus avistamientos ya recorren 5 países.', 5, 25, 'explorer', 'related_taxon', 'He conseguido «5 países explorados» en Seen. Mis avistamientos ya recorren 5 países.', true),
  ('countries_10', 'countries', '10 países explorados', 'Tus avistamientos ya recorren 10 países.', 10, 35, 'explorer', 'related_taxon', 'He conseguido «10 países explorados» en Seen. Mis avistamientos ya recorren 10 países.', true),
  ('countries_25', 'countries', '25 países explorados', 'Tus avistamientos ya recorren 25 países.', 25, 45, 'explorer', 'related_taxon', 'He conseguido «25 países explorados» en Seen. Mis avistamientos ya recorren 25 países.', true),
  ('first_rare_species', 'rarity', 'Primera especie rara', 'Has registrado tu primera especie rara.', null, 80, 'rare_wildlife', 'related_taxon', 'He conseguido «Primera especie rara» en Seen. He registrado mi primera especie rara.', true),
  ('first_very_rare_species', 'rarity', 'Primera especie muy rara', 'Has registrado una especie muy rara.', null, 90, 'rare_wildlife', 'related_taxon', 'He conseguido «Primera especie muy rara» en Seen. He registrado una especie muy rara.', true),
  ('score_1000', 'score', '1.000 puntos Seen', 'Has alcanzado 1.000 puntos Seen.', 1000, 55, 'score', 'related_taxon', 'He conseguido «1.000 puntos Seen» en Seen.', true),
  ('score_5000', 'score', '5.000 puntos Seen', 'Has alcanzado 5.000 puntos Seen.', 5000, 70, 'score', 'related_taxon', 'He conseguido «5.000 puntos Seen» en Seen.', true),
  ('score_10000', 'score', '10.000 puntos Seen', 'Has alcanzado 10.000 puntos Seen.', 10000, 85, 'score', 'related_taxon', 'He conseguido «10.000 puntos Seen» en Seen.', true)
on conflict (code) do update set
  category = excluded.category,
  title = excluded.title,
  description = excluded.description,
  threshold = excluded.threshold,
  priority = excluded.priority,
  card_variant = excluded.card_variant,
  image_strategy = excluded.image_strategy,
  share_text = excluded.share_text,
  is_active = excluded.is_active,
  updated_at = now();

create or replace function public.calculate_user_achievement_candidates(p_user_id uuid)
returns table (
  achievement_code text,
  earned_on date,
  earned_at timestamptz,
  encounter_id text,
  taxon_id text,
  metadata jsonb
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
with ordered as (
  select
    e.encounter_id,
    e.taxon_id,
    e.country,
    e.date_seen,
    e.created_at,
    lower(trim(coalesce(e.country, ''))) as normalized_country,
    translate(lower(trim(coalesce(t.difficulty_label_es, ''))), 'áéíóúü', 'aeiouu') as normalized_difficulty,
    coalesce(t.seen_score, 0) as taxon_score,
    row_number() over (
      order by e.date_seen asc, e.created_at asc, e.encounter_id asc
    ) as encounter_rank
  from public.encounters e
  left join public.taxa t on t.taxon_id = e.taxon_id
  where e.user_id = p_user_id
    and e.date_seen is not null
),
first_taxa as (
  select * from (
    select o.*, row_number() over (
      partition by o.taxon_id
      order by o.date_seen asc, o.created_at asc, o.encounter_id asc
    ) as taxon_occurrence
    from ordered o
    where o.taxon_id is not null
  ) ranked
  where taxon_occurrence = 1
),
ranked_taxa as (
  select
    ft.*,
    row_number() over (
      order by ft.date_seen asc, ft.created_at asc, ft.encounter_id asc
    ) as species_count,
    sum(ft.taxon_score) over (
      order by ft.date_seen asc, ft.created_at asc, ft.encounter_id asc
      rows between unbounded preceding and current row
    ) as cumulative_score
  from first_taxa ft
),
first_countries as (
  select * from (
    select o.*, row_number() over (
      partition by o.normalized_country
      order by o.date_seen asc, o.created_at asc, o.encounter_id asc
    ) as country_occurrence
    from ordered o
    where o.normalized_country <> ''
  ) ranked
  where country_occurrence = 1
),
ranked_countries as (
  select
    fc.*,
    row_number() over (
      order by fc.date_seen asc, fc.created_at asc, fc.encounter_id asc
    ) as countries_count
  from first_countries fc
),
rarities as (
  select * from (
    select
      o.*,
      row_number() over (
        partition by o.normalized_difficulty
        order by o.date_seen asc, o.created_at asc, o.encounter_id asc
      ) as rarity_occurrence
    from ordered o
    where o.normalized_difficulty in ('raro', 'muy raro')
  ) ranked
  where rarity_occurrence = 1
),
first_encounter_candidate as (
  select
    'first_encounter'::text as achievement_code,
    o.date_seen as earned_on,
    coalesce(
      o.created_at,
      o.date_seen::timestamp at time zone 'UTC'
    ) as earned_at,
    o.encounter_id::text as encounter_id,
    o.taxon_id::text as taxon_id,
    jsonb_build_object('encounters_count', 1) as metadata
  from ordered o
  where o.encounter_rank = 1
),
species_candidates as (
  select
    ('species_' || threshold.value)::text as achievement_code,
    rt.date_seen as earned_on,
    coalesce(
      rt.created_at,
      rt.date_seen::timestamp at time zone 'UTC'
    ) as earned_at,
    rt.encounter_id::text as encounter_id,
    rt.taxon_id::text as taxon_id,
    jsonb_build_object('threshold', threshold.value, 'species_count', rt.species_count) as metadata
  from ranked_taxa rt
  join (values (5), (10), (25), (50), (100)) threshold(value)
    on rt.species_count = threshold.value
),
country_candidates as (
  select
    ('countries_' || threshold.value)::text as achievement_code,
    rc.date_seen as earned_on,
    coalesce(
      rc.created_at,
      rc.date_seen::timestamp at time zone 'UTC'
    ) as earned_at,
    rc.encounter_id::text as encounter_id,
    rc.taxon_id::text as taxon_id,
    jsonb_build_object(
      'threshold', threshold.value,
      'countries_count', rc.countries_count,
      'country', rc.country
    ) as metadata
  from ranked_countries rc
  join (values (5), (10), (25)) threshold(value)
    on rc.countries_count = threshold.value
),
rarity_candidates as (
  select
    case r.normalized_difficulty
      when 'muy raro' then 'first_very_rare_species'
      else 'first_rare_species'
    end::text as achievement_code,
    r.date_seen as earned_on,
    coalesce(
      r.created_at,
      r.date_seen::timestamp at time zone 'UTC'
    ) as earned_at,
    r.encounter_id::text as encounter_id,
    r.taxon_id::text as taxon_id,
    jsonb_build_object('difficulty', r.normalized_difficulty) as metadata
  from rarities r
),
score_candidates as (
  select
    ('score_' || threshold.value)::text as achievement_code,
    rt.date_seen as earned_on,
    coalesce(
      rt.created_at,
      rt.date_seen::timestamp at time zone 'UTC'
    ) as earned_at,
    rt.encounter_id::text as encounter_id,
    rt.taxon_id::text as taxon_id,
    jsonb_build_object('threshold', threshold.value, 'seen_score', rt.cumulative_score) as metadata
  from ranked_taxa rt
  join (values (1000), (5000), (10000)) threshold(value)
    on rt.cumulative_score >= threshold.value
   and rt.cumulative_score - rt.taxon_score < threshold.value
)
select * from first_encounter_candidate
union all select * from species_candidates
union all select * from country_candidates
union all select * from rarity_candidates
union all select * from score_candidates;
$$;

create or replace function public.refresh_user_achievements(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  managed_achievement_codes constant text[] := array[
    'first_encounter',
    'species_5',
    'species_10',
    'species_25',
    'species_50',
    'species_100',
    'countries_5',
    'countries_10',
    'countries_25',
    'first_rare_species',
    'first_very_rare_species',
    'score_1000',
    'score_5000',
    'score_10000'
  ]::text[];
begin
  if p_user_id is null then
    return;
  end if;

  -- A transaction-scoped 64-bit hash serializes refreshes for one UUID while
  -- allowing different users to refresh independently.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  insert into public.user_achievements (
    user_id, achievement_id, earned_on, earned_at,
    encounter_id, taxon_id, metadata
  )
  select
    p_user_id,
    a.id,
    c.earned_on,
    c.earned_at,
    e.encounter_id,
    e.taxon_id,
    c.metadata
  from public.calculate_user_achievement_candidates(p_user_id) c
  join public.achievements a
    on a.code = c.achievement_code and a.is_active
  left join public.encounters e
    on e.encounter_id::text = c.encounter_id
   and e.user_id = p_user_id
  on conflict (user_id, achievement_id) do update set
    earned_on = excluded.earned_on,
    earned_at = excluded.earned_at,
    encounter_id = excluded.encounter_id,
    taxon_id = excluded.taxon_id,
    metadata = excluded.metadata,
    updated_at = now();

  delete from public.user_achievements ua
  using public.achievements managed_achievement
  where ua.user_id = p_user_id
    and managed_achievement.id = ua.achievement_id
    and managed_achievement.code = any(managed_achievement_codes)
    and not exists (
      select 1
      from public.calculate_user_achievement_candidates(p_user_id) c
      join public.achievements a
        on a.code = c.achievement_code and a.is_active
      where a.id = ua.achievement_id
    );
end;
$$;

create or replace function public.refresh_my_achievements()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform public.refresh_user_achievements(current_user_id);
end;
$$;

alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'achievements'
      and policyname = 'achievements_authenticated_select'
  ) then
    create policy achievements_authenticated_select
      on public.achievements for select to authenticated
      using (is_active);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_achievements'
      and policyname = 'user_achievements_own_select'
  ) then
    create policy user_achievements_own_select
      on public.user_achievements for select to authenticated
      using (auth.uid() = user_id);
  end if;
end
$$;

revoke all on table public.achievements from public, anon, authenticated;
revoke all on table public.user_achievements from public, anon, authenticated;
grant select on table public.achievements to authenticated;
grant select on table public.user_achievements to authenticated;

revoke all on function public.calculate_user_achievement_candidates(uuid) from public, anon, authenticated;
revoke all on function public.refresh_user_achievements(uuid) from public, anon, authenticated;
revoke all on function public.set_achievement_updated_at() from public, anon, authenticated;
revoke all on function public.refresh_my_achievements() from public, anon;
grant execute on function public.refresh_my_achievements() to authenticated;

do $$
declare
  existing_user_id uuid;
begin
  for existing_user_id in
    select distinct e.user_id
    from public.encounters e
    join auth.users u on u.id = e.user_id
    where e.user_id is not null
  loop
    perform public.refresh_user_achievements(existing_user_id);
  end loop;
end
$$;

create or replace function public.sync_achievements_after_encounter_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and
     old.user_id is not distinct from new.user_id and
     old.taxon_id is not distinct from new.taxon_id and
     old.country is not distinct from new.country and
     old.date_seen is not distinct from new.date_seen and
     old.created_at is not distinct from new.created_at then
    return new;
  end if;

  if tg_op = 'DELETE' then
    perform public.refresh_user_achievements(old.user_id);
    return old;
  elsif tg_op = 'INSERT' then
    perform public.refresh_user_achievements(new.user_id);
    return new;
  end if;

  if old.user_id is distinct from new.user_id then
    -- Acquire two user locks in UUID order to avoid opposite-order deadlocks.
    if old.user_id is null then
      perform public.refresh_user_achievements(new.user_id);
    elsif new.user_id is null then
      perform public.refresh_user_achievements(old.user_id);
    elsif old.user_id < new.user_id then
      perform public.refresh_user_achievements(old.user_id);
      perform public.refresh_user_achievements(new.user_id);
    else
      perform public.refresh_user_achievements(new.user_id);
      perform public.refresh_user_achievements(old.user_id);
    end if;

    return new;
  end if;

  perform public.refresh_user_achievements(new.user_id);

  return new;
end;
$$;

revoke all on function public.sync_achievements_after_encounter_change()
  from public, anon, authenticated;

drop trigger if exists encounters_sync_achievements on public.encounters;
create trigger encounters_sync_achievements
after insert or update or delete on public.encounters
for each row execute function public.sync_achievements_after_encounter_change();

commit;
