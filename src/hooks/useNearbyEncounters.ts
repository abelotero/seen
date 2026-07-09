import * as Location from "expo-location";
import { useMemo, useState } from "react";

import { ENABLE_NEARBY_FILTER } from "../config/features";
import { EncounterWithTaxon } from "../types/database";
import {
  Coordinates,
  filterEncountersByRadius,
  isValidCoordinates
} from "../utils/locationDistance";

export function useNearbyEncounters(encounters: EncounterWithTaxon[]) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isNearbyModeActive, setIsNearbyModeActive] = useState(false);
  const [radiusKm, setRadiusKm] = useState(25);
  const [userCoordinates, setUserCoordinates] = useState<Coordinates | null>(
    null
  );

  const nearbyEncounters = useMemo(() => {
    if (!ENABLE_NEARBY_FILTER || !isNearbyModeActive || !userCoordinates) {
      return [];
    }

    return filterEncountersByRadius({
      encounters,
      radiusKm,
      userCoordinates
    });
  }, [encounters, isNearbyModeActive, radiusKm, userCoordinates]);

  async function activateNearbyMode() {
    if (!ENABLE_NEARBY_FILTER || isLocating) {
      return;
    }

    setErrorMessage(null);
    setIsLocating(true);

    const { status } = await Location.requestForegroundPermissionsAsync();

    if (status !== Location.PermissionStatus.GRANTED) {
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

      if (!isValidCoordinates(nextCoordinates)) {
        setErrorMessage("No se pudo obtener tu ubicación.");
        return;
      }

      setUserCoordinates(nextCoordinates);
      setIsNearbyModeActive(true);
    } catch {
      setErrorMessage("No se pudo obtener tu ubicación.");
    } finally {
      setIsLocating(false);
    }
  }

  function deactivateNearbyMode() {
    setErrorMessage(null);
    setIsNearbyModeActive(false);
    setUserCoordinates(null);
  }

  return {
    activateNearbyMode,
    deactivateNearbyMode,
    errorMessage,
    isLocating,
    isNearbyModeActive: ENABLE_NEARBY_FILTER && isNearbyModeActive,
    nearbyEncounters,
    radiusKm,
    setRadiusKm
  };
}
