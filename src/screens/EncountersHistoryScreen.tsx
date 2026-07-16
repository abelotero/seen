import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import { formatDateForSupabase, parseDateSeen } from "../lib/date";
import { supabase } from "../lib/supabase";
import {
  getTaxonDisplayName,
  getTaxonFromRelation,
  taxonBaseSelect
} from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { Taxon } from "../types/database";
import { colors } from "./styles";

const PAGE_SIZE = 30;
const CATEGORIES = [
  "Mamíferos",
  "Aves",
  "Marinos",
  "Reptiles",
  "Anfibios",
  "Invertebrados"
] as const;
const DIFFICULTIES = ["Común", "Fácil", "Difícil", "Raro", "Muy raro"] as const;

type Props = BottomTabScreenProps<RootTabParamList, "EncountersHistory">;
type PeriodFilter = "all" | "last30" | "thisYear";
type SortOrder = "oldest" | "recent";

type HistoryFilters = {
  categories: string[];
  difficulties: string[];
  period: PeriodFilter;
  sortOrder: SortOrder;
};

type HistoryTaxon = Pick<
  Taxon,
  | "taxon_id"
  | "common_name"
  | "common_name_en"
  | "common_name_es"
  | "scientific_name"
  | "seen_category_es"
  | "subcategory_es"
  | "difficulty_label_es"
  | "seen_score"
  | "image_url"
>;

type HistoryEncounter = {
  encounter_id: string | number;
  user_id: string;
  taxon_id: string | number;
  location_name: string | null;
  country: string | null;
  date_seen: string | null;
  created_at: string | null;
  taxa: HistoryTaxon | HistoryTaxon[] | null;
};

type HistorySection = {
  data: HistoryEncounter[];
  key: string;
  title: string;
};

type HistorySummary = {
  encounters: number;
  species: number;
};

const defaultFilters: HistoryFilters = {
  categories: [],
  difficulties: [],
  period: "all",
  sortOrder: "recent"
};

