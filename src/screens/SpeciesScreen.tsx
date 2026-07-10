import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import { fetchTaxaSearchData, searchTaxaLocally } from "../lib/searchTaxa";
import { supabase } from "../lib/supabase";
import { getTaxonDisplayName } from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { Alias, Taxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "Species">;
type SpeciesFilter = "all" | "pending" | "seen";
type SpeciesCategory = (typeof speciesCategories)[number];

const speciesCategories = [
  "Mamíferos",
  "Aves",
  "Marinos",
  "Reptiles",
  "Anfibios",
  "Invertebrados"
] as const;

const categoryAccents: Record<SpeciesCategory, string> = {
  Anfibios: "#D1D2BE",
  Aves: "#C8D3E0",
  Invertebrados: "#DCCDD0",
  Mamíferos: "#D9CEC0",
  Marinos: "#BFD6DC",
  Reptiles: "#C9D6C1"
};

const filterLabels: Array<{ label: string; value: SpeciesFilter }> = [
  { label: "Todas", value: "all" },
  { label: "Vistas", value: "seen" },
  { label: "Pendientes", value: "pending" }
];

export function SpeciesScreen({ navigation }: Props) {
  const [taxa, setTaxa] = useState<Taxon[]>([]);
  const [aliases, setAliases] = useState<Alias[]>([]);
  const [seenTaxonIds, setSeenTaxonIds] = useState<Set<string>>(new Set());
  const [activeFilter, setActiveFilter] = useState<SpeciesFilter>("all");
  const [activeCategory, setActiveCategory] = useState<SpeciesCategory | null>(
    null
  );
  const [isCategoryGridExpanded, setIsCategoryGridExpanded] = useState(true);
  const [query, setQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasProgressData, setHasProgressData] = useState(false);

  const fetchTaxa = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    setErrorMessage(null);

    const [taxaResponse, userResponse] = await Promise.all([
      fetchTaxaSearchData(showRefresh),
      supabase.auth.getUser()
    ]);

    if (taxaResponse.error || !taxaResponse.data) {
      setErrorMessage(
        taxaResponse.error?.message ?? "No se pudieron cargar las especies."
      );
    } else {
      setTaxa(taxaResponse.data.taxa);
      setAliases(taxaResponse.data.aliases);
    }

    const user = userResponse.data.user;

    if (user && !userResponse.error) {
      const encountersResponse = await supabase
        .from("encounters")
        .select("taxon_id")
        .eq("user_id", user.id);

      if (encountersResponse.error) {
        setHasProgressData(false);
      } else {
        setSeenTaxonIds(
          new Set(
            (encountersResponse.data ?? []).map((encounter) =>
              String(encounter.taxon_id)
            )
          )
        );
        setHasProgressData(true);
      }
    } else {
      setHasProgressData(false);
    }

    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void fetchTaxa();
    }, [fetchTaxa])
  );

  const searchedTaxa = useMemo(() => {
    if (!query.trim()) {
      return taxa;
    }

    return searchTaxaLocally({ aliases, query, taxa });
  }, [aliases, query, taxa]);

  const filteredTaxa = useMemo(() => {
    return searchedTaxa.filter((taxon) => {
      if (activeCategory && taxon.seen_category_es !== activeCategory) {
        return false;
      }

      if (activeFilter === "all" || !hasProgressData) {
        return true;
      }

      const isSeen = seenTaxonIds.has(String(taxon.taxon_id));
      return activeFilter === "seen" ? isSeen : !isSeen;
    });
  }, [
    activeCategory,
    activeFilter,
    hasProgressData,
    searchedTaxa,
    seenTaxonIds
  ]);

  const categoryStats = useMemo(
    () =>
      speciesCategories.map((category) => {
        const categoryTaxa = taxa.filter(
          (taxon) => taxon.seen_category_es === category
        );
        const seen = categoryTaxa.filter((taxon) =>
          seenTaxonIds.has(String(taxon.taxon_id))
        ).length;

        return { category, seen, total: categoryTaxa.length };
      }),
    [seenTaxonIds, taxa]
  );
  const activeCategoryStats = activeCategory
    ? categoryStats.find(({ category }) => category === activeCategory) ?? null
    : null;

  const sectionTitle =
    activeCategory ??
    (activeFilter === "seen"
      ? "Especies vistas"
      : activeFilter === "pending"
        ? "Especies pendientes"
        : "Todas las especies");
  const resultLabel = `${filteredTaxa.length} ${
    filteredTaxa.length === 1 ? "especie" : "especies"
  }`;
  const categoryGrid = (
    <View style={styles.categoryGrid}>
      {categoryStats.map(({ category, seen, total }) => (
        <CategoryCard
          accent={categoryAccents[category]}
          isActive={activeCategory === category}
          category={category}
          hasProgressData={hasProgressData}
          key={category}
          onPress={() => {
            setActiveCategory(category);
            setIsCategoryGridExpanded(false);
          }}
          seen={seen}
          total={total}
        />
      ))}
    </View>
  );

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={sharedStyles.container}>
      <FlatList
        contentContainerStyle={styles.content}
        data={filteredTaxa}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => String(item.taxon_id)}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            {isLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <>
                <Text style={styles.emptyTitle}>Sin resultados</Text>
                <Text style={styles.emptyText}>
                  {errorMessage ?? "Prueba con otro nombre o filtro."}
                </Text>
              </>
            )}
          </View>
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Especies</Text>

            <View style={styles.searchShell}>
              <TextInput
                autoCapitalize="none"
                clearButtonMode="while-editing"
                onChangeText={setQuery}
                placeholder="Buscar especie"
                placeholderTextColor="#9B9894"
                returnKeyType="search"
                style={styles.searchInput}
                value={query}
              />
            </View>

            <View accessibilityRole="tablist" style={styles.filters}>
              {filterLabels.map((filter) => {
                const isActive =
                  filter.value === "all"
                    ? activeFilter === "all" && activeCategory === null
                    : activeFilter === filter.value;
                const isDisabled = filter.value !== "all" && !hasProgressData;

                return (
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ disabled: isDisabled, selected: isActive }}
                    disabled={isDisabled}
                    key={filter.value}
                    onPress={() => {
                      setActiveFilter(filter.value);

                      if (filter.value === "all") {
                        setActiveCategory(null);
                        setIsCategoryGridExpanded(true);
                      }
                    }}
                    style={({ pressed }) => [
                      styles.filterChip,
                      isActive ? styles.filterChipActive : undefined,
                      isDisabled ? styles.filterChipDisabled : undefined,
                      pressed ? styles.chipPressed : undefined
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

            {activeCategoryStats ? (
              <View style={styles.categorySelectorGroup}>
                <ActiveCategoryFilter
                  category={activeCategoryStats.category}
                  hasProgressData={hasProgressData}
                  onClear={() => {
                    setActiveCategory(null);
                    setIsCategoryGridExpanded(true);
                  }}
                  seen={activeCategoryStats.seen}
                  total={activeCategoryStats.total}
                />
                <CategoryAccordionToggle
                  isExpanded={isCategoryGridExpanded}
                  onPress={() =>
                    setIsCategoryGridExpanded((isExpanded) => !isExpanded)
                  }
                />
                {isCategoryGridExpanded ? categoryGrid : null}
              </View>
            ) : (
              categoryGrid
            )}

            <View style={styles.resultsHeader}>
              <Text style={styles.resultsTitle}>{sectionTitle}</Text>
              <Text style={styles.resultCount}>{resultLabel}</Text>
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
            onRefresh={() => fetchTaxa(true)}
            refreshing={isRefreshing}
            tintColor={colors.accent}
          />
        }
        renderItem={({ item }) => {
          const isSeen = seenTaxonIds.has(String(item.taxon_id));

          return (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate("SpeciesDetail", {
                  taxonId: String(item.taxon_id)
                })
              }
              style={({ pressed }) => [
                styles.speciesCard,
                isSeen ? styles.speciesCardSeen : undefined,
                pressed ? styles.pressed : undefined
              ]}
            >
              <TaxonImage size="medium" taxon={item} taxonId={item.taxon_id} />
              <View style={styles.speciesText}>
                <View style={styles.speciesPrimaryInfo}>
                  <View style={styles.nameRow}>
                    <Text numberOfLines={2} style={styles.name}>
                      {getTaxonDisplayName(item, item.taxon_id)}
                    </Text>
                    {isSeen ? <Text style={styles.seenLabel}>Vista</Text> : null}
                  </View>
                  <View style={styles.difficultyRow}>
                    {item.subcategory_es ? (
                      <Text numberOfLines={1} style={styles.meta}>
                        {item.subcategory_es}
                      </Text>
                    ) : null}
                    <DifficultyBadge label={item.difficulty_label_es} />
                  </View>
                </View>
                <View style={styles.cardFooter}>
                  <Text numberOfLines={1} style={styles.category}>
                    {item.seen_category_es ?? item.category ?? "Fauna"}
                  </Text>
                  {typeof item.seen_score === "number" ? (
                    <Text style={styles.score}>{item.seen_score} Seen Score</Text>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

function CategoryCard({
  accent,
  category,
  hasProgressData,
  isActive,
  onPress,
  seen,
  total
}: {
  accent: string;
  category: SpeciesCategory;
  hasProgressData: boolean;
  isActive: boolean;
  onPress: () => void;
  seen: number;
  total: number;
}) {
  const progress = total > 0 && hasProgressData ? seen / total : 0;
  const percentage = Math.round(progress * 100);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.categoryCard,
        isActive ? styles.categoryCardActive : undefined,
        pressed ? styles.categoryCardPressed : undefined
      ]}
    >
      <View
        style={[
          styles.categoryAccent,
          { backgroundColor: isActive ? colors.accent : accent }
        ]}
      />
      <Text style={styles.categoryName}>{category}</Text>
      <View style={styles.categoryCountRow}>
        <Text style={styles.categoryCount}>{hasProgressData ? seen : total}</Text>
        <Text style={styles.categoryTotal}>
          {hasProgressData ? ` / ${total}` : " especies"}
        </Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${percentage}%` }]} />
      </View>
      <Text style={styles.progressLabel}>
        {hasProgressData ? `${percentage}% completado` : `${total} en Seen`}
      </Text>
    </Pressable>
  );
}

function ActiveCategoryFilter({
  category,
  hasProgressData,
  onClear,
  seen,
  total
}: {
  category: SpeciesCategory;
  hasProgressData: boolean;
  onClear: () => void;
  seen: number;
  total: number;
}) {
  const percentage =
    total > 0 && hasProgressData ? Math.round((seen / total) * 100) : 0;

  return (
    <View style={styles.activeCategoryCard}>
      <View style={styles.activeCategoryAccent} />
      <View style={styles.activeCategoryMain}>
        <View style={styles.activeCategoryText}>
          <Text style={styles.activeCategoryName}>{category}</Text>
          <Text style={styles.activeCategoryMeta}>
            {total} {total === 1 ? "especie" : "especies"}
            {hasProgressData
              ? ` · ${seen} ${seen === 1 ? "vista" : "vistas"}`
              : ""}
          </Text>
        </View>
        {hasProgressData ? (
          <View style={styles.activeCategoryProgressRow}>
            <View style={styles.activeCategoryProgressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${percentage}%` }
                ]}
              />
            </View>
            <Text style={styles.activeCategoryPercentage}>{percentage}%</Text>
          </View>
        ) : null}
      </View>
      <Pressable
        accessibilityLabel="Quitar filtro de categoría"
        accessibilityRole="button"
        onPress={onClear}
        style={({ pressed }) => [
          styles.activeCategoryClear,
          pressed ? styles.chipPressed : undefined
        ]}
      >
        <Text style={styles.activeCategoryClearText}>×</Text>
      </Pressable>
    </View>
  );
}

