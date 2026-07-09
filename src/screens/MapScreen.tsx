import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";
import { RootTabParamList } from "../navigation/AppNavigator";
import { EncounterWithTaxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "Map">;

type HomeStats = {
  countriesCount: number;
  encountersCount: number;
  seenScore: number;
  speciesCount: number;
};

const emptyStats: HomeStats = {
  countriesCount: 0,
  encountersCount: 0,
  seenScore: 0,
  speciesCount: 0
};

export function MapScreen({ navigation }: Props) {
  const [encounters, setEncounters] = useState<EncounterWithTaxon[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [homeStats, setHomeStats] = useState<HomeStats>(emptyStats);
  const [isLoading, setIsLoading] = useState(true);

  const fetchEncounters = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setEncounters([]);
      setHomeStats(emptyStats);
      setIsLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("encounters")
      .select(
        "encounter_id, user_id, taxon_id, location_name, country, date_seen, created_at, taxa(taxon_id, common_name_es, subcategory_es, difficulty_label_es, seen_score)"
      )
      .eq("user_id", user.id)
      .order("date_seen", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      setErrorMessage(error.message);
      setEncounters([]);
    } else {
      setEncounters((data ?? []) as EncounterWithTaxon[]);
    }

    const { data: statsData } = await supabase
      .from("user_profile_stats")
      .select("taxa_seen_count, countries_count, encounters_count, seen_score")
      .eq("user_id", user.id)
      .maybeSingle();

    if (statsData) {
      setHomeStats({
        countriesCount: Number(statsData.countries_count) || 0,
        encountersCount: Number(statsData.encounters_count) || 0,
        seenScore: Number(statsData.seen_score) || 0,
        speciesCount: Number(statsData.taxa_seen_count) || 0
      });
    } else {
      setHomeStats(emptyStats);
    }

    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchEncounters();
    }, [fetchEncounters])
  );

  const summary = useMemo(() => {
    if (
      homeStats.countriesCount > 0 ||
      homeStats.encountersCount > 0 ||
      homeStats.seenScore > 0 ||
      homeStats.speciesCount > 0
    ) {
      return homeStats;
    }

    const species = new Set(
      encounters.map((encounter) => String(encounter.taxon_id))
    );
    const countries = new Set(
      encounters
        .map((encounter) => encounter.country?.trim())
        .filter((country): country is string => Boolean(country))
    );

    const seenScore = encounters.reduce((total, encounter) => {
      const taxon = Array.isArray(encounter.taxa)
        ? encounter.taxa[0]
        : encounter.taxa;

      return total + (taxon?.seen_score ?? 0);
    }, 0);

    return {
      countriesCount: countries.size,
      encountersCount: encounters.length,
      seenScore,
      speciesCount: species.size
    };
  }, [encounters, homeStats]);

  function goToRegister() {
    navigation.navigate("Register");
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView contentContainerStyle={sharedStyles.content}>
        <View style={styles.header}>
          <Text style={sharedStyles.title}>Tu mapa Seen</Text>
          <Text style={styles.subtitle}>
            Un registro tranquilo de las especies y lugares que ya forman parte
            de tu colección.
          </Text>
        </View>

        {isLoading ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : encounters.length === 0 ? (
          <View style={[sharedStyles.card, styles.emptyCard]}>
            <Text style={styles.title}>
              Tu mapa empieza con tu primer avistamiento.
            </Text>
            <Text style={sharedStyles.hint}>
              Guarda una especie vista en libertad y empieza a construir tu
              memoria natural.
            </Text>
            {errorMessage ? (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {errorMessage}
              </Text>
            ) : null}
            <PrimaryButton label="Registrar avistamiento" onPress={goToRegister} />
          </View>
        ) : (
          <>
            <View style={[sharedStyles.card, styles.summaryCard]}>
              <Text style={styles.summaryTitle}>Tu colección en libertad</Text>
              <SummaryRow
                label={pluralize(
                  summary.speciesCount,
                  "especie vista",
                  "especies vistas"
                )}
                value={summary.speciesCount}
              />
              <View style={styles.summaryDivider} />
              <SummaryRow
                label={pluralize(
                  summary.encountersCount,
                  "avistamiento",
                  "avistamientos"
                )}
                value={summary.encountersCount}
              />
              <View style={styles.summaryDivider} />
              <SummaryRow
                label={pluralize(summary.countriesCount, "país", "países")}
                value={summary.countriesCount}
              />
              <View style={styles.summaryDivider} />
              <SummaryRow label="Seen Score" value={summary.seenScore} />
            </View>

            {errorMessage ? (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {errorMessage}
              </Text>
            ) : null}

            <View style={styles.sectionHeader}>
              <View style={styles.sectionText}>
                <Text style={styles.sectionTitle}>Últimos avistamientos</Text>
                <Text style={sharedStyles.hint}>
                  Tus registros más recientes, listos para revisar o corregir.
                </Text>
              </View>
              <SecondaryButton
                label="Registrar nuevo avistamiento"
                onPress={goToRegister}
              />
            </View>

            <View style={styles.list}>
              {encounters.map((encounter) => (
                <EncounterCard
                  encounter={encounter}
                  key={`${encounter.encounter_id ?? encounter.taxon_id}-${encounter.date_seen}-${encounter.location_name}`}
                  onPress={() => {
                    if (encounter.encounter_id !== undefined) {
                      navigation.navigate("EncounterDetail", {
                        encounterId: String(encounter.encounter_id)
                      });
                    }
                  }}
                  onEdit={() => {
                    if (encounter.encounter_id !== undefined) {
                      navigation.navigate("EncounterDetail", {
                        encounterId: String(encounter.encounter_id)
                      });
                    }
                  }}
                />
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function EncounterCard({
  encounter,
  onEdit,
  onPress
}: {
  encounter: EncounterWithTaxon;
  onEdit: () => void;
  onPress: () => void;
}) {
  const taxon = Array.isArray(encounter.taxa)
    ? encounter.taxa[0]
    : encounter.taxa;
  const displayLocation = [encounter.location_name, encounter.country]
    .filter(Boolean)
    .join(", ");

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        sharedStyles.card,
        pressed ? styles.pressed : undefined
      ]}
    >
      <View style={styles.encounterHeader}>
        <View style={styles.encounterText}>
          <Text style={styles.name}>
            {taxon?.common_name_es ?? "Especie sin nombre"}
          </Text>
          {displayLocation ? (
            <Text style={styles.place}>{displayLocation}</Text>
          ) : null}
        </View>
        <Pressable
          accessibilityLabel="Editar avistamiento"
          accessibilityRole="button"
          onPress={(event) => {
            event.stopPropagation();
            onEdit();
          }}
          style={({ pressed }) => [
            styles.editButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.editButtonText}>Editar</Text>
        </Pressable>
      </View>
      <View style={styles.encounterMeta}>
        <Text style={styles.dateText}>{encounter.date_seen ?? "Sin fecha"}</Text>
        <Text style={styles.metaText}>
          {[taxon?.difficulty_label_es, `+${taxon?.seen_score ?? 0} Seen Score`]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
    </Pressable>
  );
}

function PrimaryButton({
  label,
  onPress
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        pressed ? styles.pressed : undefined
      ]}
    >
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({
  label,
  onPress
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        pressed ? styles.pressed : undefined
      ]}
    >
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SummaryRow({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function pluralize(count: number, singular: string, plural: string) {
  return count === 1 ? singular : plural;
}

const styles = StyleSheet.create({
  dateText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  editButton: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 10
  },
  editButtonText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18
  },
  emptyCard: {
    gap: 14
  },
  encounterHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12
  },
  encounterMeta: {
    gap: 3,
    marginTop: 12
  },
  encounterText: {
    flex: 1,
    gap: 6
  },
  header: {
    gap: 6
  },
  list: {
    gap: 10
  },
  metaText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20
  },
  name: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
  },
  place: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21
  },
  pressed: {
    opacity: 0.78
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 18
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700"
  },
  secondaryButton: {
    alignItems: "center",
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
  sectionHeader: {
    gap: 12,
    marginTop: 2
  },
  sectionText: {
    gap: 4
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "700",
    lineHeight: 25
  },
  summaryCard: {
    gap: 0,
    paddingVertical: 8
  },
  summaryDivider: {
    backgroundColor: colors.border,
    height: 1,
    marginHorizontal: 2
  },
  summaryLabel: {
    color: colors.muted,
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    textAlign: "right"
  },
  summaryRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 14,
    minHeight: 46,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  summaryValue: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30,
    minWidth: 40
  },
  summaryTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 23,
    paddingBottom: 6,
    paddingHorizontal: 10
  },
  subtitle: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21
  },
  title: {
    color: colors.text,
    fontSize: 23,
    fontWeight: "700",
    lineHeight: 29
  }
});