export function EncountersHistoryScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filters, setFilters] = useState<HistoryFilters>(defaultFilters);
  const [draftFilters, setDraftFilters] = useState<HistoryFilters>(defaultFilters);
  const [isFilterModalVisible, setIsFilterModalVisible] = useState(false);
  const [encounters, setEncounters] = useState<HistoryEncounter[]>([]);
  const [summary, setSummary] = useState<HistorySummary>({ encounters: 0, species: 0 });
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [nextPage, setNextPage] = useState(1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [focusVersion, setFocusVersion] = useState(0);
  const requestSequence = useRef(0);
  const hasLoadedOnce = useRef(false);
  const didReceiveInitialFocus = useRef(false);

  useEffect(() => {
    const timeout = setTimeout(
      () => setDebouncedSearch(normalizeSearchText(searchText)),
      300
    );
    return () => clearTimeout(timeout);
  }, [searchText]);

  useFocusEffect(
    useCallback(() => {
      if (didReceiveInitialFocus.current) {
        setFocusVersion((current) => current + 1);
      } else {
        didReceiveInitialFocus.current = true;
      }
    }, [])
  );

  const fetchPage = useCallback(
    async (page: number, includeSummary: boolean) => {
      const {
        data: { user },
        error: userError
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error(userError?.message ?? "No se encontró la sesión.");
      }

      const [taxonomyIds, searchTaxonIds] = await Promise.all([
        resolveFilterTaxonIds(filters),
        debouncedSearch ? resolveSearchTaxonIds(debouncedSearch) : Promise.resolve(null)
      ]);

      const summaryPromise = includeSummary
        ? supabase
            .from("user_profile_stats")
            .select("taxa_seen_count, encounters_count")
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null });

      if (taxonomyIds?.length === 0) {
        const summaryResponse = await summaryPromise;
        return { rows: [] as HistoryEncounter[], summaryResponse };
      }

      const ascending = filters.sortOrder === "oldest";
      let query = supabase
        .from("encounters")
        .select(
          `encounter_id, user_id, taxon_id, location_name, country, date_seen, created_at, taxa(${taxonBaseSelect})`
        )
        .eq("user_id", user.id);

      if (taxonomyIds) {
        query = query.in("taxon_id", taxonomyIds);
      }

      if (debouncedSearch) {
        const pattern = createIlikePattern(debouncedSearch);
        const searchParts = [
          `location_name.ilike.${pattern}`,
          `country.ilike.${pattern}`
        ];

        if (searchTaxonIds && searchTaxonIds.length > 0) {
          searchParts.push(`taxon_id.in.(${searchTaxonIds.map(quotePostgrestValue).join(",")})`);
        }

        query = query.or(searchParts.join(","));
      }

      const periodStart = getPeriodStart(filters.period);
      if (periodStart) {
        query = query.gte("date_seen", periodStart);
      }

      const start = page * PAGE_SIZE;
      const [encounterResponse, summaryResponse] = await Promise.all([
        query
          .order("date_seen", { ascending })
          .order("created_at", { ascending })
          .order("encounter_id", { ascending })
          .range(start, start + PAGE_SIZE - 1),
        summaryPromise
      ]);

      if (encounterResponse.error) {
        throw new Error(encounterResponse.error.message);
      }

      return {
        rows: (encounterResponse.data ?? []) as HistoryEncounter[],
        summaryResponse
      };
    },
    [debouncedSearch, filters]
  );

  const loadFirstPage = useCallback(
    async (refreshing = false) => {
      const requestId = ++requestSequence.current;

      if (refreshing) {
        setIsRefreshing(true);
      } else if (!hasLoadedOnce.current) {
        setIsInitialLoading(true);
      }

      setErrorMessage(null);
      setLoadMoreError(null);

      try {
        const result = await fetchPage(0, true);
        if (requestId !== requestSequence.current) {
          return;
        }

        if (result.summaryResponse.error) {
          throw new Error(result.summaryResponse.error.message);
        }

        setEncounters(deduplicateEncounters(result.rows));
        setHasMore(result.rows.length === PAGE_SIZE);
        setNextPage(1);
        setSummary({
          encounters: Number(result.summaryResponse.data?.encounters_count) || 0,
          species: Number(result.summaryResponse.data?.taxa_seen_count) || 0
        });
        hasLoadedOnce.current = true;
      } catch (error) {
        if (requestId === requestSequence.current) {
          setErrorMessage(getErrorMessage(error));
          if (!hasLoadedOnce.current) {
            setEncounters([]);
          }
        }
      } finally {
        if (requestId === requestSequence.current) {
          setIsInitialLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [fetchPage]
  );

  useEffect(() => {
    void loadFirstPage();
  }, [focusVersion, loadFirstPage]);

  const loadMore = useCallback(async () => {
    if (!hasMore || isInitialLoading || isLoadingMore || isRefreshing) {
      return;
    }

    const requestId = ++requestSequence.current;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const result = await fetchPage(nextPage, false);
      if (requestId !== requestSequence.current) {
        return;
      }

      setEncounters((current) => deduplicateEncounters([...current, ...result.rows]));
      setHasMore(result.rows.length === PAGE_SIZE);
      setNextPage((current) => current + 1);
    } catch (error) {
      if (requestId === requestSequence.current) {
        setLoadMoreError(getErrorMessage(error));
      }
    } finally {
      if (requestId === requestSequence.current) {
        setIsLoadingMore(false);
      }
    }
  }, [fetchPage, hasMore, isInitialLoading, isLoadingMore, isRefreshing, nextPage]);

  const sections = useMemo(() => groupEncountersByMonth(encounters), [encounters]);
  const activeFilterCount =
    filters.categories.length +
    filters.difficulties.length +
    (filters.period === "all" ? 0 : 1);
  const hasQueryOrFilters = debouncedSearch.length > 0 || activeFilterCount > 0;

  function openFilters() {
    setDraftFilters(cloneFilters(filters));
    setIsFilterModalVisible(true);
  }

  function applyFilters() {
    setFilters(cloneFilters(draftFilters));
    setIsFilterModalVisible(false);
  }

  function clearAllFilters() {
    setDraftFilters(cloneFilters(defaultFilters));
    setFilters(cloneFilters(defaultFilters));
    setSearchText("");
    setIsFilterModalVisible(false);
  }

  function removeCategory(category: string) {
    setFilters((current) => ({
      ...current,
      categories: current.categories.filter((item) => item !== category)
    }));
  }

  function removeDifficulty(difficulty: string) {
    setFilters((current) => ({
      ...current,
      difficulties: current.difficulties.filter((item) => item !== difficulty)
    }));
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <SectionList
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(108, insets.bottom + 84) }
        ]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => String(item.encounter_id)}
        ListEmptyComponent={
          isInitialLoading ? (
            <HistorySkeleton />
          ) : errorMessage ? (
            <EmptyState
              actionLabel="Reintentar"
              description="No se pudo cargar tu historial."
              onPress={() => void loadFirstPage()}
              title="Algo ha ido mal"
            />
          ) : hasQueryOrFilters ? (
            <EmptyState
              actionLabel="Limpiar filtros"
              description="Prueba a cambiar la búsqueda o eliminar algún filtro."
              onPress={clearAllFilters}
              title="No encontramos avistamientos"
            />
          ) : (
            <EmptyState
              actionLabel="Registrar avistamiento"
              description="Registra tu primera especie para empezar tu historial."
              onPress={() => navigation.navigate("Register")}
              title="Todavía no tienes avistamientos"
            />
          )
        }
        ListFooterComponent={
          <HistoryFooter
            errorMessage={loadMoreError}
            isLoading={isLoadingMore}
            onRetry={loadMore}
          />
        }
        ListHeaderComponent={
          <HistoryHeader
            activeFilterCount={activeFilterCount}
            filters={filters}
            onBack={() => navigation.navigate("Profile")}
            onClearSearch={() => setSearchText("")}
            onOpenFilters={openFilters}
            onRemoveCategory={removeCategory}
            onRemoveDifficulty={removeDifficulty}
            onRemovePeriod={() =>
              setFilters((current) => ({ ...current, period: "all" }))
            }
            searchText={searchText}
            setSearchText={setSearchText}
            summary={summary}
          />
        }
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.35}
        refreshControl={
          <RefreshControl
            colors={[colors.accent]}
            onRefresh={() => void loadFirstPage(true)}
            refreshing={isRefreshing}
            tintColor={colors.accent}
          />
        }
        renderItem={({ index, item, section }) => (
          <EncounterRow
            encounter={item}
            isFirst={index === 0}
            isLast={index === section.data.length - 1}
            onPress={() =>
              navigation.navigate("EncounterDetail", {
                encounterId: String(item.encounter_id),
                returnTo: "EncountersHistory"
              })
            }
          />
        )}
        renderSectionHeader={({ section }) => (
          <Text style={styles.monthLabel}>{section.title}</Text>
        )}
        sections={sections}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />

      <FiltersModal
        filters={draftFilters}
        isVisible={isFilterModalVisible}
        onApply={applyFilters}
        onChange={setDraftFilters}
        onClear={clearAllFilters}
        onClose={() => setIsFilterModalVisible(false)}
      />
    </SafeAreaView>
  );
}