function CategoryAccordionToggle({
  isExpanded,
  onPress
}: {
  isExpanded: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={
        isExpanded ? "Ocultar categorías" : "Mostrar categorías"
      }
      accessibilityRole="button"
      accessibilityState={{ expanded: isExpanded }}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.categoryAccordionToggle,
        pressed ? styles.chipPressed : undefined
      ]}
    >
      <View style={styles.categoryAccordionLine} />
      <Text style={styles.categoryAccordionChevron}>
        {isExpanded ? "⌃" : "⌄"}
      </Text>
      <View style={styles.categoryAccordionLine} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  activeCategoryAccent: {
    backgroundColor: colors.accent,
    borderBottomLeftRadius: 8,
    borderTopLeftRadius: 8,
    bottom: 0,
    left: 0,
    position: "absolute",
    top: 0,
    width: 4
  },
  activeCategoryCard: {
    alignItems: "stretch",
    backgroundColor: "#FCFCFA",
    borderColor: "#D8DFD3",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    overflow: "hidden",
    shadowColor: "#2A251E",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.05,
    shadowRadius: 6
  },
  activeCategoryClear: {
    alignItems: "center",
    borderLeftColor: "#E1E5DD",
    borderLeftWidth: 1,
    justifyContent: "center",
    width: 54
  },
  activeCategoryClearText: {
    color: colors.muted,
    fontSize: 22,
    fontWeight: "400",
    lineHeight: 24
  },
  activeCategoryMain: {
    flex: 1,
    gap: 9,
    paddingBottom: 12,
    paddingLeft: 18,
    paddingRight: 8,
    paddingTop: 12
  },
  activeCategoryMeta: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16
  },
  activeCategoryName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 20
  },
  activeCategoryPercentage: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 15,
    textAlign: "right",
    width: 26
  },
  activeCategoryProgressRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6
  },
  activeCategoryProgressTrack: {
    backgroundColor: "#EAE7E1",
    borderRadius: 3,
    flex: 1,
    height: 5,
    overflow: "hidden"
  },
  activeCategoryText: {
    flex: 1,
    gap: 1
  },
  cardFooter: {
    alignItems: "flex-end",
    flexDirection: "row",
    gap: 6,
    justifyContent: "space-between"
  },
  category: {
    color: colors.accent,
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 16
  },
  categoryAccordionChevron: {
    color: colors.accent,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 18,
    textAlign: "center",
    width: 28
  },
  categoryAccordionLine: {
    backgroundColor: "#D8DFD3",
    flex: 1,
    height: StyleSheet.hairlineWidth
  },
  categoryAccordionToggle: {
    alignItems: "center",
    flexDirection: "row",
    minHeight: 22,
    width: "100%"
  },
  categoryAccent: {
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    height: 4,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0
  },
  categoryCard: {
    backgroundColor: colors.card,
    borderColor: "#ECE8E1",
    borderRadius: 8,
    borderWidth: 1,
    flexBasis: "47%",
    flexGrow: 1,
    gap: 3,
    minHeight: 126,
    overflow: "hidden",
    paddingBottom: 12,
    paddingHorizontal: 14,
    paddingTop: 15,
    shadowColor: "#1D1A16",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.07,
    shadowRadius: 5
  },
  categoryCardActive: {
    backgroundColor: "#FBFCF9",
    borderColor: colors.accent,
    shadowOpacity: 0.12,
    shadowRadius: 7
  },
  categoryCardPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }]
  },
  categoryCount: {
    color: colors.text,
    fontSize: 25,
    fontWeight: "700",
    lineHeight: 29
  },
  categoryCountRow: {
    alignItems: "baseline",
    flexDirection: "row"
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  categoryName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 20
  },
  categorySelectorGroup: {
    gap: 5
  },
  categoryTotal: {
    color: "#A29E99",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18
  },
  chipPressed: {
    opacity: 0.78
  },
  content: {
    paddingBottom: 24,
    paddingHorizontal: 16,
    paddingTop: 14
  },
  emptyCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    justifyContent: "center",
    minHeight: 130,
    padding: 24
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
  difficultyRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  filterChip: {
    alignItems: "center",
    backgroundColor: "#EFEBE5",
    borderRadius: 22,
    justifyContent: "center",
    minHeight: 40,
    paddingHorizontal: 18
  },
  filterChipActive: {
    backgroundColor: "#1D1D1D"
  },
  filterChipDisabled: {
    opacity: 0.5
  },
  filterLabel: {
    color: "#8A867F",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 18
  },
  filterLabelActive: {
    color: "#FFFFFF"
  },
  filters: {
    flexDirection: "row",
    gap: 10
  },
  header: {
    gap: 16,
    paddingBottom: 14
  },
  meta: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  name: {
    color: colors.text,
    flex: 1,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 20
  },
  nameRow: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 6
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.995 }]
  },
  progressFill: {
    backgroundColor: "#3F6B58",
    borderRadius: 3,
    height: "100%"
  },
  progressLabel: {
    color: "#8C8883",
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 15
  },
  progressTrack: {
    backgroundColor: "#EAE7E1",
    borderRadius: 3,
    height: 5,
    marginTop: 3,
    overflow: "hidden",
    width: "100%"
  },
  resultCount: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  resultsHeader: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6
  },
  resultsTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
  },
  score: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 15,
    textAlign: "right"
  },
  searchInput: {
    color: colors.text,
    flex: 1,
    fontSize: 15,
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12
  },
  searchShell: {
    backgroundColor: "#EFEBE5",
    borderRadius: 26,
    flexDirection: "row",
    minHeight: 48
  },
  seenLabel: {
    backgroundColor: "#E4EADF",
    borderRadius: 8,
    color: colors.accent,
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 15,
    overflow: "hidden",
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  separator: {
    height: 10
  },
  speciesCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: "#E9E4DB",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    minHeight: 120,
    padding: 10,
    shadowColor: "#2A251E",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.04,
    shadowRadius: 6
  },
  speciesCardSeen: {
    borderColor: "#C9D4C2"
  },
  speciesPrimaryInfo: {
    gap: 7
  },
  speciesText: {
    alignSelf: "stretch",
    flex: 1,
    justifyContent: "space-between",
    minWidth: 0,
    paddingVertical: 4
  },
  title: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "700",
    lineHeight: 36
  }
});
