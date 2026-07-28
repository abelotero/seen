import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import * as Location from "expo-location";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View
} from "react-native";
import type { DimensionValue } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AchievementCard } from "../components/AchievementCard";
import { DateField } from "../components/DateField";
import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import { ENABLE_CURRENT_LOCATION_CAPTURE } from "../config/features";
import {
  diffAchievementIds,
  fetchUserAchievementIds,
  fetchUserAchievementsByIds,
  RecentUserAchievement
} from "../lib/achievements";
import {
  formatDateForSupabase,
  isDateSeenAfterLocalToday,
  isValidDateSeen
} from "../lib/date";
import {
  fetchTaxaSearchData,
  normalizeSearchText,
  searchTaxaLocally
} from "../lib/searchTaxa";
import { supabase } from "../lib/supabase";
import { getTaxonDisplayName, taxonBaseSelect } from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { CollectionTaxon, Taxon, WildlifeCollection } from "../types/database";
import { colors, sharedStyles } from "./styles";

const today = () => formatDateForSupabase(new Date());

type Props = BottomTabScreenProps<RootTabParamList, "Register">;
type FlowStep = 1 | 2 | 3;

type UpdatedCollection = {
  collectionId: string;
  completedSlots: number;
  name: string;
  progressRatio: number;
  totalSlots: number;
};

type SavedEncounter = {
  collections: UpdatedCollection[];
  country: string;
  dateSeen: string;
  hasLocation: boolean;
  isNewSpecies: boolean;
  locationName: string;
  encounterId: string;
  coordinates: Coordinates | null;
  taxon: Taxon;
};

type Coordinates = {
  latitude: number;
  longitude: number;
};

type CollectionMembership = Pick<
  CollectionTaxon,
  "collection_id" | "slot_key" | "taxon_id"
>;