function HistoryHeader({
  activeFilterCount,
  filters,
  onBack,
  onClearSearch,
  onOpenFilters,
  onRemoveCategory,
  onRemoveDifficulty,
  onRemovePeriod,
  searchText,
  setSearchText,
  summary
}: {
  activeFilterCount: number;
  filters: HistoryFilters;
  onBack: () => void;
  onClearSearch: () => void;
  onOpenFilters: () => void;
  onRemoveCategory: (category: string) => void;
  onRemoveDifficulty: (difficulty: string) => void;
  onRemovePeriod: () => void;
  searchText: string;
  setSearchText: (value: string) => void;
  summary: HistorySummary;
}) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityLabel="Volver a Perfil"
        accessibilityRole="button"
        hitSlop={10}
        onPress={onBack}
        style={({ pressed }) => [styles.backButton, pressed ? styles.pressed : undefined]}
      >
        <Text style={styles.backIcon}>‹</Text>
        <Text style={styles.backText}>Perfil</Text>
      </Pressable>

      <Text style={styles.title}>Avistamientos</Text>
      <Text style={styles.summary}>
        {formatCount(summary.encounters, "avistamiento", "avistamientos")} · {" "}
        {formatCount(summary.species, "especie", "especies")}
      </Text>

      <View style={styles.searchField}>
        <SearchGlyph />
        <TextInput
          accessibilityLabel="Buscar especie, lugar o país"
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setSearchText}
          placeholder="Buscar especie, lugar o país"
          placeholderTextColor="#9B9690"
          returnKeyType="search"
          style={styles.searchInput}
          value={searchText}
        />
        {searchText ? (
          <Pressable
            accessibilityLabel="Limpiar búsqueda"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onClearSearch}
            style={styles.clearSearchButton}
          >
            <Text style={styles.clearSearchText}>×</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.filterRow}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
      >
        <FilterChip
          label={activeFilterCount > 0 ? `Filtros · ${activeFilterCount}` : "Filtros"}
          onPress={onOpenFilters}
          selected={activeFilterCount > 0}
        />
        {filters.categories.map((category) => (
          <FilterChip
            key={category}
            label={`${category} ×`}
            onPress={() => onRemoveCategory(category)}
            selected
          />
        ))}
        {filters.difficulties.map((difficulty) => (
          <FilterChip
            key={difficulty}
            label={`${difficulty} ×`}
            onPress={() => onRemoveDifficulty(difficulty)}
            selected
          />
        ))}
        {filters.period !== "all" ? (
          <FilterChip
            label={`${getPeriodLabel(filters.period)} ×`}
            onPress={onRemovePeriod}
            selected
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function FilterChip({
  label,
  onPress,
  selected = false
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityLabel={label.replace(" ×", "")}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.filterChip,
        selected ? styles.filterChipSelected : undefined,
        pressed ? styles.pressed : undefined
      ]}
    >
      <Text style={[styles.filterChipText, selected ? styles.filterChipTextSelected : undefined]}>
        {label}
      </Text>
    </Pressable>
  );
}

