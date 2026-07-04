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

export function MapScreen({ navigation }: Props) {
  const [encounters, setEncounters] = useState<EncounterWithTaxon[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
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
      setIsLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("encounters")
      .select(
        "encounter_id, user_id, taxon_id, location_name, country, date_seen, created_at, taxa(taxon_id, common_name_es, subcategory_es, difficulty_label_es)"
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

    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchEncounters();
    }, [fetchEncounters])
  );

  const summary = useMemo(() => {
    const species = new Set(
      encounters.map((encounter) => String(encounter.taxon_id))
    );
    const countries = new Set(
      encounters
        .map((encounter) => encounter.country?.trim())
        .filter((country): country is string => Boolean(country))
    );

    return {
      countriesCount: countries.size,
      encountersCount: encounters.length,
      speciesCount: species.size
    };
  }, [encounters]);

  function goToRegister() {
    navigation.navigate("Register");
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView contentContainerStyle={sharedStyles.content}>
        <Text style={sharedStyles.title}>Tu mapa Seen</Text>

        {isLoading ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : encounters.length === 0 ? (
          <View style={[sharedStyles.card, styles.emptyCard]}>
            <Text style={styles.title}>Tu mapa Seen está vacío</Text>
            <Text style={sharedStyles.hint}>
              Registra tu primer avistamiento para empezar tu colección.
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
              <SummaryRow
                label={pluralize(summary.encountersCount, "avistamiento", "avistamientos")}
                value={summary.encountersCount}
              />
              <View style={styles.summaryDivider} />
              <SummaryRow
                label={pluralize(summary.speciesCount, "especie", "especies")}
                value={summary.speciesCount}
              />
              <View style={styles.summaryDivider} />
              <SummaryRow
                label={pluralize(summary.countriesCount, "país", "países")}
                value={summary.countriesCount}
              />
            </View>

            {errorMessage ? (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {errorMessage}
              </Text>
            ) : null}

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Avistamientos recientes</Text>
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
  onPress
}: {
  encounter: EncounterWithTaxon;
  onPress: () => void;
}) {
  const taxon = Array.isArray(encounter.taxa)
    ? encounter.taxa[0]
    : encounter.taxa;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        sharedStyles.card,
        pressed ? styles.pressed : undefined
      ]}
    >
      <Text style={styles.name}>
        {taxon?.common_name_es ?? "Especie sin nombre"}
      </Text>
      <Text style={sharedStyles.hint}>
        {[taxon?.subcategory_es, taxon?.difficulty_label_es]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      <Text style={styles.detail}>
        {[encounter.location_name, encounter.country].filter(Boolean).join(" · ")}
      </Text>
      <Text style={sharedStyles.hint}>{encounter.date_seen ?? "Sin fecha"}</Text>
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
  detail: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8
  },
  emptyCard: {
    gap: 14
  },
  list: {
    gap: 10
  },
  name: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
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
    gap: 12
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "700",
    lineHeight: 25
  },
  summaryCard: {
    gap: 0,
    paddingVertical: 6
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
  title: {
    color: colors.text,
    fontSize: 23,
    fontWeight: "700",
    lineHeight: 29
  }
});
