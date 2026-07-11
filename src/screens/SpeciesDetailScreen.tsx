import {
  BottomTabScreenProps,
  useBottomTabBarHeight
} from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useLayoutEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import type { DimensionValue } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { parseDateSeen } from "../lib/date";
import { supabase } from "../lib/supabase";
import { getTaxonDisplayName } from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { CollectionTaxon, Taxon, WildlifeCollection } from "../types/database";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "SpeciesDetail">;

type SpeciesEncounter = {
  encounter_id: string | number;
  location_name: string | null;
  country: string | null;
  date_seen: string | null;
  created_at?: string | null;
};

type TaxonDetail = Taxon & {
  iucn_status?: string | null;
  regions?: string[] | string | null;
};

type CollectionMembership = Pick<
  CollectionTaxon,
  "collection_id" | "slot_key" | "taxon_id"
>;

type SpeciesCollection = {
  collection: WildlifeCollection;
  completedSlots: number;
  progressRatio: number;
  totalSlots: number;
};

export function SpeciesDetailScreen({ navigation, route }: Props) {
  const tabBarHeight = useBottomTabBarHeight();
  const [taxon, setTaxon] = useState<TaxonDetail | null>(null);
  const [encounters, setEncounters] = useState<SpeciesEncounter[]>([]);
  const [collections, setCollections] = useState<SpeciesCollection[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const fetchDetail = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const taxonResponse = await supabase
      .from("taxa")
      .select("*")
      .eq("taxon_id", route.params.taxonId)
      .maybeSingle();

    if (taxonResponse.error || !taxonResponse.data) {
      setErrorMessage(
        taxonResponse.error?.message ?? "No se encontró la especie."
      );
      setTaxon(null);
      setEncounters([]);
      setCollections([]);
      setIsLoading(false);
      return;
    }

    const loadedTaxon = taxonResponse.data as TaxonDetail;
    setTaxon(loadedTaxon);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setEncounters([]);
      setCollections([]);
      setIsLoading(false);
      return;
    }

    const [encountersResponse, membershipsResponse, seenTaxaResponse] =
      await Promise.all([
        supabase
          .from("encounters")
          .select("encounter_id, location_name, country, date_seen, created_at")
          .eq("user_id", user.id)
          .eq("taxon_id", route.params.taxonId)
          .order("date_seen", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("collection_taxa")
          .select("collection_id, taxon_id, slot_key")
          .eq("taxon_id", route.params.taxonId),
        supabase.from("encounters").select("taxon_id").eq("user_id", user.id)
      ]);

    const secondaryError =
      encountersResponse.error ??
      membershipsResponse.error ??
      seenTaxaResponse.error;

    setEncounters(
      encountersResponse.error
        ? []
        : ((encountersResponse.data ?? []) as SpeciesEncounter[])
    );

    if (membershipsResponse.error || seenTaxaResponse.error) {
      setCollections([]);
    } else {
      const targetMemberships = (membershipsResponse.data ?? []) as CollectionMembership[];
      const collectionIds = Array.from(
        new Set(targetMemberships.map((item) => String(item.collection_id)))
      );

      if (collectionIds.length === 0) {
        setCollections([]);
      } else {
        const [collectionsResponse, allMembershipsResponse] = await Promise.all([
          supabase
            .from("collections")
            .select(
              "collection_id, name_es, description_es, total_slots, sort_order, type"
            )
            .in("collection_id", collectionIds),
          supabase
            .from("collection_taxa")
            .select("collection_id, taxon_id, slot_key")
            .in("collection_id", collectionIds)
        ]);

        const collectionError =
          collectionsResponse.error ?? allMembershipsResponse.error;

        if (collectionError) {
          setCollections([]);
          setErrorMessage(collectionError.message);
        } else {
          setCollections(
            buildSpeciesCollections({
              collections: (collectionsResponse.data ?? []) as WildlifeCollection[],
              memberships: (allMembershipsResponse.data ?? []) as CollectionMembership[],
              seenTaxonIds: new Set(
                (seenTaxaResponse.data ?? []).map((item) => String(item.taxon_id))
              )
            })
          );
        }
      }
    }

    if (secondaryError) {
      setErrorMessage(secondaryError.message);
    }

    setIsLoading(false);
  }, [route.params.taxonId]);

  useFocusEffect(
    useCallback(() => {
      void fetchDetail();
    }, [fetchDetail])
  );

  function handleRegister() {
    navigation.navigate("Register", { taxonId: String(route.params.taxonId) });
  }

  function handleBack() {
    navigation.navigate(route.params.returnTo ?? "Species");
  }

  const isSeen = encounters.length > 0;
  const countryCount = new Set(
    encounters.map((encounter) => encounter.country?.trim()).filter(Boolean)
  ).size;
  const regionsLabel = formatRegions(taxon?.regions ?? null);

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={sharedStyles.container}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: tabBarHeight + 20 }
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.backButtonText}>←</Text>
          <Text style={styles.backLinkText}>Especies</Text>
        </Pressable>

        {isLoading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : taxon ? (
          <>
            <SpeciesProfileCard key={String(taxon.taxon_id)} taxon={taxon} />

            <View style={styles.statusCard}>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusDot,
                    !isSeen ? styles.statusDotPending : undefined
                  ]}
                />
                <Text style={styles.statusText}>{isSeen ? "Vista" : "No vista"}</Text>
              </View>

              <View style={styles.metricsRow}>
                <Metric
                  label={encounters.length === 1 ? "avistamiento" : "avistamientos"}
                  value={encounters.length}
                />
                <Metric
                  label={countryCount === 1 ? "país" : "países"}
                  value={countryCount}
                />
              </View>

              {regionsLabel ? (
                <View style={styles.facts}>
                  <Fact label="Regiones" value={regionsLabel} />
                </View>
              ) : null}
            </View>

            {collections.length > 0 ? (
              <Section title="Colecciones">
                <View style={styles.collectionCard}>
                  {collections.map((item, index) => (
                    <CollectionProgressRow
                      isLast={index === collections.length - 1}
                      item={item}
                      key={String(item.collection.collection_id)}
                    />
                  ))}
                </View>
              </Section>
            ) : null}

            <Section title="Tus avistamientos">
              {encounters.length > 0 ? (
                <View style={styles.encounterList}>
                  {encounters.map((encounter) => (
                    <Pressable
                      accessibilityRole="button"
                      key={String(encounter.encounter_id)}
                      onPress={() =>
                        navigation.navigate("EncounterDetail", {
                          encounterId: String(encounter.encounter_id)
                        })
                      }
                      style={({ pressed }) => [
                        styles.encounterCard,
                        pressed ? styles.pressed : undefined
                      ]}
                    >
                      <Text style={styles.encounterPlace}>
                        {formatEncounterPlace(encounter)}
                      </Text>
                      <Text style={styles.encounterDate}>
                        {formatEncounterDate(encounter.date_seen)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyText}>
                    Todavía no has registrado esta especie.
                  </Text>
                </View>
              )}
            </Section>

            <Pressable
              accessibilityRole="button"
              onPress={handleRegister}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed ? styles.pressed : undefined
              ]}
            >
              <Text style={styles.primaryButtonText}>
                Registrar nuevo avistamiento
              </Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {errorMessage ?? "No se encontró la especie."}
            </Text>
          </View>
        )}

        {errorMessage && taxon ? (
          <Text accessibilityRole="alert" style={sharedStyles.error}>
            {errorMessage}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function SpeciesProfileCard({ taxon }: { taxon: TaxonDetail }) {
  const [hasLoadError, setHasLoadError] = useState(false);
  const imageUrl = taxon.image_url?.trim();
  const typeLabel = getTaxonTypeLabel(taxon);

  return (
    <View style={styles.profileCard}>
      <View style={styles.profileImageFrame}>
        {imageUrl && !hasLoadError ? (
          <Image
            accessibilityLabel={getTaxonDisplayName(taxon, taxon.taxon_id)}
            onError={() => setHasLoadError(true)}
            resizeMode="cover"
            source={{ uri: imageUrl }}
            style={styles.profileImage}
          />
        ) : (
          <Text style={styles.profileImageFallback}>
            {getTaxonDisplayName(taxon, taxon.taxon_id)
              .slice(0, 1)
              .toUpperCase()}
          </Text>
        )}
      </View>

      <View style={styles.profileInfo}>
        <Text numberOfLines={2} style={styles.profileName}>
          {getTaxonDisplayName(taxon, taxon.taxon_id)}
        </Text>
        {taxon.scientific_name ? (
          <Text numberOfLines={1} style={styles.profileScientificName}>
            {taxon.scientific_name}
          </Text>
        ) : null}
        <View style={styles.profileTaxonomyRow}>
          {typeLabel ? (
            <Text numberOfLines={2} style={styles.profileTaxonomyText}>
              {typeLabel}
            </Text>
          ) : null}
          <DifficultyBadge label={taxon.difficulty_label_es} />
        </View>
        {typeof taxon.seen_score === "number" ? (
          <Text style={styles.profileScore}>
            +{taxon.seen_score} Seen Score
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.factRow}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

function Section({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function CollectionProgressRow({
  isLast,
  item
}: {
  isLast: boolean;
  item: SpeciesCollection;
}) {
  const progressWidth = `${Math.round(item.progressRatio * 100)}%` as DimensionValue;

  return (
    <View style={[styles.collectionRow, !isLast ? styles.collectionDivider : undefined]}>
      <View style={styles.collectionHeader}>
        <Text style={styles.collectionName}>
          {item.collection.name_es ?? "Colección sin nombre"}
        </Text>
        <Text style={styles.collectionCount}>
          {item.completedSlots} de {item.totalSlots}
        </Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: progressWidth }]} />
      </View>
    </View>
  );
}

function buildSpeciesCollections({
  collections,
  memberships,
  seenTaxonIds
}: {
  collections: WildlifeCollection[];
  memberships: CollectionMembership[];
  seenTaxonIds: Set<string>;
}) {
  return collections
    .map((collection) => {
      const collectionMemberships = memberships.filter(
        (item) => String(item.collection_id) === String(collection.collection_id)
      );
      const allSlots = new Set(
        collectionMemberships.map((item) => item.slot_key ?? String(item.taxon_id))
      );
      const completedSlots = new Set(
        collectionMemberships
          .filter((item) => seenTaxonIds.has(String(item.taxon_id)))
          .map((item) => item.slot_key ?? String(item.taxon_id))
      );
      const totalSlots = Math.max(
        Number(collection.total_slots) || allSlots.size,
        completedSlots.size
      );

      return {
        collection,
        completedSlots: completedSlots.size,
        progressRatio: totalSlots > 0 ? completedSlots.size / totalSlots : 0,
        totalSlots
      } satisfies SpeciesCollection;
    })
    .sort(
      (left, right) =>
        right.progressRatio - left.progressRatio ||
        (Number(left.collection.sort_order) || 0) -
          (Number(right.collection.sort_order) || 0)
    );
}

function getTaxonTypeLabel(taxon: TaxonDetail) {
  return Array.from(
    new Set(
      [taxon.seen_category_es ?? taxon.category, taxon.subcategory_es].filter(
        (value): value is string => Boolean(value)
      )
    )
  ).join(" · ");
}

function formatRegions(regions: string[] | string | null) {
  return Array.isArray(regions) ? regions.join(", ") : regions;
}

function formatEncounterPlace(encounter: SpeciesEncounter) {
  return (
    [encounter.location_name, encounter.country].filter(Boolean).join(", ") ||
    "Lugar sin especificar"
  );
}

function formatEncounterDate(value: string | null) {
  if (!value) {
    return "Fecha sin especificar";
  }

  const date = parseDateSeen(value);

  if (!date) {
    return value;
  }

  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

const styles = StyleSheet.create({
  backButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 8,
    marginBottom: -8,
    minHeight: 34
  },
  backButtonText: {
    color: colors.accent,
    fontSize: 23,
    fontWeight: "400",
    lineHeight: 25
  },
  backLinkText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 20
  },
  collectionCard: {
    backgroundColor: colors.card,
    borderColor: "#ECE8E1",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 16,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.05,
    shadowRadius: 6
  },
  collectionCount: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  collectionDivider: {
    borderBottomColor: "#EEEAE4",
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  collectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between"
  },
  collectionName: {
    color: colors.text,
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 20
  },
  collectionRow: {
    gap: 9,
    paddingVertical: 12
  },
  content: {
    gap: 16,
    paddingHorizontal: 16,
    paddingTop: 8
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderColor: "#ECE8E1",
    borderRadius: 8,
    borderWidth: 1,
    padding: 18
  },
  emptyText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20
  },
  encounterCard: {
    backgroundColor: colors.card,
    borderColor: "#ECE8E1",
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
    padding: 16,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.045,
    shadowRadius: 6
  },
  encounterDate: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  encounterList: {
    gap: 8
  },
  encounterPlace: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21
  },
  factLabel: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  factRow: {
    gap: 3
  },
  factValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18
  },
  facts: {
    borderTopColor: "#EEEAE4",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10
  },
  loadingCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 180
  },
  metric: {
    flex: 1,
    gap: 2
  },
  metricLabel: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  metricsRow: {
    flexDirection: "row",
    gap: 28
  },
  metricValue: {
    color: colors.text,
    fontSize: 23,
    fontWeight: "700",
    lineHeight: 28
  },
  pressed: {
    opacity: 0.74
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#1D1D1D",
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 54,
    paddingHorizontal: 18,
    shadowColor: "#000000",
    shadowOffset: { height: 3, width: 0 },
    shadowOpacity: 0.1,
    shadowRadius: 6
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 20,
    textAlign: "center"
  },
  progressFill: {
    backgroundColor: "#466B58",
    borderRadius: 3,
    height: "100%"
  },
  progressTrack: {
    backgroundColor: "#E9E6E0",
    borderRadius: 3,
    height: 5,
    overflow: "hidden"
  },
  profileCard: {
    alignItems: "flex-start",
    backgroundColor: colors.card,
    borderColor: "#E8E3DA",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 11,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.055,
    shadowRadius: 7
  },
  profileImage: {
    height: "100%",
    width: "100%"
  },
  profileImageFallback: {
    color: colors.accent,
    fontSize: 30,
    fontWeight: "700"
  },
  profileImageFrame: {
    alignItems: "center",
    backgroundColor: "#EEEAE2",
    borderColor: "#E2DCD1",
    borderRadius: 8,
    borderWidth: 1,
    height: 104,
    justifyContent: "center",
    overflow: "hidden",
    width: 104
  },
  profileInfo: {
    flex: 1,
    gap: 5,
    minWidth: 0,
    paddingVertical: 2
  },
  profileName: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    lineHeight: 24
  },
  profileScientificName: {
    color: colors.muted,
    fontSize: 12,
    fontStyle: "italic",
    lineHeight: 17
  },
  profileScore: {
    color: "#41634F",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19,
    marginTop: 1
  },
  profileTaxonomyRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  profileTaxonomyText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  section: {
    gap: 8
  },
  sectionTitle: {
    color: "#A09CA2",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 17,
    textTransform: "uppercase"
  },
  statusCard: {
    backgroundColor: colors.card,
    borderColor: "#ECE8E1",
    borderRadius: 8,
    borderWidth: 1,
    gap: 11,
    padding: 14,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.055,
    shadowRadius: 7
  },
  statusDot: {
    backgroundColor: "#47715A",
    borderRadius: 5,
    height: 10,
    width: 10
  },
  statusDotPending: {
    backgroundColor: "#AAA59D"
  },
  statusRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8
  },
  statusText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19
  }
});
