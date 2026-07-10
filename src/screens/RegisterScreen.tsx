import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import * as Location from "expo-location";
import { useFocusEffect } from "@react-navigation/native";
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

import { DateField } from "../components/DateField";
import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import { ENABLE_CURRENT_LOCATION_CAPTURE } from "../config/features";
import { formatDateForSupabase, isValidDateSeen } from "../lib/date";
import { fetchTaxaSearchData, searchTaxaLocally } from "../lib/searchTaxa";
import { supabase } from "../lib/supabase";
import {
  getTaxonDisplayName,
  taxonBaseSelect
} from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { Taxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

const today = () => formatDateForSupabase(new Date());

type Props = BottomTabScreenProps<RootTabParamList, "Register">;

type SavedEncounter = {
  country: string;
  dateSeen: string;
  hasLocation: boolean;
  isNewSpecies: boolean;
  locationName: string;
  taxon: Taxon;
};

type Coordinates = {
  latitude: number;
  longitude: number;
};

export function RegisterScreen({ navigation, route }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Taxon[]>([]);
  const [selectedTaxon, setSelectedTaxon] = useState<Taxon | null>(null);
  const [locationName, setLocationName] = useState("");
  const [country, setCountry] = useState("");
  const [dateSeen, setDateSeen] = useState(today);
  const [originTaxonId, setOriginTaxonId] = useState<string | null>(null);
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [isLoadingSelectedTaxon, setIsLoadingSelectedTaxon] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);
  const [savedEncounter, setSavedEncounter] = useState<SavedEncounter | null>(
    null
  );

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

    const { data, error } = await fetchTaxaSearchData();

    if (error || !data) {
      setErrorMessage(error?.message ?? "No se pudo buscar especies.");
      setResults([]);
      setIsSearching(false);
      return;
    }

    setResults(
      searchTaxaLocally({
        aliases: data.aliases,
        limit: 24,
        query: safeTerm,
        taxa: data.taxa
      })
    );

    setIsSearching(false);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      searchTaxa(normalizedQuery);
    }, 250);

    return () => clearTimeout(timeout);
  }, [normalizedQuery, searchTaxa]);

  useFocusEffect(
    useCallback(() => {
      if (!route.params?.taxonId) {
        setOriginTaxonId(null);
      }
    }, [route.params?.taxonId])
  );

  useEffect(() => {
    const taxonId = route.params?.taxonId;

    if (!taxonId || String(selectedTaxon?.taxon_id) === taxonId) {
      return;
    }

    setOriginTaxonId(taxonId);
    let isActive = true;

    async function loadSelectedTaxon() {
      setIsLoadingSelectedTaxon(true);
      setSavedEncounter(null);
      setErrorMessage(null);

      const { data, error } = await fetchTaxaSearchData();
      const cachedTaxon = data?.taxa.find(
        (taxon) => String(taxon.taxon_id) === taxonId
      );

      if (cachedTaxon) {
        if (isActive) {
          handleSelectTaxon(cachedTaxon);
          setIsLoadingSelectedTaxon(false);
        }
        return;
      }

      const taxonResponse = await supabase
        .from("taxa")
        .select(taxonBaseSelect)
        .eq("taxon_id", taxonId)
        .maybeSingle();

      if (!isActive) {
        return;
      }

      if (error || taxonResponse.error || !taxonResponse.data) {
        setErrorMessage(
          error?.message ??
            taxonResponse.error?.message ??
            "No se pudo cargar la especie seleccionada."
        );
      } else {
        handleSelectTaxon(taxonResponse.data as Taxon);
      }

      setIsLoadingSelectedTaxon(false);
    }

    loadSelectedTaxon();

    return () => {
      isActive = false;
    };
  }, [route.params?.taxonId, selectedTaxon?.taxon_id]);

  function handleSelectTaxon(taxon: Taxon) {
    setSelectedTaxon(taxon);
    setQuery("");
    setResults([]);
    setSavedEncounter(null);
    setErrorMessage(null);
  }

  function handleChangeTaxon() {
    if (originTaxonId) {
      navigation.setParams({ taxonId: undefined });
      navigation.navigate("Species");
      return;
    }

    navigation.setParams({ taxonId: undefined });
    setSelectedTaxon(null);
    setQuery("");
    setResults([]);
    setIsLoadingSelectedTaxon(false);
    setErrorMessage(null);
  }

  function handleBackToDetail() {
    if (!originTaxonId) {
      return;
    }

    navigation.navigate("SpeciesDetail", { taxonId: originTaxonId });
  }

  function resetForm() {
    setQuery("");
    setResults([]);
    setSelectedTaxon(null);
    setLocationName("");
    setCountry("");
    setDateSeen(today());
    setCoordinates(null);
    setLocationStatus(null);
  }

  function handleRegisterAnother() {
    navigation.setParams({ taxonId: undefined });
    setOriginTaxonId(null);
    resetForm();
    setErrorMessage(null);
    setSavedEncounter(null);
  }

  function handleViewMap() {
    navigation.navigate("Map");
  }

  async function handleUseCurrentLocation() {
    if (isLocating) {
      return;
    }

    setIsLocating(true);
    setLocationStatus(null);
    setErrorMessage(null);

    const { status } = await Location.requestForegroundPermissionsAsync();

    if (status !== Location.PermissionStatus.GRANTED) {
      setLocationStatus("No se pudo obtener ubicación");
      setErrorMessage("Permiso de ubicación denegado.");
      setIsLocating(false);
      return;
    }

    try {
      const currentPosition = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });
      const nextCoordinates = {
        latitude: currentPosition.coords.latitude,
        longitude: currentPosition.coords.longitude
      };

      if (
        !Number.isFinite(nextCoordinates.latitude) ||
        !Number.isFinite(nextCoordinates.longitude)
      ) {
        setLocationStatus("No se pudo obtener ubicación");
        return;
      }

      setCoordinates(nextCoordinates);
      setLocationStatus("Ubicación añadida");

      try {
        const [address] = await Location.reverseGeocodeAsync(nextCoordinates);
        const suggestedPlace = [
          address?.city,
          address?.district,
          address?.subregion,
          address?.region,
          address?.name
        ].find((value) => Boolean(value?.trim()));
        const suggestedCountry = address?.country;

        if (!locationName.trim() && suggestedPlace) {
          setLocationName(suggestedPlace);
        }

        if (!country.trim() && suggestedCountry) {
          setCountry(suggestedCountry);
        }
      } catch {
        // Coordinates are still valid even when reverse geocoding is unavailable.
      }
    } catch {
      setLocationStatus("No se pudo obtener ubicación");
    } finally {
      setIsLocating(false);
    }
  }

  async function handleSave() {
    if (isSaving) {
      return;
    }

    setErrorMessage(null);
    setSavedEncounter(null);

    if (!selectedTaxon) {
      setErrorMessage("Selecciona una especie.");
      return;
    }

    if (!locationName.trim()) {
      setErrorMessage("Introduce el lugar del avistamiento.");
      return;
    }

    if (!country.trim()) {
      setErrorMessage("Introduce el país.");
      return;
    }

    if (!isValidDateSeen(dateSeen)) {
      setErrorMessage("Introduce una fecha válida.");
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

    const trimmedLocationName = locationName.trim();
    const trimmedCountry = country.trim();
    const trimmedDateSeen = dateSeen.trim();

    const payload = {
      country: trimmedCountry,
      date_seen: trimmedDateSeen,
      encounter_type: "wild",
      latitude: coordinates?.latitude ?? null,
      location_name: trimmedLocationName,
      longitude: coordinates?.longitude ?? null,
      place_id: null,
      taxon_id: selectedTaxon.taxon_id,
      user_id: user.id
    };

    const { data: previousEncounters, error: previousError } = await supabase
      .from("encounters")
      .select("taxon_id")
      .eq("user_id", user.id)
      .eq("taxon_id", selectedTaxon.taxon_id)
      .limit(1);

    if (previousError) {
      setErrorMessage(previousError.message);
      setIsSaving(false);
      return;
    }

    const isNewSpecies = (previousEncounters ?? []).length === 0;
    const { error } = await supabase.from("encounters").insert(payload);

    if (error) {
      setErrorMessage(error.message);
    } else {
      setSavedEncounter({
        country: trimmedCountry,
        dateSeen: trimmedDateSeen,
        hasLocation: Boolean(coordinates),
        isNewSpecies,
        locationName: trimmedLocationName,
        taxon: selectedTaxon
      });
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

        {savedEncounter ? (
          <SuccessCard
            encounter={savedEncounter}
            onRegisterAnother={handleRegisterAnother}
            onViewMap={handleViewMap}
          />
        ) : (
          <>
        {originTaxonId ? (
          <Pressable
            accessibilityRole="button"
            onPress={handleBackToDetail}
            style={({ pressed }) => [
              styles.backLink,
              pressed ? styles.pressed : undefined
            ]}
          >
            <Text style={styles.backLinkText}>Volver al detalle</Text>
          </Pressable>
        ) : null}

        {isLoadingSelectedTaxon ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : null}

        {!selectedTaxon && !isLoadingSelectedTaxon ? (
          <>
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
                      styles.taxonCard,
                      pressed ? styles.pressed : undefined
                    ]}
                  >
                    <TaxonImage taxon={taxon} taxonId={taxon.taxon_id} />
                    <View style={styles.taxonCardText}>
                      <Text style={styles.name}>
                        {getTaxonDisplayName(taxon, taxon.taxon_id)}
                      </Text>
                      <TaxonDifficultyMeta taxon={taxon} />
                      <Text style={styles.score}>
                        Seen Score: +{taxon.seen_score ?? 0}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : null}

        {selectedTaxon ? (
          <View style={[sharedStyles.card, styles.selectedSummary]}>
            <Text style={styles.sectionLabel}>Especie seleccionada</Text>
            <View style={styles.taxonCard}>
              <TaxonImage taxon={selectedTaxon} taxonId={selectedTaxon.taxon_id} />
              <View style={styles.taxonCardText}>
                <Text style={styles.name}>
                  {getTaxonDisplayName(selectedTaxon, selectedTaxon.taxon_id)}
                </Text>
                <TaxonDifficultyMeta taxon={selectedTaxon} />
                <Text style={styles.score}>
                  Seen Score: +{selectedTaxon.seen_score ?? 0}
                </Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={handleChangeTaxon}
              style={({ pressed }) => [
                styles.secondaryButton,
                styles.changeButton,
                pressed ? styles.pressed : undefined
              ]}
            >
              <Text style={styles.secondaryButtonText}>Cambiar especie</Text>
            </Pressable>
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

          <DateField
            label="Fecha"
            onChange={setDateSeen}
            value={dateSeen}
          />

          {ENABLE_CURRENT_LOCATION_CAPTURE ? (
            <View style={styles.locationActions}>
              <Pressable
                accessibilityRole="button"
                disabled={isLocating}
                onPress={handleUseCurrentLocation}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed || isLocating ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.secondaryButtonText}>
                  {isLocating
                    ? "Obteniendo ubicación..."
                    : "Usar ubicación actual"}
                </Text>
              </Pressable>
              {locationStatus ? (
                <Text style={styles.locationStatus}>{locationStatus}</Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {errorMessage ? (
          <Text accessibilityRole="alert" style={sharedStyles.error}>
            {errorMessage}
          </Text>
        ) : null}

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
            <Text style={styles.primaryButtonText}>Registrando...</Text>
          ) : (
            <Text style={styles.primaryButtonText}>Guardar avistamiento</Text>
          )}
        </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SuccessCard({
  encounter,
  onRegisterAnother,
  onViewMap
}: {
  encounter: SavedEncounter;
  onRegisterAnother: () => void;
  onViewMap: () => void;
}) {
  const displayLocation = [encounter.locationName, encounter.country]
    .filter(Boolean)
    .join(", ");

  return (
    <View style={[sharedStyles.card, styles.successCard]}>
      <Text style={styles.successTitle}>Avistamiento registrado</Text>
      <View style={styles.successDetailGroup}>
        <Text style={styles.statusLabel}>
          {encounter.isNewSpecies ? "Nueva especie" : "Nuevo avistamiento"}
        </Text>
        {encounter.isNewSpecies ? (
          <Text style={styles.score}>
            +{encounter.taxon.seen_score ?? 0} Seen Score
          </Text>
        ) : null}
      </View>

      <View style={styles.successDetailGroup}>
        <Text style={styles.name}>
          {getTaxonDisplayName(encounter.taxon, encounter.taxon.taxon_id)}
        </Text>
        <TaxonDifficultyMeta taxon={encounter.taxon} />
        {displayLocation ? (
          <Text style={styles.detail}>{displayLocation}</Text>
        ) : null}
        <Text style={sharedStyles.hint}>{encounter.dateSeen}</Text>
        {encounter.hasLocation ? (
          <Text style={sharedStyles.hint}>Ubicación añadida</Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={onViewMap}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.primaryButtonText}>Ver en el mapa</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onRegisterAnother}
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.secondaryButtonText}>Registrar otro</Text>
        </Pressable>
      </View>
    </View>
  );
}

function TaxonDifficultyMeta({ taxon }: { taxon: Taxon }) {
  if (!taxon.subcategory_es && !taxon.difficulty_label_es) {
    return null;
  }

  return (
    <View style={styles.taxonMetaRow}>
      {taxon.subcategory_es ? (
        <Text style={sharedStyles.hint}>{taxon.subcategory_es}</Text>
      ) : null}
      <DifficultyBadge label={taxon.difficulty_label_es} />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: 10
  },
  backLink: {
    alignSelf: "flex-start",
    minHeight: 28,
    justifyContent: "center"
  },
  backLinkText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  detail: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21
  },
  changeButton: {
    marginTop: 8
  },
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
  locationActions: {
    gap: 8
  },
  locationStatus: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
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
  selectedSummary: {
    gap: 6
  },
  secondaryButton: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 18
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700"
  },
  statusLabel: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21
  },
  successCard: {
    gap: 18
  },
  successDetailGroup: {
    gap: 6
  },
  successTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30
  },
  taxonCard: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12
  },
  taxonCardText: {
    flex: 1,
    gap: 3
  },
  taxonMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  }
});
