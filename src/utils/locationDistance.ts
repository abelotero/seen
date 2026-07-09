import { EncounterWithTaxon } from "../types/database";

export type Coordinates = {
  latitude: number;
  longitude: number;
};

export type EncounterWithDistance<TEncounter extends EncounterWithTaxon> =
  TEncounter & {
    distanceKm: number;
  };

const EARTH_RADIUS_KM = 6371;

export function calculateDistanceKm(from: Coordinates, to: Coordinates) {
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  return (
    2 *
    EARTH_RADIUS_KM *
    Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
  );
}

export function filterEncountersByRadius<TEncounter extends EncounterWithTaxon>({
  encounters,
  radiusKm,
  userCoordinates
}: {
  encounters: TEncounter[];
  radiusKm: number;
  userCoordinates: Coordinates;
}) {
  return encounters
    .map((encounter) => {
      const encounterCoordinates = getEncounterCoordinates(encounter);

      if (!encounterCoordinates) {
        return null;
      }

      const distanceKm = calculateDistanceKm(
        userCoordinates,
        encounterCoordinates
      );

      if (distanceKm > radiusKm) {
        return null;
      }

      return {
        ...encounter,
        distanceKm
      };
    })
    .filter(
      (encounter): encounter is EncounterWithDistance<TEncounter> =>
        encounter !== null
    )
    .sort((left, right) => left.distanceKm - right.distanceKm);
}

export function formatDistance(distanceKm: number) {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }

  return `${distanceKm.toFixed(1)} km`;
}

export function getEncounterCoordinates(encounter: EncounterWithTaxon) {
  const coordinates = {
    latitude: Number(encounter.latitude),
    longitude: Number(encounter.longitude)
  };

  return isValidCoordinates(coordinates) ? coordinates : null;
}

export function isValidCoordinates(coordinates: Coordinates) {
  return (
    Number.isFinite(coordinates.latitude) &&
    Number.isFinite(coordinates.longitude)
  );
}

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}
