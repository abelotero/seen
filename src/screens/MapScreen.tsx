import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  NativeModules,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import { supabase } from "../lib/supabase";
import {
  getTaxonDisplayName,
  getTaxonFromRelation,
  taxonBaseSelect
} from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { EncounterWithTaxon } from "../types/database";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "Map">;
type MapboxModule = typeof import("@rnmapbox/maps").default;

type MapEncounter = EncounterWithTaxon & {
  latitude: number;
  longitude: number;
};

type HomeStats = {
  countriesCount: number;
  encountersCount: number;
  seenScore: number;
  speciesCount: number;
};

const defaultCenter: [number, number] = [-3.7038, 40.4168];
const mapboxAccessToken = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;
let cachedMapbox: MapboxModule | null | undefined;

const emptyStats: HomeStats = {
  countriesCount: 0,
  encountersCount: 0,
  seenScore: 0,
  speciesCount: 0
};

export function MapScreen({ navigation, route }: Props) {
  const mapbox = getMapbox();
  const [encounters, setEncounters] = useState<EncounterWithTaxon[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [homeStats, setHomeStats] = useState<HomeStats>(emptyStats);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedEncounter, setSelectedEncounter] =
    useState<MapEncounter | null>(null);
  const [focusedEncounter, setFocusedEncounter] = useState<MapEncounter | null>(
    null
  );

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
      setSelectedEncounter(null);
      setIsLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("encounters")
      .select(
        `encounter_id, user_id, taxon_id, location_name, country, date_seen, latitude, longitude, created_at, taxa(${taxonBaseSelect})`
      )
      .eq("user_id", user.id)
      .order("date_seen", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      setErrorMessage(error.message);
      setEncounters([]);
      setSelectedEncounter(null);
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

  useFocusEffect(
    useCallback(
      () => () => {
        setFocusedEncounter(null);
        setSelectedEncounter(null);
      },
      []
    )
  );

  const mapEncounters = useMemo(
    () =>
      encounters
        .map((encounter) => {
          const latitude = Number(encounter.latitude);
          const longitude = Number(encounter.longitude);

          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            return null;
          }

          return {
            ...encounter,
            latitude,
            longitude
          };
        })
        .filter((encounter): encounter is MapEncounter => encounter !== null),
    [encounters]
  );

  const cameraCenter = useMemo(() => {
    if (focusedEncounter) {
      return [focusedEncounter.longitude, focusedEncounter.latitude] as [
        number,
        number
      ];
    }

    if (mapEncounters.length === 0) {
      return defaultCenter;
    }

    const totals = mapEncounters.reduce(
      (accumulator, encounter) => ({
        latitude: accumulator.latitude + encounter.latitude,
        longitude: accumulator.longitude + encounter.longitude
      }),
      { latitude: 0, longitude: 0 }
    );

    return [
      totals.longitude / mapEncounters.length,
      totals.latitude / mapEncounters.length
    ] as [number, number];
  }, [focusedEncounter, mapEncounters]);

  useEffect(() => {
    const focusEncounterId = route.params?.focusEncounterId;

    if (!focusEncounterId || isLoading) {
      return;
    }

    const encounter = mapEncounters.find(
      (item) => String(item.encounter_id) === focusEncounterId
    );

    if (!encounter) {
      return;
    }

    setFocusedEncounter(encounter);
    setSelectedEncounter(encounter);
    navigation.setParams({ focusEncounterId: undefined });
  }, [isLoading, mapEncounters, navigation, route.params?.focusEncounterId]);

  function handleOpenDetail(encounter: MapEncounter) {
    if (encounter.encounter_id === undefined) {
      return;
    }

    navigation.navigate("EncounterDetail", {
      encounterId: String(encounter.encounter_id)
    });
  }

  const summaryLabel = [
    pluralize(homeStats.speciesCount, "especie vista", "especies vistas"),
    pluralize(mapEncounters.length, "pin", "pins")
  ].join(" · ");

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Text style={sharedStyles.title}>Tu mapa Seen</Text>
          <Text style={styles.subtitle}>{summaryLabel}</Text>
        </View>

        <View style={styles.mapShell}>
          {!mapbox ? (
            <MapboxFallback pinCount={mapEncounters.length} />
          ) : !mapboxAccessToken ? (
            <View style={styles.stateCard}>
              <Text style={styles.title}>Falta configurar Mapbox</Text>
              <Text style={sharedStyles.hint}>
                Añade EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN en tu entorno para cargar
                el mapa.
              </Text>
            </View>
          ) : isLoading ? (
            <View style={styles.stateCard}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : (
            <>
              <mapbox.MapView
                attributionEnabled
                logoEnabled
                onPress={() => setSelectedEncounter(null)}
                scaleBarEnabled={false}
                style={styles.map}
                styleURL={mapbox.StyleURL.Outdoors}
              >
                <mapbox.Camera
                  centerCoordinate={cameraCenter}
                  zoomLevel={focusedEncounter ? 11 : mapEncounters.length > 0 ? 3.5 : 1.5}
                />
                {mapEncounters.map((encounter) => (
                  <mapbox.PointAnnotation
                    coordinate={[encounter.longitude, encounter.latitude]}
                    id={`encounter-${String(encounter.encounter_id ?? encounter.taxon_id)}`}
                    key={`${encounter.encounter_id ?? encounter.taxon_id}-${encounter.date_seen}-${encounter.latitude}-${encounter.longitude}`}
                    onSelected={() => setSelectedEncounter(encounter)}
                  >
                    <View
                      style={[
                        styles.pin,
                        selectedEncounter?.encounter_id === encounter.encounter_id
                          ? styles.pinSelected
                          : undefined
                      ]}
                    />
                  </mapbox.PointAnnotation>
                ))}
              </mapbox.MapView>

              {errorMessage ? (
                <Text accessibilityRole="alert" style={styles.mapError}>
                  {errorMessage}
                </Text>
              ) : null}

              {mapEncounters.length === 0 ? (
                <View style={styles.emptyOverlay}>
                  <Text style={styles.emptyTitle}>Sin pins todavía</Text>
                  <Text style={sharedStyles.hint}>
                    Los avistamientos sin coordenadas siguen guardados, pero no
                    aparecen en el mapa.
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>

        {selectedEncounter ? (
          <EncounterPreview
            encounter={selectedEncounter}
            onOpen={() => handleOpenDetail(selectedEncounter)}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function getMapbox() {
  if (cachedMapbox !== undefined) {
    return cachedMapbox;
  }

  if (!NativeModules.RNMBXModule) {
    cachedMapbox = null;
    return cachedMapbox;
  }

  try {
    const loadedMapbox = require("@rnmapbox/maps")
      .default as MapboxModule;
    loadedMapbox.setAccessToken(mapboxAccessToken ?? null);
    cachedMapbox = loadedMapbox;
  } catch {
    cachedMapbox = null;
  }

  return cachedMapbox;
}

function MapboxFallback({ pinCount }: { pinCount: number }) {
  return (
    <View style={styles.fallbackMap}>
      <View style={[styles.fallbackPin, styles.fallbackPinPrimary]} />
      <View style={[styles.fallbackPin, styles.fallbackPinSecondary]} />
      <View style={[styles.fallbackPin, styles.fallbackPinTertiary]} />
      <View style={styles.fallbackPanel}>
        <Text style={styles.title}>Mapbox requiere dev build</Text>
        <Text style={sharedStyles.hint}>
          En Expo Go se muestra esta vista segura. El mapa real se activa al
          abrir una development build con el modulo nativo de Mapbox.
        </Text>
        <Text style={styles.fallbackMeta}>
          {pluralize(pinCount, "pin preparado", "pins preparados")}
        </Text>
      </View>
    </View>
  );
}

function EncounterPreview({
  encounter,
  onOpen
}: {
  encounter: MapEncounter;
  onOpen: () => void;
}) {
  const taxon = getTaxonFromRelation(encounter.taxa);
  const displayLocation = [encounter.location_name, encounter.country]
    .filter(Boolean)
    .join(", ");

  return (
    <View style={styles.previewCard}>
      <TaxonImage taxon={taxon} taxonId={encounter.taxon_id} />
      <View style={styles.previewText}>
        <Text style={styles.name}>
          {getTaxonDisplayName(taxon, encounter.taxon_id)}
        </Text>
        <View style={styles.taxonMetaRow}>
          {taxon?.subcategory_es ? (
            <Text style={sharedStyles.hint}>{taxon.subcategory_es}</Text>
          ) : null}
          <DifficultyBadge label={taxon?.difficulty_label_es} />
        </View>
        {displayLocation ? (
          <Text style={styles.place}>{displayLocation}</Text>
        ) : null}
        <Text style={sharedStyles.hint}>{encounter.date_seen ?? "Sin fecha"}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onOpen}
        style={({ pressed }) => [
          styles.detailButton,
          pressed ? styles.pressed : undefined
        ]}
      >
        <Text style={styles.detailButtonText}>Ver detalle</Text>
      </Pressable>
    </View>
  );
}

function pluralize(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

const styles = StyleSheet.create({
  detailButton: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 42,
    paddingHorizontal: 14
  },
  detailButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700"
  },
  emptyOverlay: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    left: 14,
    padding: 14,
    position: "absolute",
    right: 14,
    top: 14
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 22
  },
  fallbackMap: {
    backgroundColor: "#E9ECE4",
    flex: 1,
    justifyContent: "flex-end",
    padding: 14
  },
  fallbackMeta: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  fallbackPanel: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
    padding: 14
  },
  fallbackPin: {
    backgroundColor: colors.accent,
    borderColor: colors.card,
    borderRadius: 10,
    borderWidth: 2,
    height: 20,
    position: "absolute",
    width: 20
  },
  fallbackPinPrimary: {
    left: "28%",
    top: "25%"
  },
  fallbackPinSecondary: {
    right: "24%",
    top: "36%"
  },
  fallbackPinTertiary: {
    left: "48%",
    top: "52%"
  },
  header: {
    gap: 4,
    paddingHorizontal: 16,
    paddingTop: 16
  },
  map: {
    flex: 1
  },
  mapError: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    color: "#8F3229",
    fontSize: 14,
    left: 14,
    lineHeight: 20,
    padding: 12,
    position: "absolute",
    right: 14,
    top: 14
  },
  mapShell: {
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    margin: 16,
    overflow: "hidden"
  },
  name: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
  },
  pin: {
    backgroundColor: colors.accent,
    borderColor: colors.card,
    borderRadius: 10,
    borderWidth: 2,
    height: 20,
    width: 20
  },
  pinSelected: {
    backgroundColor: colors.text,
    height: 24,
    width: 24
  },
  place: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21
  },
  pressed: {
    opacity: 0.78
  },
  previewCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    bottom: 16,
    flexDirection: "row",
    gap: 12,
    left: 16,
    padding: 14,
    position: "absolute",
    right: 16
  },
  previewText: {
    flex: 1,
    gap: 4
  },
  screen: {
    flex: 1
  },
  stateCard: {
    alignItems: "flex-start",
    backgroundColor: colors.card,
    flex: 1,
    gap: 10,
    justifyContent: "center",
    padding: 16
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20
  },
  taxonMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    lineHeight: 26
  }
});
