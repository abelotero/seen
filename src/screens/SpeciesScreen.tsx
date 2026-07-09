import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useCallback, useEffect, useMemo, useState } from "react";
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

import { TaxonImage } from "../components/TaxonImage";
import { fetchTaxaSearchData, searchTaxaLocally } from "../lib/searchTaxa";
import { getTaxonDisplayName, getTaxonSubtitle } from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { Alias, Taxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "Species">;

export function SpeciesScreen({ navigation }: Props) {
  const [taxa, setTaxa] = useState<Taxon[]>([]);
  const [aliases, setAliases] = useState<Alias[]>([]);
  const [query, setQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchTaxa = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    setErrorMessage(null);

    const { data, error } = await fetchTaxaSearchData(showRefresh);

    if (error || !data) {
      setErrorMessage(error?.message ?? "No se pudieron cargar las especies.");
    } else {
      setTaxa(data.taxa);
      setAliases(data.aliases);
    }

    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    fetchTaxa();
  }, [fetchTaxa]);

  const filteredTaxa = useMemo(() => {
    if (!query.trim()) {
      return taxa;
    }

    return searchTaxaLocally({
      aliases,
      query,
      taxa
    });
  }, [aliases, query, taxa]);

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <FlatList
        contentContainerStyle={sharedStyles.content}
        data={filteredTaxa}
        keyExtractor={(item) => String(item.taxon_id)}
        ListEmptyComponent={
          <View style={sharedStyles.card}>
            {isLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={sharedStyles.hint}>
                {errorMessage ?? "No hay especies para mostrar."}
              </Text>
            )}
          </View>
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <TextInput
              autoCapitalize="none"
              onChangeText={setQuery}
              placeholder="Buscar especies"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              value={query}
            />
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
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              navigation.navigate("SpeciesDetail", {
                taxonId: String(item.taxon_id)
              })
            }
            style={({ pressed }) => [
              sharedStyles.card,
              styles.speciesCard,
              pressed ? styles.pressed : undefined
            ]}
          >
            <TaxonImage taxon={item} taxonId={item.taxon_id} />
            <View style={styles.speciesText}>
              <Text style={styles.name}>
                {getTaxonDisplayName(item, item.taxon_id)}
              </Text>
              {item.scientific_name ? (
                <Text style={styles.scientificName}>{item.scientific_name}</Text>
              ) : null}
              <Text style={sharedStyles.hint}>{getTaxonSubtitle(item)}</Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 12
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
  searchInput: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14
  },
  scientificName: {
    color: colors.muted,
    fontSize: 13,
    fontStyle: "italic",
    lineHeight: 18
  },
  speciesCard: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12
  },
  speciesText: {
    flex: 1,
    gap: 3
  }
});