export function RegisterScreen({ navigation, route }: Props) {
  const [step, setStep] = useState<FlowStep>(1);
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
  const [achievementSnapshotBefore, setAchievementSnapshotBefore] = useState<
    string[]
  >([]);
  const [newlyUnlockedAchievements, setNewlyUnlockedAchievements] = useState<
    RecentUserAchievement[]
  >([]);
  const [isCheckingAchievements, setIsCheckingAchievements] = useState(false);
  const [isUnlockCelebrationVisible, setIsUnlockCelebrationVisible] =
    useState(false);
  const [activeAchievementIndex, setActiveAchievementIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [achievementShareError, setAchievementShareError] = useState<
    string | null
  >(null);
  const [achievementCollectorName, setAchievementCollectorName] =
    useState("Seen");
  const operationSequenceRef = useRef(0);
  const isMountedRef = useRef(true);
  const isScreenFocusedRef = useRef(false);

  const normalizedQuery = useMemo(() => query.trim(), [query]);
  const displayedResults = useMemo(() => {
    if (
      selectedTaxon &&
      !results.some(
        (taxon) => String(taxon.taxon_id) === String(selectedTaxon.taxon_id)
      )
    ) {
      return [selectedTaxon, ...results];
    }

    return results;
  }, [results, selectedTaxon]);
  const canSubmit = Boolean(
    selectedTaxon &&
      locationName.trim() &&
      country.trim() &&
      isValidDateSeen(dateSeen) &&
      !isSaving
  );

  useEffect(() => {
    isMountedRef.current = true;

    void AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => setReduceMotion(false));

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion
    );

    return () => {
      isMountedRef.current = false;
      operationSequenceRef.current += 1;
      subscription.remove();
    };
  }, []);

  const searchTaxa = useCallback(async (searchTerm: string) => {
    const safeTerm = searchTerm.replace(/[,%()]/g, " ").trim();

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
      safeTerm.length === 0
        ? data.taxa
        : safeTerm.length === 1
          ? filterTaxaBySingleCharacter(data.taxa, data.aliases, safeTerm)
          : searchTaxaLocally({
            aliases: data.aliases,
            query: safeTerm,
            taxa: data.taxa
          })
    );
    setIsSearching(false);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void searchTaxa(normalizedQuery);
    }, 250);

    return () => clearTimeout(timeout);
  }, [normalizedQuery, searchTaxa]);

  useFocusEffect(
    useCallback(() => {
      isScreenFocusedRef.current = true;
      logAchievementUnlock("register focused");
      void searchTaxa("");

      return () => {
        logAchievementUnlock("clearing celebration: register blurred");
        isScreenFocusedRef.current = false;
        operationSequenceRef.current += 1;
        setAchievementSnapshotBefore([]);
        setNewlyUnlockedAchievements([]);
        setIsCheckingAchievements(false);
        setIsUnlockCelebrationVisible(false);
        setActiveAchievementIndex(0);
        setAchievementShareError(null);
      };
    }, [searchTaxa])
  );

  useEffect(() => {
    if (!route.params?.taxonId) {
      setOriginTaxonId(null);
    }
  }, [route.params?.taxonId]);

  useEffect(() => {
    const latitude = route.params?.latitude;
    const longitude = route.params?.longitude;

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return;
    }

    setStep(1);
    setQuery("");
    setResults([]);
    setSelectedTaxon(null);
    setSavedEncounter(null);
    setOriginTaxonId(null);
    setErrorMessage(null);
    setLocationStatus("Ubicación añadida desde el mapa");
    setLocationName(route.params?.locationName?.trim() ?? "");
    setCountry(route.params?.country?.trim() ?? "");
    setCoordinates({ latitude: Number(latitude), longitude: Number(longitude) });
    void searchTaxa("");
    navigation.setParams({
      country: undefined,
      latitude: undefined,
      locationName: undefined,
      longitude: undefined,
      taxonId: undefined
    });
  }, [
    navigation,
    route.params?.country,
    route.params?.latitude,
    route.params?.locationName,
    route.params?.longitude,
    searchTaxa
  ]);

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

    void loadSelectedTaxon();

    return () => {
      isActive = false;
    };
  }, [route.params?.taxonId, selectedTaxon?.taxon_id]);

  function handleSelectTaxon(taxon: Taxon) {
    setSelectedTaxon(taxon);
    setQuery("");
    setSavedEncounter(null);
    setErrorMessage(null);
    setStep(2);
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

  function resetAchievementUnlockState(cancelOperation = true) {
    logAchievementUnlock("clearing celebration", {
      cancelOperation,
      operationId: operationSequenceRef.current
    });

    if (cancelOperation) {
      operationSequenceRef.current += 1;
    }

    setAchievementSnapshotBefore([]);
    setNewlyUnlockedAchievements([]);
    setIsCheckingAchievements(false);
    setIsUnlockCelebrationVisible(false);
    setActiveAchievementIndex(0);
    setAchievementShareError(null);
  }

  function isCurrentOperation(operationId: number) {
    return (
      isMountedRef.current &&
      isScreenFocusedRef.current &&
      operationSequenceRef.current === operationId
    );
  }

  async function checkForNewAchievements(
    userId: string,
    snapshotBefore: string[],
    operationId: number
  ) {
    if (!isCurrentOperation(operationId)) {
      return;
    }

    setIsCheckingAchievements(true);
    let lastError: unknown = null;
    const retryDelays = [0, 250, 500];

    for (let attemptIndex = 0; attemptIndex < retryDelays.length; attemptIndex += 1) {
      const delay = retryDelays[attemptIndex];

      if (delay > 0) {
        await wait(delay);
      }

      if (!isCurrentOperation(operationId)) {
        logAchievementUnlock("post-save check cancelled", {
          attempt: attemptIndex + 1,
          operationId
        });
        return;
      }

      const afterResponse = await fetchUserAchievementIds(userId);

      if (afterResponse.error || !afterResponse.data) {
        lastError = afterResponse.error;
        logAchievementUnlock("post-save achievement query failed", {
          attempt: attemptIndex + 1,
          operationId
        });
        continue;
      }

      const newAchievementIds = diffAchievementIds(
        snapshotBefore,
        afterResponse.data
      );

      logAchievementUnlock("post-save achievement snapshot", {
        afterIds: afterResponse.data,
        attempt: attemptIndex + 1,
        difference: newAchievementIds,
        operationId
      });

      if (newAchievementIds.length === 0) {
        continue;
      }

      const unlockedResponse = await fetchUserAchievementsByIds(
        userId,
        newAchievementIds
      );

      if (!isCurrentOperation(operationId)) {
        return;
      }

      if (unlockedResponse.error || !unlockedResponse.data) {
        lastError = unlockedResponse.error;
        logAchievementUnlock("new achievement detail query failed", {
          achievementIds: newAchievementIds,
          attempt: attemptIndex + 1,
          operationId
        });
        continue;
      }

      logAchievementUnlock("new achievement details loaded", {
        count: unlockedResponse.data.length,
        operationId
      });

      if (unlockedResponse.data.length === 0) {
        continue;
      }

      setNewlyUnlockedAchievements(unlockedResponse.data);
      logAchievementUnlock("newlyUnlockedAchievements set", {
        count: unlockedResponse.data.length,
        operationId
      });
      setActiveAchievementIndex(0);
      setAchievementShareError(null);
      setIsUnlockCelebrationVisible(unlockedResponse.data.length > 0);
      logAchievementUnlock("isUnlockCelebrationVisible set", {
        operationId,
        visible: unlockedResponse.data.length > 0
      });
      setIsCheckingAchievements(false);
      return;
    }

    if (__DEV__ && lastError) {
      console.warn(
        "El avistamiento se guardó, pero no se pudieron consultar los logros.",
        lastError
      );
    }

    if (isCurrentOperation(operationId)) {
      setAchievementSnapshotBefore([]);
      setIsCheckingAchievements(false);
    }
  }

  function handleBack() {
    if (step === 2) {
      setErrorMessage(null);
      setStep(1);
      return;
    }

    if (step === 3) {
      resetAchievementUnlockState();

      if (savedEncounter) {
        setSelectedTaxon(savedEncounter.taxon);
        setLocationName(savedEncounter.locationName);
        setCountry(savedEncounter.country);
        setDateSeen(savedEncounter.dateSeen);
        setCoordinates(savedEncounter.coordinates);
        setErrorMessage(null);
        setStep(2);
      }
    }
  }

  function handleClose() {
    const returnTaxonId = originTaxonId;

    navigation.setParams({ taxonId: undefined });
    setOriginTaxonId(null);
    resetForm();
    resetAchievementUnlockState();
    setErrorMessage(null);
    setSavedEncounter(null);
    setStep(1);

    if (returnTaxonId) {
      navigation.navigate("SpeciesDetail", { taxonId: returnTaxonId });
    } else {
      navigation.navigate("Map");
    }
  }

  function handleRegisterAnother() {
    navigation.setParams({ taxonId: undefined });
    setOriginTaxonId(null);
    resetForm();
    void searchTaxa("");
    resetAchievementUnlockState();
    setErrorMessage(null);
    setSavedEncounter(null);
    setStep(1);
  }

  function handleChangeLocationName(value: string) {
    setLocationName(value);
    setCoordinates(null);
    setLocationStatus(null);
  }

  function handleChangeCountry(value: string) {
    setCountry(value);
    setCoordinates(null);
    setLocationStatus(null);
  }

  function handleViewMap() {
    if (!savedEncounter?.hasLocation) {
      Alert.alert(
        "Sin ubicación en el mapa",
        "Este avistamiento no tiene coordenadas y no puede mostrarse como pin."
      );
      return;
    }

    const focusEncounterId = savedEncounter.encounterId;
    resetAchievementUnlockState();
    navigation.setParams({ taxonId: undefined });
    setOriginTaxonId(null);
    resetForm();
    setSavedEncounter(null);
    setStep(1);
    navigation.navigate("Map", { focusEncounterId });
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
        // Coordinates remain valid when reverse geocoding is unavailable.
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

    if (!selectedTaxon) {
      setErrorMessage("Selecciona una especie.");
      setStep(1);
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

    if (isDateSeenAfterLocalToday(dateSeen)) {
      setErrorMessage("La fecha no puede ser posterior a hoy.");
      return;
    }

    setIsSaving(true);
    const operationId = operationSequenceRef.current + 1;
    operationSequenceRef.current = operationId;
    resetAchievementUnlockState(false);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setIsSaving(false);
      return;
    }

    logAchievementUnlock("achievement operation started", {
      operationId,
      userId: user.id
    });
    setAchievementCollectorName(resolveCollectorName(user));

    const achievementSnapshotResponse = await fetchUserAchievementIds(user.id);
    const achievementSnapshot = achievementSnapshotResponse.data;

    if (achievementSnapshotResponse.error || !achievementSnapshot) {
      if (__DEV__) {
        console.warn(
          "No se pudo capturar el estado previo de logros.",
          achievementSnapshotResponse.error
        );
      }
    } else if (isCurrentOperation(operationId)) {
      logAchievementUnlock("pre-save achievement snapshot", {
        beforeIds: achievementSnapshot,
        operationId
      });
      setAchievementSnapshotBefore(achievementSnapshot);
    }

    const trimmedLocationName = locationName.trim();
    const trimmedCountry = country.trim();
    const trimmedDateSeen = dateSeen.trim();
    const savedTaxon = selectedTaxon;
    let resolvedCoordinates = coordinates;

    if (!resolvedCoordinates) {
      try {
        const [geocodedLocation] = await Location.geocodeAsync(
          `${trimmedLocationName}, ${trimmedCountry}`
        );

        if (
          geocodedLocation &&
          Number.isFinite(geocodedLocation.latitude) &&
          Number.isFinite(geocodedLocation.longitude)
        ) {
          resolvedCoordinates = {
            latitude: geocodedLocation.latitude,
            longitude: geocodedLocation.longitude
          };
          setCoordinates(resolvedCoordinates);
        }
      } catch {
        // The encounter can still be saved without a map pin.
      }
    }

    const payload = {
      country: trimmedCountry,
      date_seen: trimmedDateSeen,
      encounter_type: "wild",
      latitude: resolvedCoordinates?.latitude ?? null,
      location_name: trimmedLocationName,
      longitude: resolvedCoordinates?.longitude ?? null,
      place_id: null,
      taxon_id: savedTaxon.taxon_id,
      user_id: user.id
    };

    const editingEncounterId = savedEncounter?.encounterId ?? null;
    const { data: previousEncounters, error: previousError } = editingEncounterId
      ? { data: [], error: null }
      : await supabase
          .from("encounters")
          .select("taxon_id")
          .eq("user_id", user.id)
          .eq("taxon_id", savedTaxon.taxon_id)
          .limit(1);

    if (previousError) {
      setErrorMessage(previousError.message);
      setIsSaving(false);
      return;
    }

    const isNewSpecies = editingEncounterId
      ? Boolean(savedEncounter?.isNewSpecies)
      : (previousEncounters ?? []).length === 0;
    const encounterResponse = editingEncounterId
      ? await supabase
          .from("encounters")
          .update(payload)
          .eq("encounter_id", editingEncounterId)
          .eq("user_id", user.id)
          .select("encounter_id, latitude, longitude")
          .single()
      : await supabase
          .from("encounters")
          .insert(payload)
          .select("encounter_id, latitude, longitude")
          .single();
    const { data: insertedEncounter, error } = encounterResponse;

    if (error || !insertedEncounter?.encounter_id) {
      setErrorMessage(error?.message ?? "No se pudo recuperar el avistamiento.");
      setIsSaving(false);
      return;
    }

    logAchievementUnlock("encounter save completed", {
      encounterId: String(insertedEncounter.encounter_id),
      operation: editingEncounterId ? "update" : "insert",
      operationId
    });

    const updatedCollections = await fetchUpdatedCollections(
      user.id,
      savedTaxon.taxon_id
    );

    setSavedEncounter({
      collections: updatedCollections,
      coordinates: resolvedCoordinates,
      country: trimmedCountry,
      dateSeen: trimmedDateSeen,
      hasLocation: Boolean(resolvedCoordinates),
      encounterId: String(insertedEncounter.encounter_id),
      isNewSpecies,
      locationName: trimmedLocationName,
      taxon: savedTaxon
    });
    setStep(3);
    logAchievementUnlock("confirmation step activated", {
      encounterId: String(insertedEncounter.encounter_id),
      operationId
    });
    setIsSaving(false);

    if (achievementSnapshot) {
      void checkForNewAchievements(
        user.id,
        achievementSnapshot,
        operationId
      );
    }
  }

  function handleContinueAfterUnlock() {
    logAchievementUnlock("clearing celebration: continue");
    setIsUnlockCelebrationVisible(false);
    setNewlyUnlockedAchievements([]);
    setAchievementSnapshotBefore([]);
    setActiveAchievementIndex(0);
    setAchievementShareError(null);
  }

  async function handleShareUnlockedAchievement() {
    const achievement = newlyUnlockedAchievements[activeAchievementIndex];

    if (!achievement) {
      return;
    }

    setAchievementShareError(null);

    try {
      await Share.share({ message: achievement.shareText });
    } catch {
      setAchievementShareError("No se pudo compartir el logro.");
    }
  }

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={styles.screen}>
      <FlowHeader
        onBack={step > 1 ? handleBack : undefined}
        onClose={handleClose}
        step={step}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        {step === 1 ? (
          <SpeciesStep
              errorMessage={errorMessage}
              isLoading={isLoadingSelectedTaxon || isSearching}
              onChangeQuery={setQuery}
              onSelectTaxon={handleSelectTaxon}
              query={query}
              results={displayedResults}
              selectedTaxon={selectedTaxon}
          />
        ) : (
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          >
          {step === 2 && selectedTaxon ? (
            <DetailsStep
              canSubmit={canSubmit}
              country={country}
              dateSeen={dateSeen}
              errorMessage={errorMessage}
              isLocating={isLocating}
              isEditing={Boolean(savedEncounter)}
              isSaving={isSaving}
              locationName={locationName}
              locationStatus={locationStatus}
              onChangeCountry={handleChangeCountry}
              onChangeDate={setDateSeen}
              onChangeLocation={handleChangeLocationName}
              onSave={handleSave}
              onUseCurrentLocation={handleUseCurrentLocation}
              taxon={selectedTaxon}
            />
          ) : null}

          {step === 3 && savedEncounter ? (
            <SuccessStep
              encounter={savedEncounter}
              onRegisterAnother={handleRegisterAnother}
              onViewMap={handleViewMap}
            />
          ) : null}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      <AchievementUnlockCelebration
        achievements={newlyUnlockedAchievements}
        activeIndex={activeAchievementIndex}
        collectorName={achievementCollectorName}
        isChecking={isCheckingAchievements}
        isVisible={isUnlockCelebrationVisible}
        onActiveIndexChange={setActiveAchievementIndex}
        onContinue={handleContinueAfterUnlock}
        onShare={() => void handleShareUnlockedAchievement()}
        reduceMotion={reduceMotion}
        shareError={achievementShareError}
      />
    </SafeAreaView>
  );
}

function AchievementUnlockCelebration({
  achievements,
  activeIndex,
  collectorName,
  isChecking,
  isVisible,
  onActiveIndexChange,
  onContinue,
  onShare,
  reduceMotion,
  shareError
}: {
  achievements: RecentUserAchievement[];
  activeIndex: number;
  collectorName: string;
  isChecking: boolean;
  isVisible: boolean;
  onActiveIndexChange: (index: number) => void;
  onContinue: () => void;
  onShare: () => void;
  reduceMotion: boolean;
  shareError: string | null;
}) {
  const { width: viewportWidth } = useWindowDimensions();
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentScale = useRef(new Animated.Value(0.96)).current;
  const contentTranslateY = useRef(new Animated.Value(18)).current;
  const cardWidth = Math.min(340, viewportWidth - 64);
  const cardSideInset = Math.max((viewportWidth - cardWidth) / 2, 24);
  const snapInterval = cardWidth + 12;
  const activeAchievement = achievements[activeIndex];

  useEffect(() => {
    if (!isVisible) {
      return;
    }

    backdropOpacity.setValue(reduceMotion ? 1 : 0);
    contentOpacity.setValue(reduceMotion ? 1 : 0);
    contentScale.setValue(reduceMotion ? 1 : 0.96);
    contentTranslateY.setValue(reduceMotion ? 0 : 18);

    if (reduceMotion) {
      return;
    }

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        duration: 280,
        easing: Easing.out(Easing.quad),
        toValue: 1,
        useNativeDriver: true
      }),
      Animated.timing(contentOpacity, {
        duration: 480,
        easing: Easing.out(Easing.cubic),
        toValue: 1,
        useNativeDriver: true
      }),
      Animated.timing(contentScale, {
        duration: 520,
        easing: Easing.out(Easing.cubic),
        toValue: 1,
        useNativeDriver: true
      }),
      Animated.timing(contentTranslateY, {
        duration: 520,
        easing: Easing.out(Easing.cubic),
        toValue: 0,
        useNativeDriver: true
      })
    ]).start();
  }, [
    backdropOpacity,
    contentOpacity,
    contentScale,
    contentTranslateY,
    isVisible,
    reduceMotion
  ]);

  useEffect(() => {
    if (!isVisible || !activeAchievement) {
      return;
    }

    logAchievementUnlock("unlock modal presented", {
      achievementId: activeAchievement.achievementId,
      count: achievements.length
    });
    AccessibilityInfo.announceForAccessibility(
      `Logro desbloqueado: ${activeAchievement.title}`
    );
  }, [achievements.length, activeAchievement, isVisible]);

  if (!activeAchievement) {
    return null;
  }

  return (
    <Modal
      animationType="none"
      onRequestClose={onContinue}
      statusBarTranslucent
      transparent
      visible={isVisible}
    >
      <Animated.View
        accessibilityState={{ busy: isChecking }}
        accessibilityViewIsModal
        style={[
          styles.unlockBackdrop,
          { opacity: backdropOpacity }
        ]}
      >
        <SafeAreaView style={styles.unlockSafeArea}>
          <Animated.View
            style={[
              styles.unlockContent,
              {
                opacity: contentOpacity,
                transform: [
                  { scale: contentScale },
                  { translateY: contentTranslateY }
                ]
              }
            ]}
          >
            <View style={styles.unlockHeading}>
              <Text style={styles.unlockEyebrow}>Logro desbloqueado</Text>
              <Text numberOfLines={2} style={styles.unlockTitle}>
                {activeAchievement.title}
              </Text>
              {achievements.length > 1 ? (
                <Text style={styles.unlockCount}>
                  {activeIndex + 1} de {achievements.length}
                </Text>
              ) : null}
            </View>

            <ScrollView
              contentContainerStyle={[
                styles.unlockCarouselContent,
                {
                  paddingLeft: cardSideInset,
                  paddingRight: cardSideInset + 24
                }
              ]}
              decelerationRate="fast"
              horizontal
              onScroll={(event) => {
                const nextIndex = Math.round(
                  event.nativeEvent.contentOffset.x / snapInterval
                );

                onActiveIndexChange(
                  Math.max(0, Math.min(nextIndex, achievements.length - 1))
                );
              }}
              scrollEventThrottle={16}
              showsHorizontalScrollIndicator={false}
              snapToAlignment="start"
              snapToInterval={snapInterval}
              style={styles.unlockCarousel}
            >
              {achievements.map((achievement) => (
                <View
                  key={achievement.userAchievementId}
                  style={{ width: cardWidth }}
                >
                  <AchievementCard
                    achievement={achievement}
                    collectorName={collectorName}
                    mode="unlock"
                  />
                </View>
              ))}
            </ScrollView>

            {achievements.length > 1 ? (
              <View
                accessibilityLabel={`Logro ${activeIndex + 1} de ${achievements.length}`}
                style={styles.unlockPagination}
              >
                {achievements.map((achievement, index) => (
                  <View
                    key={achievement.userAchievementId}
                    style={[
                      styles.unlockPaginationSegment,
                      index === activeIndex
                        ? styles.unlockPaginationSegmentActive
                        : undefined
                    ]}
                  />
                ))}
              </View>
            ) : null}

            {shareError ? (
              <Text accessibilityRole="alert" style={styles.unlockShareError}>
                {shareError}
              </Text>
            ) : null}

            <View style={[styles.unlockActions, { width: cardWidth }]}>
              <Pressable
                accessibilityLabel={`Compartir logro ${activeAchievement.title}`}
                accessibilityRole="button"
                onPress={onShare}
                style={({ pressed }) => [
                  styles.unlockShareButton,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.unlockShareButtonText}>Compartir logro</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="Continuar después del logro desbloqueado"
                accessibilityRole="button"
                onPress={onContinue}
                style={({ pressed }) => [
                  styles.unlockContinueButton,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.unlockContinueButtonText}>Continuar</Text>
              </Pressable>
            </View>
          </Animated.View>
        </SafeAreaView>
      </Animated.View>
    </Modal>
  );
}

function FlowHeader({
  onBack,
  onClose,
  step
}: {
  onBack?: () => void;
  onClose: () => void;
  step: FlowStep;
}) {
  return (
    <View style={styles.flowHeader}>
      <View style={styles.headerActionSlot}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            onPress={onBack}
            style={({ pressed }) => [
              styles.backButton,
              pressed ? styles.pressed : undefined
            ]}
          >
            <Text style={styles.backArrow}>←</Text>
            <Text style={styles.backText}>Atrás</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.stepIndicator}>
        {[1, 2, 3].map((item) => (
          <View
            key={item}
            style={[
              styles.stepBar,
              item < step ? styles.stepBarComplete : undefined,
              item === step ? styles.stepBarActive : undefined
            ]}
          />
        ))}
      </View>

      <View style={[styles.headerActionSlot, styles.closeSlot]}>
        <Pressable
          accessibilityLabel="Cerrar registro"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onClose}
          style={({ pressed }) => [
            styles.closeButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.closeText}>×</Text>
        </Pressable>
      </View>
    </View>
  );
}

