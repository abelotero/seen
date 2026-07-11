import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import * as Location from "expo-location";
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
  seenScore: number;
  speciesCount: number;
};

type PendingMapRegistration = {
  coordinates: [number, number];
  country: string;
  isLoading: boolean;
  locationName: string;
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
const globeCameraPadding = {
  paddingBottom: 0,
  paddingLeft: 0,
  paddingRight: 0,
  paddingTop: 52
};
const neutralCameraPadding = {
  paddingBottom: 0,
  paddingLeft: 0,
  paddingRight: 0,
  paddingTop: 0
};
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
  const currentZoom = useRef(1.25);
  const lastClusterTap = useRef<{
    coordinates: [number, number];
    timestamp: number;
  } | null>(null);
  const lastMapLongPress = useRef(0);
  const [encounters, setEncounters] = useState<EncounterWithTaxon[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [mapLoadFailed, setMapLoadFailed] = useState(false);
  const [mapRenderKey, setMapRenderKey] = useState(0);
  const [pendingRegistration, setPendingRegistration] =
    useState<PendingMapRegistration | null>(null);
  const [showPlaceLabels, setShowPlaceLabels] = useState(false);
  const [isGlobeView, setIsGlobeView] = useState(true);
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
    const uniqueTaxa = new Map<string, number>();

    encounters.forEach((encounter) => {
      const taxonId = String(encounter.taxon_id);

      if (!uniqueTaxa.has(taxonId)) {
        const taxon = getTaxonFromRelation(encounter.taxa);
        uniqueTaxa.set(taxonId, Number(taxon?.seen_score) || 0);
      }
    });
    const countries = new Set(
      encounters
        .map((encounter) => encounter.country?.trim().toLocaleLowerCase("es"))
        .filter((country): country is string => Boolean(country))
    );

    return {
      countriesCount: countries.size,
      seenScore: Array.from(uniqueTaxa.values()).reduce(
        (total, score) => total + score,
        0
      ),
      speciesCount: uniqueTaxa.size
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
        const clusterCoordinates: [number, number] = [
          coordinates[0],
          coordinates[1]
        ];
        const previousTap = lastClusterTap.current;
        const isSecondTap = Boolean(
          previousTap &&
            Date.now() - previousTap.timestamp < 6000 &&
            coordinatesAreClose(previousTap.coordinates, clusterCoordinates)
        );

        lastClusterTap.current = isSecondTap
          ? null
          : { coordinates: clusterCoordinates, timestamp: Date.now() };
        cameraRef.current?.setCamera({
          animationDuration: 600,
          animationMode: "easeTo",
          centerCoordinate: clusterCoordinates,
          zoomLevel: isSecondTap
            ? zoomLevel
            : Math.min(zoomLevel, currentZoom.current + 2.25)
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
      lastClusterTap.current = null;
      setFocusedEncounter(null);
      setSelectedEncounter(encounter);
    }
  }

  async function handleMapLongPress(feature: {
    geometry: { coordinates: number[]; type: string };
  }) {
    if (
      feature.geometry.type !== "Point" ||
      feature.geometry.coordinates.length < 2
    ) {
      return;
    }

    const coordinates: [number, number] = [
      feature.geometry.coordinates[0],
      feature.geometry.coordinates[1]
    ];

    lastMapLongPress.current = Date.now();
    setSelectedEncounter(null);
    setPendingRegistration({
      coordinates,
      country: "",
      isLoading: true,
      locationName: "Ubicación seleccionada"
    });

    try {
      const [address] = await Location.reverseGeocodeAsync({
        latitude: coordinates[1],
        longitude: coordinates[0]
      });
      const locationName = [
        address?.city,
        address?.district,
        address?.subregion,
        address?.region,
        address?.name
      ].find((value) => Boolean(value?.trim()));

      setPendingRegistration({
        coordinates,
        country: address?.country?.trim() ?? "",
        isLoading: false,
        locationName: locationName?.trim() || "Ubicación seleccionada"
      });
    } catch {
      setPendingRegistration((current) =>
        current ? { ...current, isLoading: false } : current
      );
    }
  }

  function handleRegisterAtMapLocation() {
    if (!pendingRegistration || pendingRegistration.isLoading) {
      return;
    }

    const [longitude, latitude] = pendingRegistration.coordinates;

    navigation.navigate("Register", {
      country: pendingRegistration.country,
      latitude,
      locationName: pendingRegistration.locationName,
      longitude
    });
    setPendingRegistration(null);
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
                attributionPosition={{
                  bottom: selectedEncounter || pendingRegistration ? 148 : 8,
                  right: 8
                }}
                gestureSettings={{
                  panEnabled: true,
                  pinchPanEnabled: true,
                  pinchZoomEnabled: true,
                  pitchEnabled: true,
                  rotateEnabled: true,
                  simultaneousRotateAndPinchZoomEnabled: true
                }}
                key={mapRenderKey}
                logoEnabled
                logoPosition={{
                  bottom: selectedEncounter || pendingRegistration ? 148 : 8,
                  left: 8
                }}
                maxPitch={60}
                onDidFinishLoadingMap={handleMapLoaded}
                onMapLoadingError={handleMapLoadingError}
                onCameraChanged={(state) => {
                  currentZoom.current = state.properties.zoom;
                  const shouldShowLabels = state.properties.zoom >= 4.5;
                  const shouldUseGlobeLayout = state.properties.zoom < 3;
                  setShowPlaceLabels((current) =>
                    current === shouldShowLabels ? current : shouldShowLabels
                  );
                  setIsGlobeView((current) =>
                    current === shouldUseGlobeLayout
                      ? current
                      : shouldUseGlobeLayout
                  );
                }}
                onLongPress={handleMapLongPress}
                onPress={() => {
                  if (Date.now() - lastMapLongPress.current < 1000) {
                    return;
                  }

                  setFocusedEncounter(null);
                  setSelectedEncounter(null);
                  setPendingRegistration(null);
                }}
                pitchEnabled
                projection="globe"
                rotateEnabled
                scaleBarEnabled={false}
                scrollEnabled
                style={styles.map}
                styleURL="mapbox://styles/mapbox/standard"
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
                  padding={
                    isGlobeView ? globeCameraPadding : neutralCameraPadding
                  }
                />
                <mapbox.Atmosphere
                  style={{
                    color: "#D5DED8",
                    highColor: "#F5F3EE",
                    horizonBlend: 0.1,
                    spaceColor: "#F5F3EE",
                    starIntensity: 0
                  }}
                />
                <mapbox.StyleImport
                  config={{
                    lightPreset: "day",
                    show3dBuildings: false,
                    show3dObjects: false,
                    showPlaceLabels,
                    showPointOfInterestLabels: showPlaceLabels,
                    showRoadLabels: showPlaceLabels,
                    showTransitLabels: false,
                    theme: "faded"
                  }}
                  existing
                  id="basemap"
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
                    id="encounter-cluster-halo"
                    style={{
                      circleBlur: 0.45,
                      circleColor: "rgba(31, 34, 31, 0.24)",
                      circleRadius: 28
                    }}
                  />
                  <mapbox.CircleLayer
                    filter={["has", "point_count"]}
                    id="encounter-clusters"
                    style={{
                      circleBlur: 0.04,
                      circleColor: "rgba(32, 34, 31, 0.92)",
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
                    id="encounter-pin-halos"
                    style={{
                      circleBlur: 0.45,
                      circleColor: "rgba(32, 34, 31, 0.28)",
                      circleRadius: 15
                    }}
                  />
                  <mapbox.CircleLayer
                    filter={["!", ["has", "point_count"]]}
                    id="encounter-pins"
                    style={{
                      circleColor: "#20221F",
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
                      circleBlur: 0.12,
                      circleColor: "rgba(79, 103, 72, 0.24)",
                      circleRadius: 16,
                      circleStrokeColor: "#74856D",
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

      {pendingRegistration ? (
        <MapRegistrationCard
          location={pendingRegistration}
          onClose={() => setPendingRegistration(null)}
          onRegister={handleRegisterAtMapLocation}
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
  return <View pointerEvents="none" style={styles.topShade} />;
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
      <StatPill label="Seen Score" value={stats.seenScore} />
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
    <Pressable
      accessibilityHint="Abre el detalle del avistamiento"
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [
        styles.previewCard,
        pressed ? styles.previewCardPressed : undefined
      ]}
    >
      <Pressable
        accessibilityLabel="Cerrar ficha"
        accessibilityRole="button"
        hitSlop={8}
        onPress={(event) => {
          event.stopPropagation();
          onClose();
        }}
        style={({ pressed }) => [
          styles.previewClose,
          pressed ? styles.pressed : undefined
        ]}
      >
        <Text style={styles.previewCloseText}>×</Text>
      </Pressable>
      <TaxonImage
        size="medium"
        taxon={taxon}
        taxonId={encounter.taxon_id}
      />
      <View style={styles.previewText}>
        <Text numberOfLines={2} style={styles.name}>
          {getTaxonDisplayName(taxon, encounter.taxon_id)}
        </Text>
        {taxon?.scientific_name ? (
          <Text numberOfLines={1} style={styles.scientificName}>
            {taxon.scientific_name}
          </Text>
        ) : null}
        {displayLocation ? (
          <Text numberOfLines={1} style={styles.place}>
            {displayLocation}
          </Text>
        ) : null}
        <Text style={styles.previewDate}>
          {encounter.date_seen ?? "Sin fecha"}
        </Text>
      </View>
    </Pressable>
  );
}

function MapRegistrationCard({
  location,
  onClose,
  onRegister
}: {
  location: PendingMapRegistration;
  onClose: () => void;
  onRegister: () => void;
}) {
  const locationLabel = [location.locationName, location.country]
    .filter(Boolean)
    .join(", ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: location.isLoading }}
      disabled={location.isLoading}
      onPress={onRegister}
      style={({ pressed }) => [
        styles.mapRegistrationCard,
        pressed ? styles.previewCardPressed : undefined
      ]}
    >
      <Pressable
        accessibilityLabel="Cerrar"
        accessibilityRole="button"
        hitSlop={8}
        onPress={(event) => {
          event.stopPropagation();
          onClose();
        }}
        style={styles.previewClose}
      >
        <Text style={styles.previewCloseText}>×</Text>
      </Pressable>
      <View style={styles.mapRegistrationMarker}>
        <View style={styles.mapRegistrationMarkerCenter} />
      </View>
      <View style={styles.mapRegistrationText}>
        <Text style={styles.mapRegistrationTitle}>
          Registrar nuevo avistamiento
        </Text>
        <Text numberOfLines={2} style={styles.mapRegistrationLocation}>
          {location.isLoading ? "Buscando ciudad y país..." : locationLabel}
        </Text>
      </View>
    </Pressable>
  );
}

function coordinatesAreClose(
  first: [number, number],
  second: [number, number]
) {
  return (
    Math.abs(first[0] - second[0]) < 8 &&
    Math.abs(first[1] - second[1]) < 8
  );
}

function pluralize(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

const styles = StyleSheet.create({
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
    backgroundColor: "#F5F3EE",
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
    backgroundColor: "#F5F3EE",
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
  mapRegistrationCard: {
    alignItems: "center",
    backgroundColor: "rgba(250, 249, 246, 0.98)",
    borderColor: "rgba(255, 255, 255, 0.92)",
    borderRadius: 22,
    borderWidth: 1,
    bottom: 14,
    flexDirection: "row",
    gap: 14,
    left: 14,
    minHeight: 104,
    padding: 16,
    position: "absolute",
    right: 14,
    shadowColor: "#151815",
    shadowOffset: { height: 7, width: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 18
  },
  mapRegistrationLocation: {
    color: "#777872",
    fontSize: 13,
    lineHeight: 18
  },
  mapRegistrationMarker: {
    alignItems: "center",
    backgroundColor: "#20221F",
    borderColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 2,
    height: 48,
    justifyContent: "center",
    width: 48
  },
  mapRegistrationMarkerCenter: {
    backgroundColor: "#FFFFFF",
    borderRadius: 4,
    height: 8,
    width: 8
  },
  mapRegistrationText: {
    flex: 1,
    gap: 5,
    minWidth: 0,
    paddingRight: 22
  },
  mapRegistrationTitle: {
    color: "#20221F",
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 22
  },
  name: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 21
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
    color: "#4F6748",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 17
  },
  pressed: {
    opacity: 0.78
  },
  previewCard: {
    alignItems: "center",
    backgroundColor: "rgba(250, 249, 246, 0.98)",
    borderColor: "rgba(255, 255, 255, 0.92)",
    borderRadius: 22,
    borderWidth: 1,
    bottom: 14,
    flexDirection: "row",
    gap: 14,
    left: 14,
    minHeight: 122,
    padding: 13,
    position: "absolute",
    right: 14,
    shadowColor: "#151815",
    shadowOffset: { height: 7, width: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 18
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
  previewCardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.995 }]
  },
  previewText: {
    flex: 1,
    gap: 3,
    minWidth: 0,
    paddingRight: 20
  },
  previewDate: {
    color: "#777872",
    fontSize: 12,
    lineHeight: 16
  },
  screen: {
    backgroundColor: "#F5F3EE",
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
    color: "rgba(255, 255, 255, 0.72)",
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 13,
    textAlign: "center"
  },
  statPill: {
    alignItems: "center",
    backgroundColor: "rgba(32, 34, 31, 0.38)",
    borderColor: "rgba(255, 255, 255, 0.34)",
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    justifyContent: "center",
    minHeight: 62,
    paddingHorizontal: 8,
    paddingVertical: 8,
    shadowColor: "#1C1D1A",
    shadowOffset: { height: 5, width: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 14
  },
  statsOverlay: {
    flexDirection: "row",
    gap: 9,
    left: 14,
    position: "absolute",
    right: 14
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "700",
    lineHeight: 25,
    textAlign: "center"
  },
  scientificName: {
    color: "#777872",
    fontSize: 13,
    fontStyle: "italic",
    lineHeight: 17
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
    backgroundColor: "rgba(245, 243, 238, 0.34)",
    height: 92,
    left: 0,
    position: "absolute",
    right: 0,
    shadowColor: "#F5F3EE",
    shadowOffset: { height: 28, width: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 32,
    top: 0
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    lineHeight: 26
  }
});
