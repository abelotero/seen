import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";
import { Taxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

export function SpeciesScreen() {
  const [taxa, setTaxa] = useState<Taxon[]>([]);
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

    const { data, error } = await supabase
      .from("taxa")
      .select(
        "taxon_id, common_name_es, common_name_en, subcategory_es, difficulty_label_es, seen_score"
      )
      .order("common_name_es", { ascending: true });

    if (error) {
      setErrorMessage(error.message);
    } else {
      setTaxa((data ?? []) as Taxon[]);
    }

    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    fetchTaxa();
  }, [fetchTaxa]);

  const filteredTaxa = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    if (!normalizedQuery) {
      return taxa;
    }

    return taxa.filter((taxon) => {
      const values = [
        taxon.common_name_es,
        taxon.subcategory_es,
        taxon.difficulty_label_es
      ];

      return values.some((value) =>
        value?.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [query, taxa]);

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
          <View style={sharedStyles.card}>
            <Text style={styles.name}>
              {item.common_name_es ?? "Especie sin nombre"}
            </Text>
            <Text style={sharedStyles.hint}>
              {[item.subcategory_es, item.difficulty_label_es]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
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
  searchInput: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14
  }
});
