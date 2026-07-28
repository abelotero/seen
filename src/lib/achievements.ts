import { supabase } from "./supabase";
import {
  AchievementCardVariant,
  AchievementCategory,
  AchievementImageStrategy
} from "../types/database";

export type RecentUserAchievement = {
  userAchievementId: string;
  achievementId: string;
  code: string;
  category: AchievementCategory;
  title: string;
  description: string;
  shareText: string;
  priority: number;
  cardVariant: AchievementCardVariant;
  imageStrategy: AchievementImageStrategy;
  earnedOn: string;
  earnedAt: string;
  encounterId: string | number | null;
  taxonId: string | number | null;
  metadata: Record<string, unknown>;
  collectionName: string | null;
  imageUrl: string | null;
  commonName: string | null;
  scientificName: string | null;
};

type AchievementRelation = {
  code: string;
  category: AchievementCategory;
  title: string;
  description: string;
  share_text: string;
  priority: number;
  card_variant: AchievementCardVariant;
  image_strategy: AchievementImageStrategy;
};

type TaxonRelation = {
  common_name: string | null;
  common_name_es: string | null;
  image_url: string | null;
  scientific_name: string | null;
};

type UserAchievementQueryRow = {
  id: string;
  achievement_id: string;
  earned_on: string;
  earned_at: string;
  encounter_id: string | number | null;
  taxon_id: string | number | null;
  metadata: Record<string, unknown> | null;
  achievements: AchievementRelation | AchievementRelation[] | null;
  taxa: TaxonRelation | TaxonRelation[] | null;
};

export async function fetchUserAchievements(userId?: string) {
  const userResponse = await resolveUserId(userId);

  if (userResponse.error || !userResponse.userId) {
    return { data: null, error: userResponse.error };
  }

  const { data, error } = await supabase
    .from("user_achievements")
    .select(
      `id, achievement_id, earned_on, earned_at, encounter_id, taxon_id, metadata,
       achievements!inner(code, category, title, description, share_text, priority, card_variant, image_strategy),
       taxa(common_name, common_name_es, scientific_name, image_url)`
    )
    .eq("user_id", userResponse.userId);

  if (error) {
    return { data: null, error };
  }

  const achievements = ((data ?? []) as UserAchievementQueryRow[])
    .map(toRecentUserAchievement)
    .filter((item): item is RecentUserAchievement => item !== null)
    .sort(compareRecentAchievements);

  return { data: achievements, error: null };
}

export async function fetchUserAchievementIds(userId?: string) {
  const userResponse = await resolveUserId(userId);

  if (userResponse.error || !userResponse.userId) {
    return { data: null, error: userResponse.error };
  }

  const { data, error } = await supabase
    .from("user_achievements")
    .select("achievement_id")
    .eq("user_id", userResponse.userId);

  if (error) {
    return { data: null, error };
  }

  return {
    data: (data ?? []).map((row) => String(row.achievement_id)),
    error: null
  };
}

export async function fetchUserAchievementsByIds(
  userId: string,
  achievementIds: string[]
) {
  const uniqueIds = Array.from(new Set(achievementIds));

  if (uniqueIds.length === 0) {
    return { data: [] as RecentUserAchievement[], error: null };
  }

  const { data, error } = await supabase
    .from("user_achievements")
    .select(
      `id, achievement_id, earned_on, earned_at, encounter_id, taxon_id, metadata,
       achievements!inner(code, category, title, description, share_text, priority, card_variant, image_strategy),
       taxa(common_name, common_name_es, scientific_name, image_url)`
    )
    .eq("user_id", userId)
    .in("achievement_id", uniqueIds);

  if (error) {
    return { data: null, error };
  }

  const achievements = ((data ?? []) as UserAchievementQueryRow[])
    .map(toRecentUserAchievement)
    .filter((item): item is RecentUserAchievement => item !== null)
    .sort(compareRecentAchievements);

  return { data: achievements, error: null };
}

export function diffAchievementIds(before: string[], after: string[]) {
  const previousIds = new Set(before);

  return Array.from(new Set(after)).filter(
    (achievementId) => !previousIds.has(achievementId)
  );
}

export async function fetchMostRecentAchievement(userId?: string) {
  const response = await fetchUserAchievements(userId);

  return {
    data: response.data?.[0] ?? null,
    error: response.error
  };
}

function toRecentUserAchievement(
  row: UserAchievementQueryRow
): RecentUserAchievement | null {
  const achievement = getRelation(row.achievements);
  const taxon = getRelation(row.taxa);

  if (!achievement) {
    return null;
  }

  return {
    userAchievementId: row.id,
    achievementId: row.achievement_id,
    code: achievement.code,
    category: achievement.category,
    title: achievement.title,
    description: achievement.description,
    shareText: achievement.share_text,
    priority: achievement.priority,
    cardVariant: achievement.card_variant,
    imageStrategy: achievement.image_strategy,
    earnedOn: row.earned_on,
    earnedAt: row.earned_at,
    encounterId: row.encounter_id,
    taxonId: row.taxon_id,
    metadata: row.metadata ?? {},
    collectionName: getMetadataString(row.metadata, "collection_name"),
    imageUrl: taxon?.image_url ?? null,
    commonName: taxon?.common_name_es ?? taxon?.common_name ?? null,
    scientificName: taxon?.scientific_name ?? null
  };
}

async function resolveUserId(userId?: string) {
  if (userId) {
    return { userId, error: null };
  }

  const {
    data: { user },
    error
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      userId: null,
      error: error ?? new Error("No se encontró la sesión.")
    };
  }

  return { userId: user.id, error: null };
}

function compareRecentAchievements(
  left: RecentUserAchievement,
  right: RecentUserAchievement
) {
  const earnedOnDifference = compareDateDescending(
    left.earnedOn,
    right.earnedOn
  );

  if (earnedOnDifference !== 0) {
    return earnedOnDifference;
  }

  const earnedAtDifference = compareDateDescending(
    left.earnedAt,
    right.earnedAt
  );

  if (earnedAtDifference !== 0) {
    return earnedAtDifference;
  }

  if (left.priority !== right.priority) {
    return right.priority - left.priority;
  }

  return left.code.localeCompare(right.code, "en");
}

function compareDateDescending(left: string, right: string) {
  return parseDate(right) - parseDate(left);
}

function parseDate(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getRelation<T>(relation: T | T[] | null) {
  return Array.isArray(relation) ? relation[0] ?? null : relation;
}

function getMetadataString(
  metadata: Record<string, unknown> | null,
  key: string
) {
  const value = metadata?.[key];

  return typeof value === "string" && value.trim() ? value.trim() : null;
}
