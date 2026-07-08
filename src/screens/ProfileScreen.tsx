import { useFocusEffect } from "@react-navigation/native";
import { ReactNode, useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import type { DimensionValue } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";
import {
  CollectionTaxon,
  EncounterWithTaxon,
  Profile,
  ProfileStats,
  WildlifeCollection
} from "../types/database";
import { colors, sharedStyles } from "./styles";

const emptyStats: ProfileStats = {
  completed_collections: 0,
  countries_seen: 0,
  encounters_count: 0,
  seen_score: 0,
  species_seen: 0
};

type RecentSpecies = EncounterWithTaxon;

type CollectionProgressPreview = {
  collection: WildlifeCollection;
  completedSlots: number;
  progressRatio: number;
  totalSlots: number;
};

type EncounterTaxon = {
  taxon_id: string | number;
};

export function ProfileScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recentSpecies, setRecentSpecies] = useState<RecentSpecies[]>([]);
  const [collectionProgress, setCollectionProgress] = useState<
    CollectionProgressPreview[]
  >([]);
  const [stats, setStats] = useState<ProfileStats>(emptyStats);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setRecentSpecies([]);
      setCollectionProgress([]);
      setIsLoading(false);
      return;
    }

    const [
      profileResponse,
      statsResponse,
      recentResponse,
      collectionsResponse,
      collectionTaxaResponse,
      encountersResponse
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("user_id, display_name")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("user_profile_stats")
        .select(
          "taxa_seen_count, countries_count, encounters_count, collections_completed_count, seen_score"
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("encounters")
        .select(
          "encounter_id, user_id, taxon_id, location_name, country, date_seen, created_at, taxa(taxon_id, common_name_es, subcategory_es, difficulty_label_es, seen_score)"
        )
        .eq("user_id", user.id)
        .order("date_seen", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("collections")
        .select(
          "collection_id, name_es, description_es, total_slots, sort_order, type"
        )
        .order("sort_order", { ascending: true }),
      supabase
        .from("collection_taxa")
        .select(
          "collection_id, taxon_id, slot_key, slot_label_es, sort_order, is_required"
        )
        .order("sort_order", { ascending: true }),
      supabase.from("encounters").select("taxon_id").eq("user_id", user.id)
    ]);

    if (profileResponse.error) {
      setErrorMessage(profileResponse.error.message);
    } else {
      setProfile((profileResponse.data as Profile | null) ?? {
        display_name: user.email ?? "Seen",
        user_id: user.id
      });
    }

    if (statsResponse.data) {
      setStats({
        completed_collections:
          Number(statsResponse.data.collections_completed_count) ||
          emptyStats.completed_collections,
        countries_seen:
          Number(statsResponse.data.countries_count) || emptyStats.countries_seen,
        encounters_count:
          Number(statsResponse.data.encounters_count) ||
          emptyStats.encounters_count,
        seen_score: Number(statsResponse.data.seen_score) || emptyStats.seen_score,
        species_seen:
          Number(statsResponse.data.taxa_seen_count) || emptyStats.species_seen
      });
    } else {
      setStats(emptyStats);
    }

    if (recentResponse.error) {
      setRecentSpecies([]);
    } else {
      setRecentSpecies(
        dedupeRecentSpecies((recentResponse.data ?? []) as RecentSpecies[])
      );
    }

    const collectionError =
      collectionsResponse.error ??
      collectionTaxaResponse.error ??
      encountersResponse.error;

    if (collectionError) {
      setCollectionProgress([]);
    } else {
      setCollectionProgress(
        buildCollectionPreviews({
          collectionTaxa: (collectionTaxaResponse.data ?? []) as CollectionTaxon[],
          collections: (collectionsResponse.data ?? []) as WildlifeCollection[],
          encounters: (encountersResponse.data ?? []) as EncounterTaxon[]
        })
      );
    }

    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchProfile();
    }, [fetchProfile])
  );

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView contentContainerStyle={sharedStyles.content}>
        {isLoading ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <>
            <View style={styles.header}>
              <Text style={styles.name}>
                {profile?.display_name ?? "Perfil Seen"}
              </Text>
              <Text style={styles.subtitle}>
                Tu colección personal de fauna vista en libertad.
              </Text>
              {errorMessage ? (
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {errorMessage}
                </Text>
              ) : null}
            </View>

            <View style={[sharedStyles.card, styles.scoreCard]}>
              <Text style={styles.scoreLabel}>Seen Score</Text>
              <Text style={styles.scoreValue}>{stats.seen_score}</Text>
              <Text style={sharedStyles.hint}>
                Suma de especies únicas registradas en libertad.
              </Text>
            </View>

            <View style={[sharedStyles.card, styles.statsCard]}>
              <StatBlock label="especies vistas" value={stats.species_seen} />
              <StatBlock label="países" value={stats.countries_seen} />
              <StatBlock label="avistamientos" value={stats.encounters_count} />
              <StatBlock
                label="colecciones completadas"
                value={stats.completed_collections}
              />
            </View>

            <ProfileSection title="Últimas especies vistas">
              {recentSpecies.length > 0 ? (
                <View style={styles.list}>
                  {recentSpecies.map((encounter) => (
                    <RecentSpeciesCard
                      encounter={encounter}
                      key={`${encounter.taxon_id}-${encounter.date_seen}-${encounter.encounter_id}`}
                    />
                  ))}
                </View>
              ) : (
                <View style={sharedStyles.card}>
                  <Text style={sharedStyles.hint}>
                    Aún no has registrado especies vistas.
                  </Text>
                </View>
              )}
            </ProfileSection>

            <ProfileSection title="Colecciones en progreso">
              {collectionProgress.length > 0 ? (
                <View style={styles.list}>
                  {collectionProgress.map((item) => (
                    <CollectionProgressCard
                      item={item}
                      key={String(item.collection.collection_id)}
                    />
                  ))}
                </View>
              ) : (
                <View style={sharedStyles.card}>
                  <Text style={sharedStyles.hint}>
                    Registra especies para empezar a avanzar en colecciones.
                  </Text>
                </View>
              )}
            </ProfileSection>

            <View style={styles.signOutBlock}>
              <Pressable
                accessibilityRole="button"
                onPress={handleSignOut}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.secondaryButtonText}>Cerrar sesión</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ProfileSection({
  children,
  title
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function RecentSpeciesCard({ encounter }: { encounter: RecentSpecies }) {
  const taxon = Array.isArray(encounter.taxa)
    ? encounter.taxa[0]
    : encounter.taxa;
  const place = [encounter.location_name, encounter.country]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={sharedStyles.card}>
      <Text style={styles.itemName}>
        {taxon?.common_name_es ?? "Especie sin nombre"}
      </Text>
      <Text style={sharedStyles.hint}>
        {[taxon?.subcategory_es, taxon?.difficulty_label_es]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {place ? <Text style={styles.itemDetail}>{place}</Text> : null}
      <Text style={sharedStyles.hint}>{encounter.date_seen ?? "Sin fecha"}</Text>
    </View>
  );
}

function CollectionProgressCard({
  item
}: {
  item: CollectionProgressPreview;
}) {
  const progressPercent =
    `${Math.round(item.progressRatio * 100)}%` as DimensionValue;

  return (
    <View style={sharedStyles.card}>
      <Text style={styles.itemName}>
        {item.collection.name_es ?? "Colección sin nombre"}
      </Text>
      <Text style={styles.progressLabel}>
        {item.completedSlots} de {item.totalSlots} especies vistas
      </Text>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: progressPercent }]} />
      </View>
    </View>
  );
}

