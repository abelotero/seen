import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import type { DimensionValue } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { supabase } from "../lib/supabase";
import type { RootTabParamList } from "../navigation/AppNavigator";
import { CollectionTaxon, Taxon, WildlifeCollection } from "../types/database";
import { colors, sharedStyles } from "./styles";

type EncounterTaxon = {
  taxon_id: string | number;
};

type SlotProgress = {
  key: string;
  label: string;
  sortOrder: number;
  taxa: Taxon[];
  seenTaxa: Taxon[];
};

type CollectionProgress = {
  collection: WildlifeCollection;
  completedSlots: number;
  isCompleted: boolean;
  pendingCount: number;
  progressRatio: number;
  slots: SlotProgress[];
  totalSlots: number;
};

type CollectionFilter = "all" | "completed" | "inProgress";

const collectionFilters: Array<{
  label: string;
  value: CollectionFilter;
}> = [
  { label: "Todas", value: "all" },
  { label: "En progreso", value: "inProgress" },
  { label: "Completadas", value: "completed" }
];

export function CollectionScreen() {
  const [collections, setCollections] = useState<CollectionProgress[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(
    null
  );
  const [activeFilter, setActiveFilter] = useState<CollectionFilter>("all");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchCollections = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    setErrorMessage(null);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setCollections([]);
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }

    const [collectionsResponse, collectionTaxaResponse, taxaResponse, encountersResponse] =
      await Promise.all([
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
        supabase
          .from("taxa")
          .select(
            "taxon_id, common_name_es, common_name_en, scientific_name, subcategory_es, difficulty_label_es, seen_score"
          ),
        supabase.from("encounters").select("taxon_id").eq("user_id", user.id)
      ]);

    const error =
      collectionsResponse.error ??
      collectionTaxaResponse.error ??
      taxaResponse.error ??
      encountersResponse.error;

    if (error) {
      setErrorMessage(error.message);
      setCollections([]);
    } else {
      setCollections(
        buildCollectionProgress({
          collectionTaxa: (collectionTaxaResponse.data ?? []) as CollectionTaxon[],
          collections: (collectionsResponse.data ?? []) as WildlifeCollection[],
          encounters: (encountersResponse.data ?? []) as EncounterTaxon[],
          taxa: (taxaResponse.data ?? []) as Taxon[]
        })
      );
    }

    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchCollections();
    }, [fetchCollections])
  );

  const selectedCollection = useMemo(
    () =>
      collections.find(
        (item) => String(item.collection.collection_id) === selectedCollectionId
      ) ?? null,
    [collections, selectedCollectionId]
  );
  const inProgressCount = useMemo(
    () =>
      collections.filter(
        (item) => item.completedSlots > 0 && !item.isCompleted
      ).length,
    [collections]
  );
  const completedCount = useMemo(
    () => collections.filter((item) => item.isCompleted).length,
    [collections]
  );
  const filteredCollections = useMemo(() => {
    if (activeFilter === "inProgress") {
      return collections.filter(
        (item) => item.completedSlots > 0 && !item.isCompleted
      );
    }

    if (activeFilter === "completed") {
      return collections.filter((item) => item.isCompleted);
    }

    return collections;
  }, [activeFilter, collections]);

  if (selectedCollection) {
    return (
      <CollectionDetail
        item={selectedCollection}
        onBack={() => setSelectedCollectionId(null)}
      />
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={sharedStyles.container}
    >
      <FlatList
        contentContainerStyle={styles.listContent}
        data={filteredCollections}
        keyExtractor={(item) => String(item.collection.collection_id)}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            {isLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <>
                <Text style={styles.emptyTitle}>Sin colecciones</Text>
                <Text style={styles.emptyText}>
                  {errorMessage ?? getEmptyFilterMessage(activeFilter)}
                </Text>
              </>
            )}
          </View>
        }
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <Text style={styles.screenTitle}>Colección</Text>

            <View style={styles.summaryRow}>
              <SummaryCard count={inProgressCount} label="en progreso" />
              <SummaryCard
                accent
                count={completedCount}
                label="completadas"
              />
            </View>

            <View accessibilityRole="tablist" style={styles.filters}>
              {collectionFilters.map((filter) => {
                const isActive = activeFilter === filter.value;

                return (
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    key={filter.value}
                    onPress={() => setActiveFilter(filter.value)}
                    style={({ pressed }) => [
                      styles.filterChip,
                      isActive ? styles.filterChipActive : undefined,
                      pressed ? styles.pressed : undefined
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterLabel,
                        isActive ? styles.filterLabelActive : undefined
                      ]}
                    >
                      {filter.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {errorMessage ? (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {errorMessage}
              </Text>
            ) : null}
          </View>
        }
        refreshControl={
          <RefreshControl
            onRefresh={() => fetchCollections(true)}
            refreshing={isRefreshing}
            tintColor={colors.accent}
          />
        }
        renderItem={({ item }) => (
          <CollectionCard
            item={item}
            onPress={() =>
              setSelectedCollectionId(String(item.collection.collection_id))
            }
          />
        )}
      />
    </SafeAreaView>
  );
}

function CollectionCard({
  item,
  onPress
}: {
  item: CollectionProgress;
  onPress: () => void;
}) {
  const percentage = Math.round(item.progressRatio * 100);
  const progressWidth = `${percentage}%` as DimensionValue;
  const isAlmostComplete =
    item.progressRatio >= 0.8 &&
    item.progressRatio < 1 &&
    item.pendingCount <= 2;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.collectionCard,
        isAlmostComplete ? styles.collectionCardAlmostComplete : undefined,
        item.isCompleted ? styles.collectionCardCompleted : undefined,
        pressed ? styles.pressed : undefined
      ]}
    >
      {isAlmostComplete ? (
        <Text style={styles.almostCompleteLabel}>Casi completada</Text>
      ) : null}
      <View style={styles.collectionHeader}>
        <Text numberOfLines={2} style={styles.name}>
          {item.collection.name_es ?? "Colección sin nombre"}
        </Text>
        <Text style={styles.percentage}>{percentage}%</Text>
      </View>
      <Text style={styles.collectionMeta}>
        {item.completedSlots} de {item.totalSlots} especies vistas
      </Text>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            isAlmostComplete ? styles.progressFillAlmostComplete : undefined,
            { width: progressWidth }
          ]}
        />
      </View>
    </Pressable>
  );
}

