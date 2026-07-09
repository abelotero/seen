export type Profile = {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
};

export type Taxon = {
  taxon_id: string | number;
  common_name_es: string | null;
  common_name_en: string | null;
  common_name?: string | null;
  scientific_name: string | null;
  subcategory_es: string | null;
  difficulty_label_es: string | null;
  seen_score: number | null;
  image_url?: string | null;
  category?: string | null;
  conservation_status?: string | null;
  seen_category_es?: string | null;
  iucn_status?: string | null;
  regions?: string[] | string | null;
};

export type Alias = {
  alias_id: string | number;
  alias: string | null;
  language: string | null;
  alias_type: string | null;
  taxon_id: string | number | null;
};

export type WildlifeCollection = {
  collection_id: string | number;
  name_es: string | null;
  description_es: string | null;
  total_slots: number | null;
  sort_order: number | null;
  type: string | null;
};

export type CollectionTaxon = {
  collection_id: string | number;
  taxon_id: string | number;
  slot_key: string | null;
  slot_label_es: string | null;
  sort_order: number | null;
  is_required: boolean | null;
};

export type EncounterWithTaxon = {
  encounter_id?: string | number;
  user_id: string;
  taxon_id: string | number;
  location_name: string | null;
  country: string | null;
  date_seen: string | null;
  latitude?: number | null;
  longitude?: number | null;
  place_id?: string | null;
  created_at?: string | null;
  taxa:
    | Pick<
        Taxon,
        | "taxon_id"
        | "common_name"
        | "common_name_en"
        | "common_name_es"
        | "scientific_name"
        | "subcategory_es"
        | "difficulty_label_es"
        | "seen_score"
        | "image_url"
      >
    | Pick<
        Taxon,
        | "taxon_id"
        | "common_name"
        | "common_name_en"
        | "common_name_es"
        | "scientific_name"
        | "subcategory_es"
        | "difficulty_label_es"
        | "seen_score"
        | "image_url"
      >[]
    | null;
};

export type ProfileStats = {
  species_seen: number;
  countries_seen: number;
  encounters_count: number;
  completed_collections: number;
  seen_score: number;
};