function SpeciesStep({
  errorMessage,
  isLoading,
  onChangeQuery,
  onSelectTaxon,
  query,
  results,
  selectedTaxon
}: {
  errorMessage: string | null;
  isLoading: boolean;
  onChangeQuery: (value: string) => void;
  onSelectTaxon: (taxon: Taxon) => void;
  query: string;
  results: Taxon[];
  selectedTaxon: Taxon | null;
}) {
  const listData: Array<Taxon | null> = [null, ...results];

  return (
    <FlatList
      contentContainerStyle={styles.speciesListContent}
      data={listData}
      initialNumToRender={10}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      keyExtractor={(item, index) =>
        item ? String(item.taxon_id) : `search-${index}`
      }
      ListFooterComponent={
        results.length === 0 && !isLoading ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>
              {query.trim()
                ? "No se encontraron especies."
                : "No hay especies disponibles."}
            </Text>
          </View>
        ) : null
      }
      ListHeaderComponent={
        <View style={[styles.intro, styles.speciesIntro]}>
          <Text style={styles.title}>Registrar avistamiento</Text>
          <Text style={styles.subtitle}>Elige la especie que viste.</Text>
        </View>
      }
      maxToRenderPerBatch={12}
      renderItem={({ item: taxon }) => {
        if (!taxon) {
          return (
            <View style={styles.stickySearchWrap}>
              <View style={styles.searchField}>
                <TextInput
                  autoCapitalize="none"
                  clearButtonMode="while-editing"
                  onChangeText={onChangeQuery}
                  placeholder="Buscar especie o grupo"
                  placeholderTextColor="#999690"
                  returnKeyType="search"
                  style={styles.searchInput}
                  value={query}
                />
                {isLoading ? <ActivityIndicator color={colors.accent} /> : null}
              </View>
              {errorMessage ? (
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {errorMessage}
                </Text>
              ) : null}
            </View>
          );
        }
            const isSelected =
              String(selectedTaxon?.taxon_id) === String(taxon.taxon_id);

            return (
              <Pressable
                accessibilityRole="button"
                key={String(taxon.taxon_id)}
                onPress={() => onSelectTaxon(taxon)}
                style={({ pressed }) => [
                  styles.taxonCard,
                  isSelected ? styles.taxonCardSelected : undefined,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <TaxonImage taxon={taxon} taxonId={taxon.taxon_id} />
                <View style={styles.taxonCardText}>
                  <Text numberOfLines={2} style={styles.taxonName}>
                    {getTaxonDisplayName(taxon, taxon.taxon_id)}
                  </Text>
                  <TaxonDifficultyMeta taxon={taxon} />
                </View>
                <View style={styles.selectionColumn}>
                  <Text style={styles.compactScore}>+{taxon.seen_score ?? 0}</Text>
                  <Text style={styles.compactScoreLabel}>Seen Score</Text>
                  <View
                    style={[
                      styles.radio,
                      isSelected ? styles.radioSelected : undefined
                    ]}
                  >
                    {isSelected ? <View style={styles.radioDot} /> : null}
                  </View>
                </View>
              </Pressable>
            );
      }}
      stickyHeaderIndices={[1]}
      windowSize={7}
    />
  );
}

function DetailsStep({
  canSubmit,
  country,
  dateSeen,
  errorMessage,
  isLocating,
  isEditing,
  isSaving,
  locationName,
  locationStatus,
  onChangeCountry,
  onChangeDate,
  onChangeLocation,
  onSave,
  onUseCurrentLocation,
  taxon
}: {
  canSubmit: boolean;
  country: string;
  dateSeen: string;
  errorMessage: string | null;
  isLocating: boolean;
  isEditing: boolean;
  isSaving: boolean;
  locationName: string;
  locationStatus: string | null;
  onChangeCountry: (value: string) => void;
  onChangeDate: (value: string) => void;
  onChangeLocation: (value: string) => void;
  onSave: () => void;
  onUseCurrentLocation: () => void;
  taxon: Taxon;
}) {
  return (
    <View style={styles.stepContent}>
      <View style={styles.intro}>
        <Text style={styles.title}>Lugar y fecha</Text>
        <Text style={styles.subtitle}>
          Confirma los detalles del avistamiento.
        </Text>
      </View>

      <SelectedTaxonCard taxon={taxon} />

      <View style={styles.form}>
        <PillField
          label="Lugar"
          onChangeText={onChangeLocation}
          placeholder="Ej. Maldivas"
          value={locationName}
        />
        <PillField
          label="País"
          onChangeText={onChangeCountry}
          placeholder="Ej. Maldivas"
          value={country}
        />
        <DateField
          label="Fecha"
          onChange={onChangeDate}
          value={dateSeen}
          variant="pill"
        />

        {ENABLE_CURRENT_LOCATION_CAPTURE ? (
          <View style={styles.locationActions}>
            <Pressable
              accessibilityRole="button"
              disabled={isLocating}
              onPress={onUseCurrentLocation}
              style={({ pressed }) => [
                styles.locationButton,
                pressed || isLocating ? styles.pressed : undefined
              ]}
            >
              <Text style={styles.locationButtonText}>
                {isLocating ? "Obteniendo ubicación..." : "Usar ubicación actual"}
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
        accessibilityState={{ disabled: !canSubmit }}
        disabled={!canSubmit}
        onPress={onSave}
        style={({ pressed }) => [
          styles.primaryButton,
          !canSubmit ? styles.primaryButtonDisabled : undefined,
          pressed ? styles.pressed : undefined
        ]}
      >
        <Text style={styles.primaryButtonText}>
          {isSaving
            ? isEditing
              ? "Guardando..."
              : "Registrando..."
            : isEditing
              ? "Guardar cambios"
              : "Registrar"}
        </Text>
      </Pressable>
    </View>
  );
}

function PillField({
  label,
  onChangeText,
  placeholder,
  value
}: {
  label: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  value: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#999690"
        style={styles.pillInput}
        value={value}
      />
    </View>
  );
}

function SelectedTaxonCard({ taxon }: { taxon: Taxon }) {
  return (
    <View style={styles.selectedTaxonCard}>
      <TaxonImage taxon={taxon} taxonId={taxon.taxon_id} />
      <View style={styles.selectedTaxonText}>
        <TaxonDifficultyMeta taxon={taxon} />
        <Text numberOfLines={2} style={styles.selectedTaxonName}>
          {getTaxonDisplayName(taxon, taxon.taxon_id)}
        </Text>
      </View>
      <View style={styles.scorePill}>
        <Text style={styles.scorePillText}>+{taxon.seen_score ?? 0}</Text>
        <Text style={styles.scorePillLabel}>Seen Score</Text>
      </View>
    </View>
  );
}

function filterTaxaBySingleCharacter(
  taxa: Taxon[],
  aliases: Array<{ alias: string | null; taxon_id: string | number | null }>,
  query: string
) {
  const normalizedQuery = normalizeSearchText(query);
  const matchingTaxonIds = new Set(
    aliases
      .filter((alias) =>
        normalizeSearchText(alias.alias ?? "").startsWith(normalizedQuery)
      )
      .map((alias) => String(alias.taxon_id))
  );

  return taxa.filter((taxon) => {
    const searchable = [
      taxon.common_name_es,
      taxon.common_name_en,
      taxon.scientific_name,
      taxon.subcategory_es
    ];

    return (
      matchingTaxonIds.has(String(taxon.taxon_id)) ||
      searchable.some((value) =>
        normalizeSearchText(value ?? "")
          .split(" ")
          .some((word) => word.startsWith(normalizedQuery))
      )
    );
  });
}

function resolveCollectorName(user: {
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}) {
  const metadata = user.user_metadata ?? {};
  const candidates = [
    metadata.display_name,
    metadata.full_name,
    user.email?.split("@")[0],
    "Seen"
  ];

  return (
    candidates.find(
      (candidate): candidate is string =>
        typeof candidate === "string" && Boolean(candidate.trim())
    )?.trim() ?? "Seen"
  );
}

function wait(duration: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, duration);
  });
}