function SummaryCard({
  accent = false,
  count,
  label
}: {
  accent?: boolean;
  count: number;
  label: string;
}) {
  return (
    <View style={styles.summaryCard}>
      <Text style={[styles.summaryCount, accent ? styles.summaryCountAccent : undefined]}>
        {count}
      </Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function CollectionDetail({
  item,
  onBack
}: {
  item: CollectionProgress;
  onBack: () => void;
}) {
  const navigation =
    useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const seenSlots = item.slots.filter((slot) => slot.seenTaxa.length > 0);
  const pendingSlots = item.slots.filter((slot) => slot.seenTaxa.length === 0);

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={sharedStyles.container}
    >
      <ScrollView contentContainerStyle={sharedStyles.content}>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.secondaryButtonText}>Volver</Text>
        </Pressable>

        <View style={[sharedStyles.card, styles.card]}>
          <Text style={styles.detailTitle}>
            {item.collection.name_es ?? "Colección sin nombre"}
          </Text>
          {item.collection.description_es ? (
            <Text style={sharedStyles.hint}>{item.collection.description_es}</Text>
          ) : null}
          <ProgressSummary item={item} />
        </View>

        <SlotSection
          emptyText="Aún no hay especies vistas."
          onOpenTaxon={(taxonId) =>
            navigation.navigate("SpeciesDetail", {
              returnTo: "Collection",
              taxonId: String(taxonId)
            })
          }
          slots={seenSlots}
          title="Vistas"
        />
        <SlotSection
          emptyText="No quedan especies pendientes."
          onOpenTaxon={(taxonId) =>
            navigation.navigate("SpeciesDetail", {
              returnTo: "Collection",
              taxonId: String(taxonId)
            })
          }
          showPendingLabel
          slots={pendingSlots}
          title="Pendientes"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function ProgressSummary({ item }: { item: CollectionProgress }) {
  const progressPercent =
    `${Math.round(item.progressRatio * 100)}%` as DimensionValue;

  return (
    <View style={styles.progressBlock}>
      <Text style={styles.progressLabel}>
        {item.completedSlots} de {item.totalSlots} especies vistas
      </Text>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: progressPercent }]} />
      </View>
      {item.isCompleted ? (
        <Text style={styles.completeText}>Colección completada</Text>
      ) : null}
    </View>
  );
}

