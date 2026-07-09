alter table public.taxa add column if not exists image_url text;
alter table public.taxa add column if not exists common_name text;
alter table public.taxa add column if not exists category text;
alter table public.taxa add column if not exists conservation_status text;
alter table public.taxa add column if not exists updated_at timestamptz;

alter table public.taxa enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'taxa'
      and policyname = 'taxa_public_select'
  ) then
    create policy "taxa_public_select"
      on public.taxa
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

insert into public.taxa (
  taxon_id,
  taxon_rank,
  common_name_es,
  common_name_en,
  scientific_name,
  seen_category_es,
  seen_category_en,
  taxonomic_class,
  subcategory_es,
  difficulty_label_es,
  observation_difficulty,
  access_difficulty,
  seen_score,
  regions,
  common_name,
  image_url,
  category,
  conservation_status,
  iucn_status,
  updated_at
) values
  (
    'bald_eagle',
    'species',
    'Águila calva',
    'Bald eagle',
    'Haliaeetus leucocephalus',
    'Aves',
    'Birds',
    'Aves',
    'Ave rapaz',
    'Común',
    2,
    2,
    100,
    'Norteamérica',
    'Águila calva',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Haliaeetus_leucocephalus2.jpg',
    'Aves',
    'LC',
    'LC',
    now()
  ),
  (
    'green_sea_turtle',
    'species',
    'Tortuga verde',
    'Green sea turtle',
    'Chelonia mydas',
    'Marinos',
    'Marine',
    'Reptilia',
    'Tortuga marina',
    'Difícil',
    4,
    4,
    250,
    'Océanos tropicales y subtropicales',
    'Tortuga verde',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Green_turtle_swimming_over_coral_reefs_in_Kona.jpg',
    'Marinos',
    'EN',
    'EN',
    now()
  ),
  (
    'hawksbill_sea_turtle',
    'species',
    'Tortuga carey',
    'Hawksbill sea turtle',
    'Eretmochelys imbricata',
    'Marinos',
    'Marine',
    'Reptilia',
    'Tortuga marina',
    'Raro',
    4,
    4,
    300,
    'Arrecifes tropicales',
    'Tortuga carey',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Hawksbill_Turtle.jpg',
    'Marinos',
    'CR',
    'CR',
    now()
  ),
  (
    'galapagos_giant_tortoise',
    'species',
    'Tortuga gigante de Galápagos',
    'Galápagos giant tortoise',
    'Chelonoidis niger',
    'Reptiles',
    'Reptiles',
    'Reptilia',
    'Tortuga terrestre',
    'Raro',
    3,
    5,
    350,
    'Islas Galápagos',
    'Tortuga gigante de Galápagos',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Galapagos_giant_tortoise_Geochelone_elephantopus.jpg',
    'Reptiles',
    'VU',
    'VU',
    now()
  ),
  (
    'white_faced_capuchin',
    'species',
    'Capuchino cariblanco',
    'White-faced capuchin',
    'Cebus imitator',
    'Mamíferos',
    'Mammals',
    'Mammalia',
    'Primate',
    'Común',
    2,
    3,
    120,
    'Centroamérica y norte de Sudamérica',
    'Capuchino cariblanco',
    'https://upload.wikimedia.org/wikipedia/commons/4/47/Cebus_capucinus_%28La_Selva%2C_Heredia%2C_CR%29.jpg',
    'Mamíferos',
    'LC',
    'LC',
    now()
  )
on conflict (taxon_id) do update
set common_name_es = excluded.common_name_es,
    common_name_en = excluded.common_name_en,
    common_name = excluded.common_name,
    scientific_name = excluded.scientific_name,
    image_url = excluded.image_url,
    category = excluded.category,
    conservation_status = excluded.conservation_status,
    iucn_status = excluded.iucn_status,
    updated_at = now();