function logAchievementUnlock(
  event: string,
  details?: Record<string, unknown>
) {
  if (!__DEV__) {
    return;
  }

  if (details) {
    console.log(`[Achievement unlock] ${event}`, details);
    return;
  }

  console.log(`[Achievement unlock] ${event}`);
}

function SuccessStep({
  encounter,
  onRegisterAnother,
  onViewMap
}: {
  encounter: SavedEncounter;
  onRegisterAnother: () => void;
  onViewMap: () => void;
}) {
  return (
    <View style={styles.successStep}>
      <View style={styles.successImageWrap}>
        <TaxonImage
          size="medium"
          taxon={encounter.taxon}
          taxonId={encounter.taxon.taxon_id}
        />
        <View style={styles.successCheck}>
          <Text style={styles.successCheckText}>✓</Text>
        </View>
      </View>

      <View style={styles.successIdentity}>
        <Text style={styles.successEyebrow}>
          {encounter.isNewSpecies ? "Nueva especie" : "Avistamiento registrado"}
        </Text>
        <Text style={styles.successName}>
          {getTaxonDisplayName(encounter.taxon, encounter.taxon.taxon_id)}
        </Text>
        <TaxonDifficultyMeta taxon={encounter.taxon} centered />
        {encounter.isNewSpecies ? (
          <View style={styles.successScorePill}>
            <Text style={styles.successScoreValue}>
              +{encounter.taxon.seen_score ?? 0}
            </Text>
            <Text style={styles.successScoreLabel}>Seen Score</Text>
          </View>
        ) : null}
        <Text style={styles.successEncounterMeta}>
          {[encounter.locationName, encounter.country, encounter.dateSeen]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>

      {encounter.collections.length > 0 ? (
        <View style={styles.updatedCollections}>
          <Text style={styles.updatedCollectionsTitle}>
            Colecciones actualizadas
          </Text>
          {encounter.collections.map((collection) => (
            <UpdatedCollectionRow
              collection={collection}
              key={collection.collectionId}
            />
          ))}
        </View>
      ) : null}

      <View style={styles.successActions}>
        <Pressable
          accessibilityRole="button"
          onPress={onRegisterAnother}
          style={({ pressed }) => [
            styles.secondaryAction,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.secondaryActionText}>Registrar otro</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onViewMap}
          style={({ pressed }) => [
            styles.primaryAction,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.primaryActionText}>Ver en el mapa</Text>
        </Pressable>
      </View>
    </View>
  );
}

function UpdatedCollectionRow({
  collection
}: {
  collection: UpdatedCollection;
}) {
  const width = `${Math.round(collection.progressRatio * 100)}%` as DimensionValue;

  return (
    <View style={styles.updatedCollectionRow}>
      <View style={styles.updatedCollectionHeader}>
        <Text style={styles.updatedCollectionName}>{collection.name}</Text>
        <Text style={styles.updatedCollectionCount}>
          {collection.completedSlots} de {collection.totalSlots}
        </Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width }]} />
      </View>
    </View>
  );
}

