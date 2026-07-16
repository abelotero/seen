import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import * as Location from "expo-location";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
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
import { isDateSeenAfterLocalToday, isValidDateSeen } from "../lib/date";
import { supabase } from "../lib/supabase";
import {
  getTaxonDisplayName,
  getTaxonFromRelation,
  taxonBaseSelect
} from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { Taxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "EncounterDetail">;

type EncounterDetail = {
  encounter_id: string | number;
  user_id: string;
  taxon_id: string | number;
  location_name: string | null;
  country: string | null;
  date_seen: string | null;
  latitude: number | null;
  longitude: number | null;
  place_id: string | null;
  created_at: string | null;
  taxa:
    | EncounterTaxon
    | EncounterTaxon[]
    | null;
};

type EncounterTaxon = Pick<
  Taxon,
  | "taxon_id"
  | "common_name"
  | "common_name_en"
  | "common_name_es"
  | "image_url"
  | "scientific_name"
  | "subcategory_es"
  | "difficulty_label_es"
  | "seen_score"
>;

export function EncounterDetailScreen({ navigation, route }: Props) {
  const [encounter, setEncounter] = useState<EncounterDetail | null>(null);
  const [country, setCountry] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dateSeen, setDateSeen] = useState("");
  const [editLatitude, setEditLatitude] = useState<number | null>(null);
  const [editLongitude, setEditLongitude] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLocating, setIsLocating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);
  const [locationName, setLocationName] = useState("");

  const fetchEncounter = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setEncounter(null);
      setIsLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("encounters")
      .select(
        `encounter_id, user_id, taxon_id, location_name, country, date_seen, latitude, longitude, place_id, created_at, taxa(${taxonBaseSelect})`
      )
      .eq("encounter_id", route.params.encounterId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      setErrorMessage(error.message);
      setEncounter(null);
    } else if (!data) {
      setErrorMessage("No se encontró el avistamiento.");
      setEncounter(null);
    } else {
      const nextEncounter = data as EncounterDetail;

      setEncounter(nextEncounter);
      setLocationName(nextEncounter.location_name ?? "");
      setCountry(nextEncounter.country ?? "");
      setDateSeen(nextEncounter.date_seen ?? "");
      setEditLatitude(nextEncounter.latitude);
      setEditLongitude(nextEncounter.longitude);
      setLocationStatus(null);
      setIsEditing(false);
    }

    setIsLoading(false);
  }, [route.params.encounterId]);

  useFocusEffect(
    useCallback(() => {
      fetchEncounter();
    }, [fetchEncounter])
  );

  function handleBack() {
    navigateBack();
  }

  function navigateBack() {
    navigation.navigate(route.params.returnTo ?? "Map");
  }

  function handleDeletePress() {
    if (Platform.OS === "web") {
      deleteEncounter();
      return;
    }

    Alert.alert(
      "¿Eliminar avistamiento?",
      "Esta acción no se puede deshacer.",
      [
        { style: "cancel", text: "Cancelar" },
        {
          onPress: deleteEncounter,
          style: "destructive",
          text: "Eliminar"
        }
      ]
    );
  }

  function handleEditPress() {
    if (!encounter) {
      return;
    }

    setLocationName(encounter.location_name ?? "");
    setCountry(encounter.country ?? "");
    setDateSeen(encounter.date_seen ?? "");
    setEditLatitude(encounter.latitude);
    setEditLongitude(encounter.longitude);
    setLocationStatus(null);
    setErrorMessage(null);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setLocationName(encounter?.location_name ?? "");
    setCountry(encounter?.country ?? "");
    setDateSeen(encounter?.date_seen ?? "");
    setEditLatitude(encounter?.latitude ?? null);
    setEditLongitude(encounter?.longitude ?? null);
    setLocationStatus(null);
    setErrorMessage(null);
    setIsEditing(false);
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
      const latitude = currentPosition.coords.latitude;
      const longitude = currentPosition.coords.longitude;

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        setLocationStatus("No se pudo obtener ubicación");
        return;
      }

      setEditLatitude(latitude);
      setEditLongitude(longitude);
      setLocationStatus("Ubicación añadida");

      try {
        const [address] = await Location.reverseGeocodeAsync({
          latitude,
          longitude
        });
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

  async function handleSaveEdit() {
    if (isSaving || !encounter) {
      return;
    }

    setErrorMessage(null);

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

    if (isDateSeenAfterLocalToday(dateSeen)) {
      setErrorMessage("La fecha no puede ser posterior a hoy.");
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
      latitude: editLatitude,
      location_name: locationName.trim(),
      longitude: editLongitude
    };

    const { error } = await supabase
      .from("encounters")
      .update(payload)
      .eq("encounter_id", encounter.encounter_id)
      .eq("user_id", user.id);

    if (error) {
      setErrorMessage(error.message);
      setIsSaving(false);
      return;
    }

    setEncounter({
      ...encounter,
      ...payload
    });
    setIsEditing(false);
    setIsSaving(false);
  }

  async function deleteEncounter() {
    if (isDeleting || !encounter) {
      return;
    }

    setIsDeleting(true);
    setErrorMessage(null);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setIsDeleting(false);
      return;
    }

    const { error } = await supabase
      .from("encounters")
      .delete()
      .eq("encounter_id", encounter.encounter_id)
      .eq("user_id", user.id);

    if (error) {
      setErrorMessage(error.message);
      setIsDeleting(false);
      return;
    }

    setIsDeleting(false);
    navigateBack();
  }

  const taxon = getTaxonFromRelation(encounter?.taxa);

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView contentContainerStyle={sharedStyles.content}>
        <Pressable
          accessibilityRole="button"
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backLink,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.backLinkText}>
            {route.params.returnTo === "EncountersHistory"
              ? "Volver a avistamientos"
              : "Volver al mapa"}
          </Text>
        </Pressable>

        {isLoading ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : encounter ? (
          <>
            <View style={styles.header}>
              <TaxonImage
                size="large"
                taxon={taxon}
                taxonId={encounter.taxon_id}
              />
              <Text style={sharedStyles.title}>
                {getTaxonDisplayName(taxon, encounter.taxon_id)}
              </Text>
              {taxon?.scientific_name ? (
                <Text style={styles.scientificName}>{taxon.scientific_name}</Text>
              ) : null}
            </View>

            <View style={[sharedStyles.card, styles.card]}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderText}>
                  <InfoRow
                    label="Categoría"
                    value={taxon?.subcategory_es}
                  />
                  {taxon?.difficulty_label_es ? (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Dificultad</Text>
                      <DifficultyBadge label={taxon.difficulty_label_es} />
                    </View>
                  ) : null}
                  <InfoRow
                    label="Seen Score"
                    value={
                      taxon?.seen_score === null
                        ? null
                        : `+${taxon?.seen_score ?? 0}`
                    }
                  />
                </View>
                {!isEditing ? (
                  <Pressable
                    accessibilityLabel="Editar avistamiento"
                    accessibilityRole="button"
                    onPress={handleEditPress}
                    style={({ pressed }) => [
                      styles.editButton,
                      pressed ? styles.pressed : undefined
                    ]}
                  >
                    <Text style={styles.editButtonText}>Editar</Text>
                  </Pressable>
                ) : null}
              </View>

              {isEditing ? (
                <View style={styles.editForm}>
                  <EditableField
                    label="Lugar"
                    onChangeText={setLocationName}
                    value={locationName}
                  />
                  <EditableField
                    label="País"
                    onChangeText={setCountry}
                    value={country}
                  />
                  <DateField
                    label="Fecha"
                    onChange={setDateSeen}
                    value={dateSeen}
                  />
                  {ENABLE_CURRENT_LOCATION_CAPTURE ? (
                    <View style={styles.locationActions}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={isLocating || isSaving}
                        onPress={handleUseCurrentLocation}
                        style={({ pressed }) => [
                          styles.cancelButton,
                          pressed || isLocating ? styles.pressed : undefined
                        ]}
                      >
                        <Text style={styles.cancelButtonText}>
                          {isLocating
                            ? "Obteniendo ubicación..."
                            : "Usar ubicación actual"}
                        </Text>
                      </Pressable>
                      {locationStatus ? (
                        <Text style={styles.locationStatus}>
                          {locationStatus}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  <View style={styles.editActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSaving}
                      onPress={handleSaveEdit}
                      style={({ pressed }) => [
                        styles.saveButton,
                        pressed || isSaving ? styles.pressed : undefined
                      ]}
                    >
                      <Text style={styles.saveButtonText}>
                        {isSaving ? "Guardando..." : "Guardar cambios"}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSaving}
                      onPress={handleCancelEdit}
                      style={({ pressed }) => [
                        styles.cancelButton,
                        pressed || isSaving ? styles.pressed : undefined
                      ]}
                    >
                      <Text style={styles.cancelButtonText}>Cancelar</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <>
                  <InfoRow label="Lugar" value={encounter.location_name} />
                  <InfoRow label="País" value={encounter.country} />
                  <InfoRow label="Fecha" value={encounter.date_seen} />
                  <InfoRow
                    label="Registrado"
                    value={formatDateTime(encounter.created_at)}
                  />
                </>
              )}
            </View>

            {errorMessage ? (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {errorMessage}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={isDeleting}
              onPress={handleDeletePress}
              style={({ pressed }) => [
                styles.deleteButton,
                pressed || isDeleting ? styles.pressed : undefined
              ]}
            >
              <Text style={styles.deleteButtonText}>
                {isDeleting ? "Eliminando..." : "Eliminar avistamiento"}
              </Text>
            </Pressable>
          </>
        ) : (
          <View style={sharedStyles.card}>
            <Text style={sharedStyles.hint}>
              {errorMessage ?? "No se encontró el avistamiento."}
            </Text>
          </View>
        )}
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

function EditableField({
  autoCapitalize,
  label,
  onChangeText,
  value
}: {
  autoCapitalize?: "none";
  label: string;
  onChangeText: (value: string) => void;
  value: string;
}) {
  return (
    <View style={styles.editField}>
      <Text style={styles.infoLabel}>{label}</Text>
      <TextInput
        autoCapitalize={autoCapitalize}
        onChangeText={onChangeText}
        placeholder={label === "Fecha" ? "YYYY-MM-DD" : undefined}
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={value}
      />
    </View>
  );
}

function formatDateTime(value: string | null) {
  if (!value) {
    return null;
  }

  return new Intl.DateTimeFormat("es", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

const styles = StyleSheet.create({
  backLink: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: 28
  },
  backLinkText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  card: {
    gap: 12
  },
  cardHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12
  },
  cardHeaderText: {
    flex: 1,
    gap: 12
  },
  cancelButton: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 12
  },
  cancelButtonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  deleteButton: {
    alignItems: "center",
    borderColor: "#B55A52",
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 18
  },
  deleteButtonText: {
    color: "#8F3229",
    fontSize: 15,
    fontWeight: "700"
  },
  editActions: {
    flexDirection: "row",
    gap: 10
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
  editField: {
    gap: 6
  },
  editForm: {
    gap: 12
  },
  header: {
    gap: 6
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    minHeight: 46,
    paddingHorizontal: 12
  },
  locationActions: {
    gap: 8
  },
  locationStatus: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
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
  saveButton: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 8,
    flex: 1,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 12
  },
  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700"
  },
  scientificName: {
    color: colors.muted,
    fontSize: 16,
    fontStyle: "italic",
    lineHeight: 22
  }
});
