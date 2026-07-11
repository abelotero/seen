import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps, ElementRef } from "react";
import {
  ActivityIndicator,
  NativeModules,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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

type MapStats = {
  countriesCount: number;
  encountersCount: number;
  speciesCount: number;
};

type MapCameraRef = {
  setCamera: (config: {
    animationDuration?: number;
    animationMode?: "easeTo" | "flyTo" | "linearTo" | "moveTo";
    centerCoordinate?: [number, number];
    zoomLevel?: number;
  }) => void;
};

type ShapeSourceProps = ComponentProps<MapboxModule["ShapeSource"]>;
type ClusterSourceRef = ElementRef<MapboxModule["ShapeSource"]>;
type ShapeSourcePressEvent = Parameters<
  NonNullable<ShapeSourceProps["onPress"]>
>[0];

const defaultCenter: [number, number] = [-3.7038, 40.4168];
const mapboxAccessToken = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;
let cachedMapbox: MapboxModule | null | undefined;
let isMapboxLoggerConfigured = false;

export function MapScreen({ navigation, route }: Props) {
  const mapbox = getMapbox();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<MapCameraRef | null>(null);
  const sourceRef = useRef<ClusterSourceRef | null>(null);
  const hasSetInitialCamera = useRef(false);
  const mapDidLoad = useRef(false);
  const mapFailureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [encounters, setEncounters] = useState<EncounterWithTaxon[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [mapLoadFailed, setMapLoadFailed] = useState(false);
  const [mapRenderKey, setMapRenderKey] = useState(0);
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
      .order("created_at", { ascending: false });

    if (error) {
      setErrorMessage(error.message);
      setEncounters([]);
      setSelectedEncounter(null);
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

  const mapStats = useMemo<MapStats>(() => {
    const species = new Set(
      encounters.map((encounter) => String(encounter.taxon_id))
    );
    const countries = new Set(
      encounters
        .map((encounter) => encounter.country?.trim().toLocaleLowerCase("es"))
        .filter((country): country is string => Boolean(country))
    );

    return {
      countriesCount: countries.size,
      encountersCount: encounters.length,
      speciesCount: species.size
    };
  }, [encounters]);

  const featureCollection = useMemo(
    () => ({
      features: mapEncounters.map((encounter) => ({
        geometry: {
          coordinates: [encounter.longitude, encounter.latitude],
          type: "Point" as const
        },
        properties: {
          encounterId: String(encounter.encounter_id),
          taxonId: String(encounter.taxon_id)
        },
        type: "Feature" as const
      })),
      type: "FeatureCollection" as const
    }),
    [mapEncounters]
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

  const initialZoom = useMemo(() => {
    if (focusedEncounter) {
      return 14;
    }

    if (mapEncounters.length === 0) {
      return 1.25;
    }

    if (mapEncounters.length === 1) {
      return 6.5;
    }

    const longitudes = mapEncounters.map((encounter) => encounter.longitude);
    const latitudes = mapEncounters.map((encounter) => encounter.latitude);
    const spread = Math.max(
      Math.max(...longitudes) - Math.min(...longitudes),
      Math.max(...latitudes) - Math.min(...latitudes)
    );

    if (spread > 100) return 1.3;
    if (spread > 45) return 2;
    if (spread > 15) return 3;
    if (spread > 4) return 4.5;
    return 6;
  }, [focusedEncounter, mapEncounters]);

  useEffect(() => {
    if (
      isLoading ||
      hasSetInitialCamera.current ||
      route.params?.focusEncounterId
    ) {
      return;
    }

    cameraRef.current?.setCamera({
      animationDuration: 700,
      animationMode: "easeTo",
      centerCoordinate: cameraCenter,
      zoomLevel: initialZoom
    });
    hasSetInitialCamera.current = true;
  }, [cameraCenter, initialZoom, isLoading, route.params?.focusEncounterId]);

  useEffect(
    () => () => {
      if (mapFailureTimer.current) {
        clearTimeout(mapFailureTimer.current);
      }
    },
    []
  );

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
    hasSetInitialCamera.current = true;
    cameraRef.current?.setCamera({
      animationDuration: 900,
      animationMode: "flyTo",
      centerCoordinate: [encounter.longitude, encounter.latitude],
      zoomLevel: 14
    });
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

  async function handleSourcePress(event: ShapeSourcePressEvent) {
    const feature = event.features[0];

    if (!feature) {
      return;
    }

    if (feature.properties?.cluster) {
      const coordinates =
        feature.geometry.type === "Point"
          ? feature.geometry.coordinates
          : undefined;

      if (!coordinates || coordinates.length < 2 || !sourceRef.current) {
        return;
      }

      try {
        const zoomLevel = await sourceRef.current.getClusterExpansionZoom(
          feature
        );
        cameraRef.current?.setCamera({
          animationDuration: 600,
          animationMode: "easeTo",
          centerCoordinate: [coordinates[0], coordinates[1]],
          zoomLevel
        });
      } catch {
        // Keep the current camera if Mapbox cannot resolve the cluster zoom.
      }
      return;
    }

    const encounterId = feature.properties?.encounterId;
    const encounter = mapEncounters.find(
      (item) => String(item.encounter_id) === String(encounterId)
    );

    if (encounter) {
      setFocusedEncounter(null);
      setSelectedEncounter(encounter);
    }
  }

  function handleMapLoadingError() {
    if (mapDidLoad.current || mapFailureTimer.current) {
      return;
    }

    mapFailureTimer.current = setTimeout(() => {
      mapFailureTimer.current = null;

      if (!mapDidLoad.current) {
        setMapLoadFailed(true);
      }
    }, 7000);
  }

  function handleMapLoaded() {
    mapDidLoad.current = true;
    setMapLoadFailed(false);

    if (mapFailureTimer.current) {
      clearTimeout(mapFailureTimer.current);
      mapFailureTimer.current = null;
    }
  }

  function handleRetryMap() {
    mapDidLoad.current = false;
    setMapLoadFailed(false);
    setMapRenderKey((current) => current + 1);
  }

  return (
    <View style={styles.screen}>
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
                gestureSettings={{
                  panEnabled: true,
                  pinchPanEnabled: true,
                  pinchZoomEnabled: true,
                  pitchEnabled: true,
                  rotateEnabled: true
                }}
                key={mapRenderKey}
                logoEnabled
                maxPitch={60}
                onDidFinishLoadingMap={handleMapLoaded}
                onMapLoadingError={handleMapLoadingError}
                onPress={() => {
                  setFocusedEncounter(null);
                  setSelectedEncounter(null);
                }}
                pitchEnabled
                projection="globe"
                rotateEnabled
                scaleBarEnabled={false}
                scrollEnabled
                style={styles.map}
                styleURL={mapbox.StyleURL.Outdoors}
                zoomEnabled
              >
                <mapbox.Camera
                  ref={(instance: MapCameraRef | null) => {
                    cameraRef.current = instance;
                  }}
                  defaultSettings={{
                    centerCoordinate: defaultCenter,
                    zoomLevel: 1.25
                  }}
                />
                <mapbox.Atmosphere
                  style={{
                    color: "#DDE4E0",
                    highColor: "#F7F6F2",
                    horizonBlend: 0.08,
                    spaceColor: "#F7F6F2",
                    starIntensity: 0
                  }}
                />
                <mapbox.ShapeSource
                  cluster
                  clusterMaxZoomLevel={13}
                  clusterRadius={48}
                  id="encounters-source"
                  onPress={handleSourcePress}
                  ref={(instance: ClusterSourceRef | null) => {
                    sourceRef.current = instance;
                  }}
                  shape={featureCollection}
                >
                  <mapbox.CircleLayer
                    filter={["has", "point_count"]}
                    id="encounter-clusters"
                    style={{
                      circleColor: "rgba(29, 32, 29, 0.9)",
                      circleRadius: [
                        "step",
                        ["get", "point_count"],
                        18,
                        10,
                        22,
                        30,
                        26
                      ],
                      circleStrokeColor: "rgba(255, 255, 255, 0.82)",
                      circleStrokeWidth: 1.5
                    }}
                  />
                  <mapbox.SymbolLayer
                    filter={["has", "point_count"]}
                    id="encounter-cluster-count"
                    style={{
                      textColor: "#FFFFFF",
                      textField: ["get", "point_count_abbreviated"],
                      textSize: 12
                    }}
                  />
                  <mapbox.CircleLayer
                    filter={["!", ["has", "point_count"]]}
                    id="encounter-pins"
                    style={{
                      circleColor: "#1D201D",
                      circleRadius: 10,
                      circleStrokeColor: "rgba(255, 255, 255, 0.92)",
                      circleStrokeWidth: 2
                    }}
                  />
                  <mapbox.CircleLayer
                    filter={["!", ["has", "point_count"]]}
                    id="encounter-pin-centers"
                    style={{
                      circleColor: "#FFFFFF",
                      circleRadius: 3
                    }}
                  />
                  <mapbox.CircleLayer
                    filter={[
                      "all",
                      ["!", ["has", "point_count"]],
                      [
                        "==",
                        ["get", "encounterId"],
                        selectedEncounter
                          ? String(selectedEncounter.encounter_id)
                          : "__none__"
                      ]
                    ]}
                    id="selected-encounter-ring"
                    style={{
                      circleColor: "rgba(0, 0, 0, 0)",
                      circleRadius: 15,
                      circleStrokeColor: "#789078",
                      circleStrokeWidth: 3
                    }}
                  />
                </mapbox.ShapeSource>
              </mapbox.MapView>

              {mapLoadFailed ? (
                <View style={styles.mapFailureCard}>
                  <Text style={styles.emptyTitle}>No se pudo cargar el mapa</Text>
                  <Text style={sharedStyles.hint}>
                    Comprueba la conexión e inténtalo de nuevo.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleRetryMap}
                    style={({ pressed }) => [
                      styles.retryButton,
                      pressed ? styles.pressed : undefined
                    ]}
                  >
                    <Text style={styles.retryButtonText}>Reintentar</Text>
                  </Pressable>
                </View>
              ) : null}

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

      <TopShade />
      <StatsOverlay insetsTop={insets.top} stats={mapStats} />

      {selectedEncounter ? (
        <EncounterPreview
          encounter={selectedEncounter}
          onClose={() => {
            setFocusedEncounter(null);
            setSelectedEncounter(null);
          }}
          onOpen={() => handleOpenDetail(selectedEncounter)}
        />
      ) : null}
    </View>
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
    configureMapboxLogger(loadedMapbox);
    loadedMapbox.setAccessToken(mapboxAccessToken ?? null);
    cachedMapbox = loadedMapbox;
  } catch {
    cachedMapbox = null;
  }

  return cachedMapbox;
}

function configureMapboxLogger(mapbox: MapboxModule) {
  if (isMapboxLoggerConfigured) {
    return;
  }

  mapbox.Logger.setLogCallback((log) => {
    const message = `${log.tag ?? ""} ${log.message ?? ""}`.toLowerCase();
    const isTileFailure = message.includes("failed to load tile");
    const isTemporaryNetworkFailure = [
      "network connection was lost",
      "network is unreachable",
      "connection reset",
      "temporarily unavailable",
      "timed out",
      "timeout"
    ].some((fragment) => message.includes(fragment));

    if (isTileFailure && isTemporaryNetworkFailure) {
      if (__DEV__) {
        console.info("Mapbox tile temporal:", log.message);
      }
      return true;
    }

    return false;
  });
  isMapboxLoggerConfigured = true;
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

function TopShade() {
  return (
    <View pointerEvents="none" style={styles.topShade}>
      <View style={styles.topShadeStrong} />
      <View style={styles.topShadeMedium} />
      <View style={styles.topShadeSoft} />
    </View>
  );
}

function StatsOverlay({
  insetsTop,
  stats
}: {
  insetsTop: number;
  stats: MapStats;
}) {
  return (
    <View
      pointerEvents="none"
      style={[styles.statsOverlay, { top: insetsTop + 10 }]}
    >
      <StatPill label="especies" value={stats.speciesCount} />
      <StatPill label="países" value={stats.countriesCount} />
      <StatPill label="avistamientos" value={stats.encountersCount} />
    </View>
  );
}

function StatPill({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statPill}>
      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.statValue}>
        {value}
      </Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.statLabel}>
        {label}
      </Text>
    </View>
  );
}

function EncounterPreview({
  encounter,
  onClose,
  onOpen
}: {
  encounter: MapEncounter;
  onClose: () => void;
  onOpen: () => void;
}) {
  const taxon = getTaxonFromRelation(encounter.taxa);
  const displayLocation = [encounter.location_name, encounter.country]
    .filter(Boolean)
    .join(", ");

  return (
    <View style={styles.previewCard}>
      <Pressable
        accessibilityLabel="Cerrar ficha"
        accessibilityRole="button"
        hitSlop={8}
        onPress={onClose}
        style={({ pressed }) => [
          styles.previewClose,
          pressed ? styles.pressed : undefined
        ]}
      >
        <Text style={styles.previewCloseText}>×</Text>
      </Pressable>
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
    bottom: 24,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    left: 14,
    padding: 14,
    position: "absolute",
    right: 14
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
    backgroundColor: "#F7F6F2",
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
    backgroundColor: "#F7F6F2",
    flex: 1,
    overflow: "hidden"
  },
  mapFailureCard: {
    backgroundColor: "rgba(255, 254, 252, 0.96)",
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
    left: 20,
    padding: 18,
    position: "absolute",
    right: 20,
    top: "38%"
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
    backgroundColor: "rgba(255, 254, 252, 0.96)",
    borderColor: "rgba(255, 255, 255, 0.86)",
    borderRadius: 14,
    borderWidth: 1,
    bottom: 16,
    flexDirection: "row",
    gap: 12,
    left: 16,
    padding: 14,
    position: "absolute",
    right: 16,
    shadowColor: "#151815",
    shadowOffset: { height: 5, width: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 14
  },
  previewClose: {
    alignItems: "center",
    height: 30,
    justifyContent: "center",
    position: "absolute",
    right: 6,
    top: 5,
    width: 30,
    zIndex: 2
  },
  previewCloseText: {
    color: "#77736E",
    fontSize: 22,
    fontWeight: "300",
    lineHeight: 24
  },
  previewText: {
    flex: 1,
    gap: 4
  },
  screen: {
    backgroundColor: "#F7F6F2",
    flex: 1
  },
  retryButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "#1D201D",
    borderRadius: 8,
    justifyContent: "center",
    marginTop: 4,
    minHeight: 40,
    paddingHorizontal: 16
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700"
  },
  statLabel: {
    color: "rgba(255, 255, 255, 0.78)",
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 13,
    textAlign: "center"
  },
  statPill: {
    alignItems: "center",
    backgroundColor: "rgba(22, 25, 22, 0.72)",
    borderColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    justifyContent: "center",
    minHeight: 58,
    paddingHorizontal: 7,
    paddingVertical: 7
  },
  statsOverlay: {
    flexDirection: "row",
    gap: 8,
    left: 14,
    position: "absolute",
    right: 14
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "700",
    lineHeight: 23,
    textAlign: "center"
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
  topShade: {
    height: 180,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0
  },
  topShadeMedium: {
    backgroundColor: "rgba(18, 24, 20, 0.12)",
    height: 55
  },
  topShadeSoft: {
    backgroundColor: "rgba(18, 24, 20, 0.05)",
    flex: 1
  },
  topShadeStrong: {
    backgroundColor: "rgba(18, 24, 20, 0.24)",
    height: 72
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    lineHeight: 26
  }
});