function TaxonDifficultyMeta({
  centered = false,
  taxon
}: {
  centered?: boolean;
  taxon: Taxon;
}) {
  if (!taxon.subcategory_es && !taxon.difficulty_label_es) {
    return null;
  }

  return (
    <View
      style={[
        styles.taxonMetaRow,
        centered ? styles.taxonMetaRowCentered : undefined
      ]}
    >
      {taxon.subcategory_es ? (
        <Text style={styles.taxonMetaText}>{taxon.subcategory_es}</Text>
      ) : null}
      <DifficultyBadge label={taxon.difficulty_label_es} />
    </View>
  );
}

async function fetchUpdatedCollections(
  userId: string,
  taxonId: string | number
): Promise<UpdatedCollection[]> {
  const [targetResponse, seenResponse] = await Promise.all([
    supabase
      .from("collection_taxa")
      .select("collection_id, taxon_id, slot_key")
      .eq("taxon_id", taxonId),
    supabase.from("encounters").select("taxon_id").eq("user_id", userId)
  ]);

  if (targetResponse.error || seenResponse.error) {
    return [];
  }

  const collectionIds = Array.from(
    new Set(
      (targetResponse.data ?? []).map((item) => String(item.collection_id))
    )
  );

  if (collectionIds.length === 0) {
    return [];
  }

  const [collectionsResponse, membershipsResponse] = await Promise.all([
    supabase
      .from("collections")
      .select("collection_id, name_es, total_slots, sort_order")
      .in("collection_id", collectionIds),
    supabase
      .from("collection_taxa")
      .select("collection_id, taxon_id, slot_key")
      .in("collection_id", collectionIds)
  ]);

  if (collectionsResponse.error || membershipsResponse.error) {
    return [];
  }

  const seenTaxonIds = new Set(
    (seenResponse.data ?? []).map((item) => String(item.taxon_id))
  );
  const memberships = (membershipsResponse.data ?? []) as CollectionMembership[];

  return ((collectionsResponse.data ?? []) as Array<
    Pick<
      WildlifeCollection,
      "collection_id" | "name_es" | "sort_order" | "total_slots"
    >
  >)
    .map((collection) => {
      const collectionMemberships = memberships.filter(
        (item) => String(item.collection_id) === String(collection.collection_id)
      );
      const slots = new Set(
        collectionMemberships.map(
          (item) => item.slot_key ?? String(item.taxon_id)
        )
      );
      const completedSlots = new Set(
        collectionMemberships
          .filter((item) => seenTaxonIds.has(String(item.taxon_id)))
          .map((item) => item.slot_key ?? String(item.taxon_id))
      );
      const totalSlots = Math.max(
        Number(collection.total_slots) || slots.size,
        completedSlots.size
      );

      return {
        collectionId: String(collection.collection_id),
        completedSlots: completedSlots.size,
        name: collection.name_es ?? "Colección sin nombre",
        progressRatio: totalSlots > 0 ? completedSlots.size / totalSlots : 0,
        sortOrder: Number(collection.sort_order) || 0,
        totalSlots
      };
    })
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(({ sortOrder: _sortOrder, ...collection }) => collection);
}

