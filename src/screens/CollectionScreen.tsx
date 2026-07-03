import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";
import { WildlifeCollection } from "../types/database";
import { colors, sharedStyles } from "./styles";

export function CollectionScreen() {
  const [collections, setCollections] = useState<WildlifeCollection[]>([]);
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

    const { data, error } = await supabase
      .from("collections")
      .select("collection_id, name_es, description_es, total_slots, sort_order, type")
      .order("sort_order", { ascending: true });

    if (error) {
      setErrorMessage(error.message);
    } else {
      setCollections((data ?? []) as WildlifeCollection[]);
    }

    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    fetchCollections();
  }, [fetchCollections]);

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <FlatList
        contentContainerStyle={sharedStyles.content}
        data={collections}
        keyExtractor={(item) => String(item.collection_id)}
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
        refreshControl={
          <RefreshControl
            onRefresh={() => fetchCollections(true)}
            refreshing={isRefreshing}
            tintColor={colors.accent}
          />
        }
        renderItem={({ item }) => (
          <View style={sharedStyles.card}>
            <View style={styles.row}>
              <Text style={styles.name}>
                {item.name_es ?? "Colección sin nombre"}
              </Text>
              <Text style={styles.slots}>{item.total_slots ?? 0}</Text>
            </View>
            {item.description_es ? (
              <Text style={sharedStyles.hint}>{item.description_es}</Text>
            ) : null}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  name: {
    color: colors.text,
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
  },
  row: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12
  },
  slots: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: "700"
  }
});