function EncounterRow({
  encounter,
  isFirst,
  isLast,
  onPress
}: {
  encounter: HistoryEncounter;
  isFirst: boolean;
  isLast: boolean;
  onPress: () => void;
}) {
  const taxon = getTaxonFromRelation(encounter.taxa);
  const location = formatEncounterLocation(encounter.location_name, encounter.country);

  return (
    <Pressable
      accessibilityLabel={`Abrir avistamiento de ${getTaxonDisplayName(taxon, encounter.taxon_id)}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.encounterRow,
        isFirst ? styles.encounterRowFirst : undefined,
        isLast ? styles.encounterRowLast : undefined,
        pressed ? styles.encounterRowPressed : undefined
      ]}
    >
      <TaxonImage taxon={taxon} taxonId={encounter.taxon_id} />
      <View style={styles.encounterBody}>
        <Text numberOfLines={2} style={styles.encounterName}>
          {getTaxonDisplayName(taxon, encounter.taxon_id)}
        </Text>
        {taxon?.scientific_name ? (
          <Text numberOfLines={1} style={styles.scientificName}>
            {taxon.scientific_name}
          </Text>
        ) : null}
        <Text numberOfLines={1} style={styles.locationText}>{location}</Text>
        <View style={styles.encounterMeta}>
          <Text style={styles.dateText}>{formatEncounterDate(encounter.date_seen)}</Text>
          <DifficultyBadge label={taxon?.difficulty_label_es} />
        </View>
      </View>
      <Text style={styles.chevron}>›</Text>
      {!isLast ? <View style={styles.rowDivider} /> : null}
    </Pressable>
  );
}

function FiltersModal({
  filters,
  isVisible,
  onApply,
  onChange,
  onClear,
  onClose
}: {
  filters: HistoryFilters;
  isVisible: boolean;
  onApply: () => void;
  onChange: (filters: HistoryFilters) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={isVisible}>
      <Pressable accessibilityLabel="Cerrar filtros" onPress={onClose} style={styles.modalBackdrop}>
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={[styles.modalPanel, { paddingBottom: Math.max(insets.bottom, 18) }]}
        >
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Filtros</Text>
            <Pressable
              accessibilityLabel="Cerrar filtros"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
            >
              <Text style={styles.modalClose}>×</Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.modalContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.modalSections}>
                <FilterOptionGroup
                  label="Categoría"
                  onToggle={(value) =>
                    onChange({
                      ...filters,
                      categories: toggleValue(filters.categories, value)
                    })
                  }
                  options={[...CATEGORIES]}
                  selected={filters.categories}
                />
                <FilterOptionGroup
                  label="Dificultad"
                  onToggle={(value) =>
                    onChange({
                      ...filters,
                      difficulties: toggleValue(filters.difficulties, value)
                    })
                  }
                  options={[...DIFFICULTIES]}
                  selected={filters.difficulties}
                />
                <FilterOptionGroup
                  label="Periodo"
                  onToggle={(value) => onChange({ ...filters, period: value as PeriodFilter })}
                  options={["all", "thisYear", "last30"]}
                  selected={[filters.period]}
                  valueLabel={getPeriodLabel}
                />
                <FilterOptionGroup
                  label="Orden"
                  onToggle={(value) => onChange({ ...filters, sortOrder: value as SortOrder })}
                  options={["recent", "oldest"]}
                  selected={[filters.sortOrder]}
                  valueLabel={(value) => value === "recent" ? "Más recientes primero" : "Más antiguos primero"}
                />
            </View>
          </ScrollView>

          <View style={styles.modalActions}>
            <Pressable accessibilityRole="button" onPress={onClear} style={styles.clearButton}>
              <Text style={styles.clearButtonText}>Limpiar</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onApply} style={styles.applyButton}>
              <Text style={styles.applyButtonText}>Aplicar filtros</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function FilterOptionGroup({
  label,
  onToggle,
  options,
  selected,
  valueLabel = (value) => value
}: {
  label: string;
  onToggle: (value: string) => void;
  options: string[];
  selected: string[];
  valueLabel?: (value: string) => string;
}) {
  return (
    <View style={styles.optionGroup}>
      <Text style={styles.optionGroupLabel}>{label}</Text>
      <View style={styles.optionWrap}>
        {options.map((option) => {
          const isSelected = selected.includes(option);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              key={option}
              onPress={() => onToggle(option)}
              style={({ pressed }) => [
                styles.optionChip,
                isSelected ? styles.optionChipSelected : undefined,
                pressed ? styles.pressed : undefined
              ]}
            >
              <Text style={[styles.optionChipText, isSelected ? styles.optionChipTextSelected : undefined]}>
                {valueLabel(option)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function EmptyState({
  actionLabel,
  description,
  onPress,
  title
}: {
  actionLabel: string;
  description: string;
  onPress: () => void;
  title: string;
}) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.emptyButton, pressed ? styles.pressed : undefined]}
      >
        <Text style={styles.emptyButtonText}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

function HistoryFooter({
  errorMessage,
  isLoading,
  onRetry
}: {
  errorMessage: string | null;
  isLoading: boolean;
  onRetry: () => void;
}) {
  if (isLoading) {
    return <ActivityIndicator color={colors.accent} style={styles.footerLoader} />;
  }

  if (errorMessage) {
    return (
      <Pressable accessibilityLabel="Cargar de nuevo" onPress={onRetry} style={styles.loadMoreError}>
        <Text style={styles.loadMoreErrorText}>No se pudo cargar más. Reintentar</Text>
      </Pressable>
    );
  }

  return <View style={styles.footerSpace} />;
}

function HistorySkeleton() {
  return (
    <View style={styles.skeletonGroup}>
      {[0, 1, 2].map((item) => (
        <View key={item} style={styles.skeletonRow}>
          <View style={styles.skeletonImage} />
          <View style={styles.skeletonText}>
            <View style={[styles.skeletonLine, styles.skeletonLineWide]} />
            <View style={styles.skeletonLine} />
            <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
          </View>
        </View>
      ))}
    </View>
  );
}

function SearchGlyph() {
  return (
    <View style={styles.searchGlyph}>
      <View style={styles.searchGlyphCircle} />
      <View style={styles.searchGlyphHandle} />
    </View>
  );
}

async function resolveFilterTaxonIds(filters: HistoryFilters) {
  if (filters.categories.length === 0 && filters.difficulties.length === 0) {
    return null;
  }

  let query = supabase.from("taxa").select("taxon_id");
  if (filters.categories.length > 0) {
    query = query.in("seen_category_es", filters.categories);
  }
  if (filters.difficulties.length > 0) {
    query = query.in("difficulty_label_es", filters.difficulties);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => String(row.taxon_id));
}

async function resolveSearchTaxonIds(search: string) {
  const pattern = createIlikePattern(search);
  const { data, error } = await supabase
    .from("taxa")
    .select("taxon_id")
    .or(
      [
        `common_name_es.ilike.${pattern}`,
        `common_name.ilike.${pattern}`,
        `common_name_en.ilike.${pattern}`,
        `scientific_name.ilike.${pattern}`
      ].join(",")
    );

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => String(row.taxon_id));
}

function createIlikePattern(value: string) {
  return `*${normalizeSearchText(value).split(/\s+/).join("*")}*`;
}

function normalizeSearchText(value: string) {
  return value
    .trim()
    .replace(/[,%_*()"']/g, " ")
    .replace(/\s+/g, " ");
}

function quotePostgrestValue(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function getPeriodStart(period: PeriodFilter) {
  const today = new Date();
  if (period === "thisYear") {
    return formatDateForSupabase(new Date(today.getFullYear(), 0, 1));
  }
  if (period === "last30") {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    start.setDate(start.getDate() - 29);
    return formatDateForSupabase(start);
  }
  return null;
}

function groupEncountersByMonth(encounters: HistoryEncounter[]): HistorySection[] {
  const grouped = new Map<string, HistorySection>();
  encounters.forEach((encounter) => {
    const date = parseDateSeen(encounter.date_seen ?? "") ?? parseCreatedAt(encounter.created_at);
    const key = date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}` : "unknown";
    const existing = grouped.get(key);
    if (existing) {
      existing.data.push(encounter);
    } else {
      grouped.set(key, {
        data: [encounter],
        key,
        title: date
          ? new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(date).toUpperCase()
          : "FECHA NO INDICADA"
      });
    }
  });
  return Array.from(grouped.values());
}