const styles = StyleSheet.create({
  backArrow: {
    color: colors.accent,
    fontSize: 22,
    lineHeight: 24
  },
  backButton: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    minHeight: 34
  },
  backText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19
  },
  closeButton: {
    alignItems: "center",
    height: 34,
    justifyContent: "center",
    width: 34
  },
  closeSlot: {
    alignItems: "flex-end"
  },
  closeText: {
    color: "#A6A3A0",
    fontSize: 28,
    fontWeight: "300",
    lineHeight: 30
  },
  compactScore: {
    color: "#41634F",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18
  },
  compactScoreLabel: {
    color: "#73887A",
    fontSize: 9,
    fontWeight: "600",
    lineHeight: 12
  },
  content: {
    paddingBottom: 28,
    paddingHorizontal: 16,
    paddingTop: 28
  },
  emptyState: {
    alignItems: "center",
    padding: 24
  },
  emptyText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center"
  },
  field: {
    gap: 8
  },
  fieldLabel: {
    color: "#9B9792",
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 16,
    textTransform: "uppercase"
  },
  flowHeader: {
    alignItems: "center",
    borderBottomColor: "#EEEAE4",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    minHeight: 66,
    paddingHorizontal: 16
  },
  form: {
    gap: 18
  },
  headerActionSlot: {
    flex: 1
  },
  intro: {
    gap: 6
  },
  keyboardView: {
    flex: 1
  },
  locationActions: {
    alignItems: "flex-start",
    gap: 6
  },
  locationButton: {
    borderBottomColor: colors.accent,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 28,
    justifyContent: "center"
  },
  locationButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18
  },
  locationStatus: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  pillInput: {
    backgroundColor: "#EFEBE5",
    borderRadius: 26,
    color: colors.text,
    fontSize: 15,
    minHeight: 52,
    paddingHorizontal: 18
  },
  pressed: {
    opacity: 0.72
  },
  primaryAction: {
    alignItems: "center",
    backgroundColor: "#1D1D1D",
    borderRadius: 8,
    flex: 1,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 14
  },
  primaryActionText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#1D1D1D",
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 54,
    paddingHorizontal: 18
  },
  primaryButtonDisabled: {
    backgroundColor: "#AAA7A2"
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 20
  },
  progressFill: {
    backgroundColor: "#466B58",
    borderRadius: 3,
    height: "100%"
  },
  progressTrack: {
    backgroundColor: "#E9E6E0",
    borderRadius: 3,
    height: 5,
    overflow: "hidden"
  },
  radio: {
    alignItems: "center",
    borderColor: "#D8DBE0",
    borderRadius: 10,
    borderWidth: 2,
    height: 20,
    justifyContent: "center",
    width: 20
  },
  radioDot: {
    backgroundColor: colors.accent,
    borderRadius: 5,
    height: 10,
    width: 10
  },
  radioSelected: {
    borderColor: colors.accent
  },
  results: {
    gap: 10
  },
  scorePill: {
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    justifyContent: "center",
    minHeight: 38,
    paddingHorizontal: 12
  },
  scorePillLabel: {
    color: "#73887A",
    fontSize: 9,
    fontWeight: "600",
    lineHeight: 12
  },
  scorePillText: {
    color: "#41634F",
    fontSize: 14,
    fontWeight: "700"
  },
  screen: {
    backgroundColor: "#FFFEFC",
    flex: 1
  },
  searchField: {
    alignItems: "center",
    backgroundColor: "#EFEBE5",
    borderRadius: 28,
    flexDirection: "row",
    minHeight: 54,
    paddingRight: 16
  },
  searchInput: {
    color: colors.text,
    flex: 1,
    fontSize: 15,
    minHeight: 54,
    paddingHorizontal: 18
  },
  speciesListContent: {
    paddingBottom: 28
  },
  speciesIntro: {
    paddingBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 28
  },
  stickySearchWrap: {
    backgroundColor: "#FFFEFC",
    gap: 8,
    paddingBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 12
  },
  secondaryAction: {
    alignItems: "center",
    backgroundColor: "#EFEBE5",
    borderRadius: 8,
    flex: 1,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 14
  },
  secondaryActionText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19
  },
  selectedTaxonCard: {
    alignItems: "center",
    backgroundColor: "#EEF3EF",
    borderRadius: 8,
    flexDirection: "row",
    gap: 12,
    padding: 14
  },
  selectedTaxonName: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 22
  },
  selectedTaxonText: {
    flex: 1,
    gap: 5,
    minWidth: 0
  },
  selectionColumn: {
    alignItems: "flex-end",
    gap: 10,
    justifyContent: "center"
  },
  stepBar: {
    backgroundColor: "#E0E1E3",
    borderRadius: 3,
    height: 5,
    width: 20
  },
  stepBarActive: {
    backgroundColor: "#252525",
    width: 30
  },
  stepBarComplete: {
    backgroundColor: "#4B705C"
  },
  stepContent: {
    gap: 24
  },
  stepIndicator: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "center"
  },
  subtitle: {
    color: "#929096",
    fontSize: 15,
    lineHeight: 21
  },
  successActions: {
    flexDirection: "row",
    gap: 10
  },
  successCheck: {
    alignItems: "center",
    backgroundColor: "#4A705B",
    borderColor: "#FFFEFC",
    borderRadius: 21,
    borderWidth: 3,
    bottom: -8,
    height: 42,
    justifyContent: "center",
    position: "absolute",
    right: -8,
    shadowColor: "#000000",
    shadowOffset: { height: 3, width: 0 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    width: 42
  },
  successCheckText: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 24
  },
  successEncounterMeta: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
    textAlign: "center"
  },
  successEyebrow: {
    color: "#41634F",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0,
    lineHeight: 16,
    textTransform: "uppercase"
  },
  successIdentity: {
    alignItems: "center",
    gap: 9
  },
  successImageWrap: {
    alignSelf: "center",
    marginBottom: 7,
    position: "relative"
  },
  successName: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 34,
    textAlign: "center"
  },
  successScoreLabel: {
    color: "#73887A",
    fontSize: 12,
    fontWeight: "600"
  },
  successScorePill: {
    alignItems: "baseline",
    backgroundColor: "#EEF3EF",
    borderRadius: 28,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 18,
    paddingVertical: 10
  },
  successScoreValue: {
    color: "#41634F",
    fontSize: 20,
    fontWeight: "700"
  },
  successStep: {
    gap: 28
  },
  unlockActions: {
    alignSelf: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 18
  },
  unlockBackdrop: {
    backgroundColor: "rgba(20, 19, 17, 0.68)",
    flex: 1
  },
  unlockCarousel: {
    flexGrow: 0
  },
  unlockCarouselContent: {
    gap: 12
  },
  unlockContent: {
    flex: 1,
    justifyContent: "center",
    paddingVertical: 18
  },
  unlockContinueButton: {
    alignItems: "center",
    backgroundColor: "#1C1C1C",
    borderRadius: 14,
    flex: 1,
    justifyContent: "center",
    minHeight: 52,
    paddingHorizontal: 16
  },
  unlockContinueButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700"
  },
  unlockCount: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 12,
    fontWeight: "600"
  },
  unlockEyebrow: {
    color: "#BFD4C3",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    textShadowColor: "rgba(0,0,0,0.28)",
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 3,
    textTransform: "uppercase"
  },
  unlockHeading: {
    alignItems: "center",
    gap: 5,
    marginBottom: 14,
    paddingHorizontal: 24
  },
  unlockPagination: {
    flexDirection: "row",
    gap: 4,
    marginHorizontal: 24,
    paddingTop: 10
  },
  unlockPaginationSegment: {
    backgroundColor: "rgba(255,255,255,0.48)",
    borderRadius: 999,
    flex: 1,
    height: 3
  },
  unlockPaginationSegmentActive: {
    backgroundColor: "#DDE8D8"
  },
  unlockSafeArea: {
    flex: 1
  },
  unlockShareButton: {
    alignItems: "center",
    backgroundColor: "#F0ECE5",
    borderRadius: 14,
    flex: 1,
    justifyContent: "center",
    minHeight: 52,
    paddingHorizontal: 12
  },
  unlockShareButtonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  unlockShareError: {
    color: "#FFE3DD",
    fontSize: 12,
    marginHorizontal: 24,
    paddingTop: 8,
    textAlign: "center"
  },
  unlockTitle: {
    color: "#FFFFFF",
    fontSize: 23,
    fontWeight: "700",
    lineHeight: 28,
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.42)",
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 5
  },
  taxonCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: "#E9E4DC",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    minHeight: 90,
    marginBottom: 10,
    marginHorizontal: 16,
    padding: 12,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.05,
    shadowRadius: 6
  },
  taxonCardSelected: {
    backgroundColor: "#F4F8F4",
    borderColor: "#BFCFBC"
  },
  taxonCardText: {
    flex: 1,
    gap: 6,
    minWidth: 0
  },
  taxonMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  taxonMetaRowCentered: {
    justifyContent: "center"
  },
  taxonMetaText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  taxonName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 21
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 34
  },
  updatedCollectionCount: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  updatedCollectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between"
  },
  updatedCollectionName: {
    color: colors.text,
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 19
  },
  updatedCollectionRow: {
    gap: 8
  },
  updatedCollections: {
    borderTopColor: "#E9E5DE",
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 16,
    paddingTop: 20
  },
  updatedCollectionsTitle: {
    color: "#A09CA2",
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 16,
    textTransform: "uppercase"
  }
});
