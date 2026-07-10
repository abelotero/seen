import { useFocusEffect } from "@react-navigation/native";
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

export function CollectionScreen() {
  const [collections, setCollections] = useState<CollectionProgress[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(
    null
  );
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

  if (selectedCollection) {
    return (
      <CollectionDetail
        item={selectedCollection}
        onBack={() => setSelectedCollectionId(null)}
      />
    );
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <FlatList
        contentContainerStyle={sharedStyles.content}
        data={collections}
        keyExtractor={(item) => String(item.collection.collection_id)}
        ListEmptyComponent={
          <View style={sharedStyles.card}>
            {isLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={sharedStyles.hint}>
                {errorMessage ?? "No hay colecciones para mostrar."}
              </Text>
            )}
          </View>
        }
        ListHeaderComponent={
          errorMessage ? (
            <Text accessibilityRole="alert" style={sharedStyles.error}>
              {errorMessage}
            </Text>
          ) : null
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
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        sharedStyles.card,
        styles.card,
        pressed ? styles.pressed : undefined
      ]}
    >
      <Text style={styles.name}>
        {item.collection.name_es ?? "Colección sin nombre"}
      </Text>
      {item.collection.description_es ? (
        <Text style={sharedStyles.hint}>{item.collection.description_es}</Text>
      ) : null}
      <ProgressSummary item={item} />
    </Pressable>
  );
}

function CollectionDetail({
  item,
  onBack
}: {
  item: CollectionProgress;
  onBack: () => void;
}) {
  const seenSlots = item.slots.filter((slot) => slot.seenTaxa.length > 0);
  const pendingSlots = item.slots.filter((slot) => slot.seenTaxa.length === 0);

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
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

        <SlotSection emptyText="Aún no hay especies vistas." slots={seenSlots} title="Vistas" />
        <SlotSection
          emptyText="No quedan especies pendientes."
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
      ) : (
        <Text style={sharedStyles.hint}>Pendientes: {item.pendingCount}</Text>
      )}
    </View>
  );
}

function SlotSection({
  emptyText,
  showPendingLabel = false,
  slots,
  title
}: {
  emptyText: string;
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
          {slots.map((slot) => (
            <View key={slot.key} style={sharedStyles.card}>
              {showPendingLabel ? (
                <Text style={styles.slotName}>{slot.label}</Text>
              ) : (
                <>
                  <Text style={styles.slotName}>
                    {slot.seenTaxa[0]?.common_name_es ?? slot.label}
                  </Text>
                  <View style={styles.slotMetaRow}>
                    {slot.seenTaxa[0]?.subcategory_es ? (
                      <Text style={sharedStyles.hint}>
                        {slot.seenTaxa[0].subcategory_es}
                      </Text>
                    ) : null}
                    <DifficultyBadge
                      label={slot.seenTaxa[0]?.difficulty_label_es}
                    />
                  </View>
                </>
              )}
            </View>
          ))}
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

const styles = StyleSheet.create({
  card: {
    gap: 12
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
  name: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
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
  }
});