function SlotSection({
  emptyText,
  onOpenTaxon,
  showPendingLabel = false,
  slots,
  title
}: {
  emptyText: string;
  onOpenTaxon: (taxonId: string | number) => void;
  showPendingLabel?: boolean;
  slots: SlotProgress[];
  title: string;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {slots.length === 0 ? (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.hint}>{emptyText}</Text>
        </View>
      ) : (
        <View style={styles.slotList}>
          {slots.map((slot) => {
            const taxon = showPendingLabel ? slot.taxa[0] : slot.seenTaxa[0];
            const content = (
              <>
                <Text style={styles.slotName}>
                  {taxon?.common_name_es ?? slot.label}
                </Text>
                {!showPendingLabel && taxon ? (
                  <View style={styles.slotMetaRow}>
                    {taxon.subcategory_es ? (
                      <Text style={sharedStyles.hint}>
                        {taxon.subcategory_es}
                      </Text>
                    ) : null}
                    <DifficultyBadge label={taxon.difficulty_label_es} />
                  </View>
                ) : null}
              </>
            );

            if (!taxon) {
              return (
                <View key={slot.key} style={sharedStyles.card}>
                  {content}
                </View>
              );
            }

            return (
              <Pressable
                accessibilityRole="button"
                key={slot.key}
                onPress={() => onOpenTaxon(taxon.taxon_id)}
                style={({ pressed }) => [
                  sharedStyles.card,
                  pressed ? styles.pressed : undefined
                ]}
              >
                {content}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

function buildCollectionProgress({
  collectionTaxa,
  collections,
  encounters,
  taxa
}: {
  collectionTaxa: CollectionTaxon[];
  collections: WildlifeCollection[];
  encounters: EncounterTaxon[];
  taxa: Taxon[];
}) {
  const seenTaxonIds = new Set(encounters.map((encounter) => String(encounter.taxon_id)));
  const taxaById = new Map(taxa.map((taxon) => [String(taxon.taxon_id), taxon]));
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
      const slots = buildSlots(memberships, seenTaxonIds, taxaById);
      const computedTotalSlots = slots.length;
      const totalSlots = Number(collection.total_slots) || computedTotalSlots;
      const completedSlots = slots.filter((slot) => slot.seenTaxa.length > 0).length;
      const safeTotalSlots = Math.max(totalSlots, completedSlots, 0);
      const progressRatio =
        safeTotalSlots > 0 ? completedSlots / safeTotalSlots : 0;

      return {
        collection,
        completedSlots,
        isCompleted: safeTotalSlots > 0 && completedSlots === safeTotalSlots,
        pendingCount: Math.max(safeTotalSlots - completedSlots, 0),
        progressRatio,
        slots,
        totalSlots: safeTotalSlots
      };
    })
    .sort(sortCollections);
}

function buildSlots(
  memberships: CollectionTaxon[],
  seenTaxonIds: Set<string>,
  taxaById: Map<string, Taxon>
) {
  const slotsByKey = new Map<string, SlotProgress>();

  memberships.forEach((membership) => {
    const taxon = taxaById.get(String(membership.taxon_id));
    const slotKey = membership.slot_key ?? String(membership.taxon_id);
    const existing = slotsByKey.get(slotKey);
    const slot =
      existing ??
      ({
        key: slotKey,
        label:
          membership.slot_label_es ??
          taxon?.common_name_es ??
          "Especie pendiente",
        sortOrder: Number(membership.sort_order) || 0,
        taxa: [],
        seenTaxa: []
      } satisfies SlotProgress);

    if (taxon) {
      slot.taxa.push(taxon);

      if (seenTaxonIds.has(String(taxon.taxon_id))) {
        slot.seenTaxa.push(taxon);
      }
    }

    slotsByKey.set(slotKey, slot);
  });

  return Array.from(slotsByKey.values()).sort((left, right) => {
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }

    return left.label.localeCompare(right.label, "es", { sensitivity: "base" });
  });
}

function sortCollections(left: CollectionProgress, right: CollectionProgress) {
  const leftHasProgress = left.completedSlots > 0 && !left.isCompleted;
  const rightHasProgress = right.completedSlots > 0 && !right.isCompleted;

  if (leftHasProgress !== rightHasProgress) {
    return leftHasProgress ? -1 : 1;
  }

  if (leftHasProgress && rightHasProgress) {
    if (left.progressRatio !== right.progressRatio) {
      return right.progressRatio - left.progressRatio;
    }

    if (left.completedSlots !== right.completedSlots) {
      return right.completedSlots - left.completedSlots;
    }
  }

  if (left.isCompleted !== right.isCompleted) {
    return left.isCompleted ? -1 : 1;
  }

  return (
    (Number(left.collection.sort_order) || 0) -
    (Number(right.collection.sort_order) || 0)
  );
}

function getEmptyFilterMessage(filter: CollectionFilter) {
  if (filter === "inProgress") {
    return "Todavía no hay colecciones en progreso.";
  }

  if (filter === "completed") {
    return "Todavía no hay colecciones completadas.";
  }

  return "No hay colecciones para mostrar.";
}

const styles = StyleSheet.create({
  almostCompleteLabel: {
    color: "#416B55",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0,
    lineHeight: 14,
    textTransform: "uppercase"
  },
  card: {
    gap: 12
  },
  collectionCard: {
    backgroundColor: colors.card,
    borderColor: "#E9E4DB",
    borderRadius: 8,
    borderWidth: 1,
    gap: 11,
    padding: 16,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.05,
    shadowRadius: 7
  },
  collectionCardAlmostComplete: {
    backgroundColor: "#F5F9F5",
    borderColor: "#BFCFBC"
  },
  collectionCardCompleted: {
    backgroundColor: "#F8FAF7",
    borderColor: "#CED9C9"
  },
  collectionHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between"
  },
  collectionMeta: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  completeText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  detailTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30
  },
  emptyCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: "#E9E4DB",
    borderRadius: 8,
    borderWidth: 1,
    gap: 5,
    justifyContent: "center",
    minHeight: 130,
    padding: 22
  },
  emptyText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center"
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 22
  },
  filterChip: {
    alignItems: "center",
    backgroundColor: "#EFEBE5",
    borderRadius: 22,
    justifyContent: "center",
    minHeight: 40,
    paddingHorizontal: 17
  },
  filterChipActive: {
    backgroundColor: "#1D1D1D"
  },
  filterLabel: {
    color: "#8A867F",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18
  },
  filterLabelActive: {
    color: "#FFFFFF"
  },
  filters: {
    flexDirection: "row",
    gap: 9
  },
  listContent: {
    gap: 12,
    paddingBottom: 24,
    paddingHorizontal: 16,
    paddingTop: 14
  },
  listHeader: {
    gap: 16,
    paddingBottom: 4
  },
  name: {
    color: colors.text,
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
  },
  percentage: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 22
  },
  pressed: {
    opacity: 0.75
  },
  progressBlock: {
    gap: 8
  },
  progressFill: {
    backgroundColor: colors.accent,
    borderRadius: 999,
    height: "100%"
  },
  progressFillAlmostComplete: {
    backgroundColor: "#3D674F"
  },
  progressLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21
  },
  progressTrack: {
    backgroundColor: "#EEE9DF",
    borderRadius: 999,
    height: 7,
    overflow: "hidden"
  },
  screenTitle: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "700",
    lineHeight: 36
  },
  secondaryButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 42,
    paddingHorizontal: 14
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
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
  slotList: {
    gap: 10
  },
  slotMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  slotName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 22
  },
  summaryCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: "#EBE6DE",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    gap: 3,
    justifyContent: "center",
    minHeight: 94,
    padding: 14,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.05,
    shadowRadius: 6
  },
  summaryCount: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 33
  },
  summaryCountAccent: {
    color: "#41634F"
  },
  summaryLabel: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  summaryRow: {
    flexDirection: "row",
    gap: 12
  }
});
