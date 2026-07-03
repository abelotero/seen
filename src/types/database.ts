export type Profile = {
  user_id: string;
  display_name: string | null;
};

export type Taxon = {
  taxon_id: string | number;
  common_name_es: string | null;
  common_name_en: string | null;
  scientific_name: string | null;
  subcategory_es: string | null;
  difficulty_label_es: string | null;
  seen_score: number | null;
};

export type WildlifeCollection = {
  collection_id: string | number;
  name_es: string | null;
  description_es: string | null;
  total_slots: number | null;
  sort_order: number | null;
  type: string | null;
};

export type ProfileStats = {
  species_seen: number;
  countries_seen: number;
  encounters_count: number;
  completed_collections: number;
  seen_score: number;
};
