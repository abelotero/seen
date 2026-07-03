import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";
import { Taxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

const today = () => new Date().toISOString().slice(0, 10);

export function RegisterScreen() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Taxon[]>([]);
  const [selectedTaxon, setSelectedTaxon] = useState<Taxon | null>(null);
  const [locationName, setLocationName] = useState("");
  const [country, setCountry] = useState("");
  const [dateSeen, setDateSeen] = useState(today);
  const [isSearching, setIsSearching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const normalizedQuery = useMemo(() => query.trim(), [query]);

  const searchTaxa = useCallback(async (searchTerm: string) => {
    const safeTerm = searchTerm.replace(/[,%()]/g, " ").trim();

    if (safeTerm.length < 2) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    setErrorMessage(null);

    const filter = [
      `common_name_es.ilike.%${safeTerm}%`,
      `common_name_en.ilike.%${safeTerm}%`,
      `scientific_name.ilike.%${safeTerm}%`,
      `subcategory_es.ilike.%${safeTerm}%`
    ].join(",");

    const { data, error } = await supabase
      .from("taxa")
      .select(
        "taxon_id, common_name_es, common_name_en, scientific_name, subcategory_es, difficulty_label_es, seen_score"
      )
      .or(filter)
      .order("common_name_es", { ascending: true })
      .limit(20);

    if (error) {
      setErrorMessage(error.message);
      setResults([]);
    } else {
      setResults((data ?? []) as Taxon[]);
    }

    setIsSearching(false);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      searchTaxa(normalizedQuery);
    }, 250);

    return () => clearTimeout(timeout);
  }, [normalizedQuery, searchTaxa]);

  function handleSelectTaxon(taxon: Taxon) {
    setSelectedTaxon(taxon);
    setSuccessMessage(null);
    setErrorMessage(null);
  }

  function resetForm() {
    setQuery("");
    setResults([]);
    setSelectedTaxon(null);
    setLocationName("");
    setCountry("");
    setDateSeen(today());
  }

  async function handleSave() {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!selectedTaxon) {
      setErrorMessage("Selecciona una especie.");
      return;
    }

    if (!locationName.trim() || !country.trim() || !dateSeen.trim()) {
      setErrorMessage("Completa lugar, país y fecha.");
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateSeen.trim())) {
      setErrorMessage("Usa una fecha con formato YYYY-MM-DD.");
      return;
    }

    setIsSaving(true);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setIsSaving(false);
      return;
    }

    const payload = {
      country: country.trim(),
      date_seen: dateSeen.trim(),
      encounter_type: "wild",
      latitude: null,
      location_name: locationName.trim(),
      longitude: null,
      place_id: null,
      taxon_id: selectedTaxon.taxon_id,
      user_id: user.id
    };

    const { error } = await supabase.from("encounters").insert(payload);

    if (error) {
      setErrorMessage(error.message);
    } else {
      setSuccessMessage("Avistamiento registrado");
      resetForm();
    }

    setIsSaving(false);
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={sharedStyles.content}
      >
        <Text style={sharedStyles.title}>Registrar avistamiento</Text>

        <View style={styles.field}>
          <TextInput
            autoCapitalize="none"
            onChangeText={setQuery}
            placeholder="Buscar especie"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={query}
          />
          {isSearching ? <ActivityIndicator color={colors.accent} /> : null}
        </View>

        {results.length > 0 ? (
          <View style={styles.results}>
            {results.map((taxon) => (
              <Pressable
                accessibilityRole="button"
                key={String(taxon.taxon_id)}
                onPress={() => handleSelectTaxon(taxon)}
                style={({ pressed }) => [
                  sharedStyles.card,
                  selectedTaxon?.taxon_id === taxon.taxon_id
                    ? styles.selectedCard
                    : undefined,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.name}>
                  {taxon.common_name_es ?? "Especie sin nombre"}
                </Text>
                <Text style={sharedStyles.hint}>
                  {[taxon.subcategory_es, taxon.difficulty_label_es]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <Text style={styles.score}>
                  Seen Score: +{taxon.seen_score ?? 0}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {selectedTaxon ? (
          <View style={[sharedStyles.card, styles.selectedSummary]}>
            <Text style={styles.sectionLabel}>Especie seleccionada</Text>
            <Text style={styles.name}>
              {selectedTaxon.common_name_es ?? "Especie sin nombre"}
            </Text>
            <Text style={sharedStyles.hint}>
              {[selectedTaxon.subcategory_es, selectedTaxon.difficulty_label_es]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        ) : null}

        <View style={styles.form}>
          <View style={styles.field}>
            <Text style={sharedStyles.label}>Lugar</Text>
            <TextInput
              onChangeText={setLocationName}
              placeholder="Ej. Perhentian Islands"
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={locationName}
            />
          </View>

          <View style={styles.field}>
            <Text style={sharedStyles.label}>País</Text>
            <TextInput
              onChangeText={setCountry}
              placeholder="Ej. Malasia"
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={country}
            />
          </View>

          <View style={styles.field}>
            <Text style={sharedStyles.label}>Fecha</Text>
            <TextInput
              autoCapitalize="none"
              onChangeText={setDateSeen}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={dateSeen}
            />
          </View>
        </View>

        {errorMessage ? (
          <Text accessibilityRole="alert" style={sharedStyles.error}>
            {errorMessage}
          </Text>
        ) : null}

        {successMessage ? <Text style={styles.success}>{successMessage}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={isSaving}
          onPress={handleSave}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed || isSaving ? styles.pressed : undefined
          ]}
        >
          {isSaving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryButtonText}>Guardar avistamiento</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 8
  },
  form: {
    gap: 16
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14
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
  results: {
    gap: 10
  },
  score: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 8
  },
  sectionLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase"
  },
  selectedCard: {
    borderColor: colors.accent,
    borderWidth: 2
  },
  selectedSummary: {
    gap: 6
  },
  success: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21
  }
});