function StatBlock({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statBlock}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function dedupeRecentSpecies(encounters: RecentSpecies[]) {
  const seenTaxonIds = new Set<string>();
  const recentSpecies: RecentSpecies[] = [];

  encounters.forEach((encounter) => {
    const taxonId = String(encounter.taxon_id);

    if (seenTaxonIds.has(taxonId) || recentSpecies.length >= 3) {
      return;
    }

    seenTaxonIds.add(taxonId);
    recentSpecies.push(encounter);
  });

  return recentSpecies;
}

function buildCollectionPreviews({
  collectionTaxa,
  collections,
  encounters
}: {
  collectionTaxa: CollectionTaxon[];
  collections: WildlifeCollection[];
  encounters: EncounterTaxon[];
}) {
  const seenTaxonIds = new Set(encounters.map((encounter) => String(encounter.taxon_id)));
  const membershipsByCollection = new Map<string, CollectionTaxon[]>();

  collectionTaxa.forEach((membership) => {
    const collectionId = String(membership.collection_id);
    const existing = membershipsByCollection.get(collectionId) ?? [];

    existing.push(membership);
    membershipsByCollection.set(collectionId, existing);
  });

  return collections
    .map((collection) => {
      const memberships =
        membershipsByCollection.get(String(collection.collection_id)) ?? [];
      const completedSlotKeys = new Set<string>();
      const allSlotKeys = new Set<string>();

      memberships.forEach((membership) => {
        const slotKey = membership.slot_key ?? String(membership.taxon_id);

        allSlotKeys.add(slotKey);

        if (seenTaxonIds.has(String(membership.taxon_id))) {
          completedSlotKeys.add(slotKey);
        }
      });

      const completedSlots = completedSlotKeys.size;
      const totalSlots = Math.max(
        Number(collection.total_slots) || allSlotKeys.size,
        completedSlots,
        0
      );
      const progressRatio = totalSlots > 0 ? completedSlots / totalSlots : 0;

      return {
        collection,
        completedSlots,
        progressRatio,
        totalSlots
      };
    })
    .filter((item) => item.completedSlots > 0 && item.completedSlots < item.totalSlots)
    .sort((left, right) => {
      if (left.progressRatio !== right.progressRatio) {
        return right.progressRatio - left.progressRatio;
      }

      if (left.completedSlots !== right.completedSlots) {
        return right.completedSlots - left.completedSlots;
      }

      return (
        (Number(left.collection.sort_order) || 0) -
        (Number(right.collection.sort_order) || 0)
      );
    })
    .slice(0, 3);
}

const styles = StyleSheet.create({
  header: {
    gap: 6
  },
  itemDetail: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6
  },
  itemName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 22
  },
  list: {
    gap: 10
  },
  name: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 34
  },
  pressed: {
    opacity: 0.72
  },
  progressFill: {
    backgroundColor: colors.accent,
    borderRadius: 999,
    height: "100%"
  },
  progressLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    marginTop: 6
  },
  progressTrack: {
    backgroundColor: "#EEE9DF",
    borderRadius: 999,
    height: 7,
    marginTop: 8,
    overflow: "hidden"
  },
  scoreCard: {
    gap: 6
  },
  scoreLabel: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  scoreValue: {
    color: colors.text,
    fontSize: 42,
    fontWeight: "700",
    lineHeight: 48
  },
  section: {
    gap: 10
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "700",
    lineHeight: 25
  },
  secondaryButton: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 18
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700"
  },
  signOutBlock: {
    paddingTop: 4
  },
  statBlock: {
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flexBasis: "47%",
    flexGrow: 1,
    gap: 4,
    minHeight: 82,
    padding: 12
  },
  statLabel: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  statsCard: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  statValue: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30
  },
  subtitle: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21
  }
});