function parseCreatedAt(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatEncounterDate(value: string | null) {
  const date = parseDateSeen(value ?? "");
  return date
    ? new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" }).format(date)
    : "Fecha no indicada";
}

function formatEncounterLocation(location: string | null, country: string | null) {
  const parts = [location?.trim(), country?.trim()].filter(Boolean) as string[];
  return Array.from(new Set(parts)).join(", ") || "Ubicación no indicada";
}

function getPeriodLabel(value: string) {
  if (value === "thisYear") return "Este año";
  if (value === "last30") return "Últimos 30 días";
  return "Todo el tiempo";
}

function cloneFilters(filters: HistoryFilters): HistoryFilters {
  return { ...filters, categories: [...filters.categories], difficulties: [...filters.difficulties] };
}

function toggleValue(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function deduplicateEncounters(encounters: HistoryEncounter[]) {
  const byId = new Map(encounters.map((encounter) => [String(encounter.encounter_id), encounter]));
  return Array.from(byId.values());
}

function formatCount(value: number, singular: string, plural: string) {
  return `${value} ${value === 1 ? singular : plural}`;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "No se pudo cargar el historial.";
}

const styles = StyleSheet.create({
  applyButton: { alignItems: "center", backgroundColor: "#1C1C1C", borderRadius: 24, flex: 1.5, justifyContent: "center", minHeight: 50 },
  applyButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  backButton: { alignItems: "center", alignSelf: "flex-start", flexDirection: "row", minHeight: 36 },
  backIcon: { color: colors.accent, fontSize: 34, fontWeight: "300", lineHeight: 34, marginTop: -3 },
  backText: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  chevron: { color: "#AAA49C", fontSize: 28, fontWeight: "300", marginLeft: 6 },
  clearButton: { alignItems: "center", backgroundColor: "#F0EDE7", borderRadius: 24, flex: 1, justifyContent: "center", minHeight: 50 },
  clearButtonText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  clearSearchButton: { alignItems: "center", height: 36, justifyContent: "center", width: 36 },
  clearSearchText: { color: colors.muted, fontSize: 24, lineHeight: 26 },
  dateText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  emptyButton: { backgroundColor: "#1C1C1C", borderRadius: 22, marginTop: 8, paddingHorizontal: 20, paddingVertical: 13 },
  emptyButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  emptyDescription: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  emptyState: { alignItems: "center", backgroundColor: "#FFFFFF", borderColor: colors.border, borderRadius: 22, borderWidth: 1, marginTop: 18, padding: 28 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: "700", textAlign: "center" },
  encounterBody: { flex: 1, gap: 2, minWidth: 0 },
  encounterMeta: { alignItems: "center", flexDirection: "row", gap: 8, marginTop: 2 },
  encounterName: { color: colors.text, fontSize: 17, fontWeight: "700", lineHeight: 21 },
  encounterRow: { alignItems: "center", backgroundColor: "#FFFFFF", borderColor: colors.border, borderLeftWidth: 1, borderRightWidth: 1, flexDirection: "row", gap: 12, minHeight: 102, paddingHorizontal: 12, paddingVertical: 14, position: "relative" },
  encounterRowFirst: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1 },
  encounterRowLast: { borderBottomLeftRadius: 22, borderBottomRightRadius: 22, borderBottomWidth: 1 },
  encounterRowPressed: { backgroundColor: "#F4F5F0" },
  filterChip: { alignItems: "center", backgroundColor: "#F0EDE7", borderColor: "transparent", borderRadius: 999, borderWidth: 1, justifyContent: "center", minHeight: 40, paddingHorizontal: 15 },
  filterChipSelected: { backgroundColor: "#EEF2EB", borderColor: "#CAD5C4" },
  filterChipText: { color: "#625E58", fontSize: 14, fontWeight: "600" },
  filterChipTextSelected: { color: colors.accent },
  filterRow: { gap: 8 },
  footerLoader: { marginVertical: 24 },
  footerSpace: { height: 18 },
  header: { gap: 14, paddingBottom: 8 },
  listContent: { paddingHorizontal: 18 },
  loadMoreError: { alignItems: "center", padding: 20 },
  loadMoreErrorText: { color: "#8F3229", fontSize: 13, fontWeight: "600" },
  locationText: { color: "#5F8055", fontSize: 14, fontWeight: "600", lineHeight: 19 },
  modalActions: { flexDirection: "row", gap: 10, paddingHorizontal: 18, paddingTop: 12 },
  modalBackdrop: { backgroundColor: "rgba(24, 22, 19, 0.32)", flex: 1, justifyContent: "flex-end" },
  modalClose: { color: colors.muted, fontSize: 28, fontWeight: "300" },
  modalContent: { paddingBottom: 8 },
  modalHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16 },
  modalPanel: { backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: "86%", paddingTop: 4 },
  modalSections: { gap: 24, paddingHorizontal: 20 },
  modalTitle: { color: colors.text, fontSize: 24, fontWeight: "700" },
  monthLabel: { color: "#77726B", fontSize: 13, fontWeight: "700", letterSpacing: 1.4, marginBottom: 10, marginTop: 28, textTransform: "uppercase" },
  optionChip: { backgroundColor: "#EFECE6", borderColor: "transparent", borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 9 },
  optionChipSelected: { backgroundColor: "#E8EFE5", borderColor: "#BFCDB9" },
  optionChipText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  optionChipTextSelected: { color: colors.accent },
  optionGroup: { gap: 10 },
  optionGroupLabel: { color: colors.text, fontSize: 15, fontWeight: "700" },
  optionWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pressed: { opacity: 0.58 },
  rowDivider: { backgroundColor: "#ECE8E1", bottom: 0, height: StyleSheet.hairlineWidth, left: 88, position: "absolute", right: 12 },
  scientificName: { color: "#817B73", fontSize: 13, fontStyle: "italic", lineHeight: 17 },
  screen: { backgroundColor: colors.background, flex: 1 },
  searchField: { alignItems: "center", backgroundColor: "#F0EDE7", borderColor: "#EAE5DD", borderRadius: 26, borderWidth: 1, flexDirection: "row", minHeight: 52, paddingHorizontal: 16 },
  searchGlyph: { height: 22, marginRight: 10, position: "relative", width: 22 },
  searchGlyphCircle: { borderColor: "#85817B", borderRadius: 7, borderWidth: 1.6, height: 14, left: 1, position: "absolute", top: 1, width: 14 },
  searchGlyphHandle: { backgroundColor: "#85817B", height: 1.6, left: 13, position: "absolute", top: 14, transform: [{ rotate: "45deg" }], width: 8 },
  searchInput: { color: colors.text, flex: 1, fontSize: 16, minHeight: 50, paddingVertical: 0 },
  skeletonGroup: { backgroundColor: "#FFFFFF", borderColor: colors.border, borderRadius: 22, borderWidth: 1, marginTop: 28, overflow: "hidden" },
  skeletonImage: { backgroundColor: "#ECE8E1", borderRadius: 8, height: 64, width: 64 },
  skeletonLine: { backgroundColor: "#ECE8E1", borderRadius: 5, height: 10, width: "62%" },
  skeletonLineShort: { width: "44%" },
  skeletonLineWide: { height: 13, width: "78%" },
  skeletonRow: { alignItems: "center", flexDirection: "row", gap: 12, minHeight: 98, padding: 14 },
  skeletonText: { flex: 1, gap: 8 },
  summary: { color: colors.muted, fontSize: 14, letterSpacing: 0.2, marginTop: -8 },
  title: { color: colors.text, fontSize: 34, fontWeight: "800", letterSpacing: 0, lineHeight: 40 },
});
