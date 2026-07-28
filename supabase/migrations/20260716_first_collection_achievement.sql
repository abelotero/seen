begin;

alter table public.achievements
  drop constraint if exists achievements_category_check;

alter table public.achievements
  add constraint achievements_category_check
  check (
    category in (
      'origin',
      'species',
      'countries',
      'rarity',
      'score',
      'collection'
    )
  );

alter table public.achievements
  drop constraint if exists achievements_card_variant_check;

alter table public.achievements
  add constraint achievements_card_variant_check
  check (
    card_variant in (
      'origin',
      'wildlife_milestone',
      'explorer',
      'rare_wildlife',
      'score',
      'collection'
    )
  );

insert into public.achievements (
  code,
  category,
  title,
  description,
  threshold,
  priority,
  card_variant,
  image_strategy,
  share_text,
  is_active
) values (
  'first_collection_completed',
  'collection',
  'Primera colección completada',
  'Has completado tu primera colección en Seen.',
  1,
  85,
  'collection',
  'related_taxon',
  'He conseguido «Primera colección completada» en Seen. Ya he completado mi primera colección.',
  true
)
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

create or replace function public.calculate_user_achievement_candidates(
  p_user_id uuid
)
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
    translate(
      lower(trim(coalesce(t.difficulty_label_es, ''))),
      'áéíóúü',
      'aeiouu'
    ) as normalized_difficulty,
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
  select *
  from (
    select
      o.*,
      row_number() over (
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
  select *
  from (
    select
      o.*,
      row_number() over (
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
  select *
  from (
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
collection_slots as (
  select distinct
    ct.collection_id,
    coalesce(ct.slot_key, ct.taxon_id::text) as slot_key,
    ct.taxon_id
  from public.collection_taxa ct
  where ct.taxon_id is not null
),
collection_totals as (
  select
    c.collection_id,
    c.name_es,
    coalesce(
      nullif(c.total_slots, 0),
      count(distinct cs.slot_key)::integer
    )::integer as target_slots
  from public.collections c
  left join collection_slots cs on cs.collection_id = c.collection_id
  group by c.collection_id, c.name_es, c.total_slots
),
slot_encounters as (
  select
    cs.collection_id,
    cs.slot_key,
    o.encounter_id,
    o.taxon_id,
    o.date_seen,
    o.created_at,
    row_number() over (
      partition by cs.collection_id, cs.slot_key
      order by o.date_seen asc, o.created_at asc, o.encounter_id asc
    ) as slot_occurrence
  from collection_slots cs
  join ordered o on o.taxon_id = cs.taxon_id
),
first_slot_encounters as (
  select
    se.collection_id,
    se.slot_key,
    se.encounter_id,
    se.taxon_id,
    se.date_seen,
    se.created_at
  from slot_encounters se
  where se.slot_occurrence = 1
),
collection_completion_events as (
  select
    fse.collection_id,
    fse.encounter_id,
    fse.taxon_id,
    fse.date_seen,
    fse.created_at,
    count(*)::integer as slots_completed_at_event
  from first_slot_encounters fse
  group by
    fse.collection_id,
    fse.encounter_id,
    fse.taxon_id,
    fse.date_seen,
    fse.created_at
),
ranked_collection_events as (
  select
    cce.*,
    sum(cce.slots_completed_at_event) over (
      partition by cce.collection_id
      order by
        cce.date_seen asc,
        cce.created_at asc,
        cce.encounter_id asc
      rows between unbounded preceding and current row
    )::integer as completed_slots
  from collection_completion_events cce
),
completed_collection_events as (
  select
    rce.*,
    ct.name_es as collection_name,
    greatest(ct.target_slots, rce.completed_slots)::integer as total_slots,
    row_number() over (
      partition by rce.collection_id
      order by
        rce.date_seen asc,
        rce.created_at asc,
        rce.encounter_id asc
    ) as completion_rank
  from ranked_collection_events rce
  join collection_totals ct on ct.collection_id = rce.collection_id
  where ct.target_slots > 0
    and rce.completed_slots >= ct.target_slots
),
first_completed_collections as (
  select
    cce.*,
    row_number() over (
      order by
        cce.date_seen asc,
        cce.created_at asc,
        cce.encounter_id asc,
        cce.collection_id asc
    ) as first_collection_rank
  from completed_collection_events cce
  where cce.completion_rank = 1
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
    jsonb_build_object(
      'threshold',
      threshold.value,
      'species_count',
      rt.species_count
    ) as metadata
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
      'threshold',
      threshold.value,
      'countries_count',
      rc.countries_count,
      'country',
      rc.country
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
    jsonb_build_object(
      'threshold',
      threshold.value,
      'seen_score',
      rt.cumulative_score
    ) as metadata
  from ranked_taxa rt
  join (values (1000), (5000), (10000)) threshold(value)
    on rt.cumulative_score >= threshold.value
   and rt.cumulative_score - rt.taxon_score < threshold.value
),
collection_candidate as (
  select
    'first_collection_completed'::text as achievement_code,
    fcc.date_seen as earned_on,
    coalesce(
      fcc.created_at,
      fcc.date_seen::timestamp at time zone 'UTC'
    ) as earned_at,
    fcc.encounter_id::text as encounter_id,
    fcc.taxon_id::text as taxon_id,
    jsonb_build_object(
      'collection_id',
      fcc.collection_id::text,
      'collection_name',
      fcc.collection_name,
      'completed_slots',
      fcc.completed_slots,
      'total_slots',
      fcc.total_slots
    ) as metadata
  from first_completed_collections fcc
  where fcc.first_collection_rank = 1
)
select * from first_encounter_candidate
union all select * from species_candidates
union all select * from country_candidates
union all select * from rarity_candidates
union all select * from score_candidates
union all select * from collection_candidate;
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
    'score_10000',
    'first_collection_completed'
  ]::text[];
begin
  if p_user_id is null then
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  insert into public.user_achievements (
    user_id,
    achievement_id,
    earned_on,
    earned_at,
    encounter_id,
    taxon_id,
    metadata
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
    on a.code = c.achievement_code
   and a.is_active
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
        on a.code = c.achievement_code
       and a.is_active
      where a.id = ua.achievement_id
    );
end;
$$;

revoke all on function public.calculate_user_achievement_candidates(uuid)
  from public, anon, authenticated;
revoke all on function public.refresh_user_achievements(uuid)
  from public, anon, authenticated;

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

commit;
