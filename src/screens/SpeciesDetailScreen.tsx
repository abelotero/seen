import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import { supabase } from "../lib/supabase";
import { getTaxonDisplayName } from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { Taxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "SpeciesDetail">;

type LatestEncounter = {
  location_name: string | null;
  country: string | null;
  date_seen: string | null;
  created_at?: string | null;
};

type TaxonDetail = Taxon & {
  iucn_status?: string | null;
  regions?: string[] | string | null;
};

export function SpeciesDetailScreen({ navigation, route }: Props) {
  const [taxon, setTaxon] = useState<TaxonDetail | null>(null);
  const [latestEncounter, setLatestEncounter] =
    useState<LatestEncounter | null>(null);
  const [encountersCount, setEncountersCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchDetail = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const taxonResponse = await supabase
      .from("taxa")
      .select("*")
      .eq("taxon_id", route.params.taxonId)
      .maybeSingle();

    if (taxonResponse.error) {
      setErrorMessage(taxonResponse.error.message);
      setTaxon(null);
      setLatestEncounter(null);
      setEncountersCount(0);
      setIsLoading(false);
      return;
    }

    if (!taxonResponse.data) {
      setErrorMessage("No se encontró la especie.");
      setTaxon(null);
      setLatestEncounter(null);
      setEncountersCount(0);
      setIsLoading(false);
      return;
    }

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setTaxon(taxonResponse.data as TaxonDetail);
      setLatestEncounter(null);
      setEncountersCount(0);
      setIsLoading(false);
      return;
    }

    const encountersResponse = await supabase
      .from("encounters")
      .select("location_name, country, date_seen, created_at", { count: "exact" })
      .eq("user_id", user.id)
      .eq("taxon_id", route.params.taxonId)
      .order("date_seen", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1);

    if (encountersResponse.error) {
      setErrorMessage(encountersResponse.error.message);
      setLatestEncounter(null);
      setEncountersCount(0);
    } else {
      setLatestEncounter(
        ((encountersResponse.data ?? [])[0] as LatestEncounter | undefined) ??
          null
      );
      setEncountersCount(encountersResponse.count ?? 0);
    }

    setTaxon(taxonResponse.data as TaxonDetail);
    setIsLoading(false);
  }, [route.params.taxonId]);

  useFocusEffect(
    useCallback(() => {
      fetchDetail();
    }, [fetchDetail])
  );

  function handleRegister() {
    navigation.navigate("Register", { taxonId: String(route.params.taxonId) });
  }

  function handleBack() {
    navigation.navigate(route.params.returnTo ?? "Species");
  }

  const isSeen = encountersCount > 0;
  const regionsLabel = formatRegions(taxon?.regions ?? null);
  const latestEncounterLocation = [
    latestEncounter?.location_name,
    latestEncounter?.country
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView
        contentContainerStyle={[sharedStyles.content, styles.detailContent]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={handleBack}
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.backLinkText}>Volver a especies</Text>
        </Pressable>

        {isLoading ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : taxon ? (
          <>
            <View style={styles.header}>
              <TaxonImage size="large" taxon={taxon} taxonId={taxon.taxon_id} />
              <Text style={sharedStyles.title}>
                {getTaxonDisplayName(taxon, taxon.taxon_id)}
              </Text>
              {taxon.scientific_name ? (
                <Text style={styles.scientificName}>{taxon.scientific_name}</Text>
              ) : null}
            </View>

            <View style={[sharedStyles.card, styles.card]}>
              <InfoRow label="Categoría" value={taxon.subcategory_es} />
              {taxon.difficulty_label_es ? (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Dificultad</Text>
                  <DifficultyBadge label={taxon.difficulty_label_es} />
                </View>
              ) : null}
              <InfoRow
                label="Seen Score"
                value={taxon.seen_score === null ? null : `+${taxon.seen_score}`}
              />
              <InfoRow label="Estado" value={isSeen ? "Vista" : "No vista"} />
              <InfoRow label="Conservación" value={taxon.iucn_status ?? null} />
              <InfoRow label="Regiones" value={regionsLabel} />
            </View>

            <View style={[sharedStyles.card, styles.card]}>
              <Text style={styles.sectionTitle}>Tu historial</Text>
              {isSeen ? (
                <>
                  <Text style={styles.historyValue}>
                    {encountersCount}{" "}
                    {encountersCount === 1 ? "avistamiento" : "avistamientos"}
                  </Text>
                  {latestEncounter ? (
                    <Text style={sharedStyles.hint}>
                      Último avistamiento:{" "}
                      {[
                        latestEncounterLocation,
                        latestEncounter.date_seen
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={sharedStyles.hint}>
                  Todavía no has registrado esta especie.
                </Text>
              )}
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={handleRegister}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed ? styles.pressed : undefined
              ]}
            >
              <Text style={styles.primaryButtonText}>Registrar avistamiento</Text>
            </Pressable>
          </>
        ) : (
          <View style={sharedStyles.card}>
            <Text style={sharedStyles.hint}>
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

function InfoRow({
  label,
  value
}: {
  label: string;
  value: number | string | null | undefined;
}) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function formatRegions(regions: string[] | string | null) {
  if (Array.isArray(regions)) {
    return regions.join(", ");
  }

  return regions;
}

const styles = StyleSheet.create({
  backLinkText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  card: {
    gap: 12
  },
  detailContent: {
    paddingBottom: 16
  },
  header: {
    gap: 6
  },
  historyValue: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 23
  },
  infoLabel: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20
  },
  infoRow: {
    gap: 3
  },
  infoValue: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 22
  },
  pressed: {
    opacity: 0.75
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 18
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700"
  },
  scientificName: {
    color: colors.muted,
    fontSize: 16,
    fontStyle: "italic",
    lineHeight: 22
  },
  secondaryButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: 28
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
  }
});
