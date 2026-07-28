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

export type AchievementCategory =
  | "origin"
  | "species"
  | "countries"
  | "rarity"
  | "score"
  | "collection";

export type AchievementCardVariant =
  | "origin"
  | "wildlife_milestone"
  | "explorer"
  | "rare_wildlife"
  | "score"
  | "collection";

export type AchievementImageStrategy = "related_taxon" | "fallback" | "none";

export type AchievementRow = {
  id: string;
  code: string;
  category: AchievementCategory;
  title: string;
  description: string;
  threshold: number | null;
  priority: number;
  card_variant: AchievementCardVariant;
  image_strategy: AchievementImageStrategy;
  share_text: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type AchievementInsert = Omit<
  AchievementRow,
  "id" | "created_at" | "updated_at" | "is_active" | "priority"
> & {
  id?: string;
  is_active?: boolean;
  priority?: number;
  created_at?: string;
  updated_at?: string;
};

export type AchievementUpdate = Partial<AchievementInsert>;

type EncounterId = Exclude<EncounterWithTaxon["encounter_id"], undefined>;

export type UserAchievementRow = {
  id: string;
  user_id: string;
  achievement_id: string;
  earned_on: string;
  earned_at: string;
  unlocked_at: string;
  encounter_id: EncounterId | null;
  taxon_id: Taxon["taxon_id"] | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type UserAchievementInsert = Omit<
  UserAchievementRow,
  | "id"
  | "unlocked_at"
  | "metadata"
  | "created_at"
  | "updated_at"
> & {
  id?: string;
  unlocked_at?: string;
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
};

export type UserAchievementUpdate = Partial<UserAchievementInsert>;

export type AchievementRelationships = [];

export type UserAchievementRelationships = [
  {
    foreignKeyName: "user_achievements_user_id_fkey";
    columns: ["user_id"];
    referencedRelation: "users";
    referencedColumns: ["id"];
  },
  {
    foreignKeyName: "user_achievements_achievement_id_fkey";
    columns: ["achievement_id"];
    referencedRelation: "achievements";
    referencedColumns: ["id"];
  },
  {
    foreignKeyName: "user_achievements_encounter_id_fkey";
    columns: ["encounter_id"];
    referencedRelation: "encounters";
    referencedColumns: ["encounter_id"];
  },
  {
    foreignKeyName: "user_achievements_taxon_id_fkey";
    columns: ["taxon_id"];
    referencedRelation: "taxa";
    referencedColumns: ["taxon_id"];
  }
];

export type AchievementRpcFunctions = {
  refresh_my_achievements: {
    Args: Record<string, never>;
    Returns: undefined;
  };
};
