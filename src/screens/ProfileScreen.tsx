import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ReactNode, useCallback, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import type { DimensionValue } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import { supabase } from "../lib/supabase";
import {
  getTaxonDisplayName,
  getTaxonFromRelation,
  taxonBaseSelect
} from "../lib/taxa";
import {
  CollectionTaxon,
  EncounterWithTaxon,
  Profile,
  ProfileStats,
  WildlifeCollection
} from "../types/database";
import { colors, sharedStyles } from "./styles";

const emptyStats: ProfileStats = {
  completed_collections: 0,
  countries_seen: 0,
  encounters_count: 0,
  seen_score: 0,
  species_seen: 0
};

const AVATAR_BUCKET = "avatars";
const ONBOARDING_STORAGE_KEY = "seen:onboarding:v1";

type RecentSpecies = EncounterWithTaxon;

type CollectionProgressPreview = {
  collection: WildlifeCollection;
  completedSlots: number;
  progressRatio: number;
  totalSlots: number;
};

type EncounterTaxon = {
  taxon_id: string | number;
};

export function ProfileScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recentSpecies, setRecentSpecies] = useState<RecentSpecies[]>([]);
  const [collectionProgress, setCollectionProgress] = useState<
    CollectionProgressPreview[]
  >([]);
  const [stats, setStats] = useState<ProfileStats>(emptyStats);
  const [avatarDisplayUrl, setAvatarDisplayUrl] = useState<string | null>(null);
  const [avatarErrorMessage, setAvatarErrorMessage] = useState<string | null>(
    null
  );
  const [didAvatarFailToLoad, setDidAvatarFailToLoad] = useState(false);
  const [devMessage, setDevMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setRecentSpecies([]);
      setCollectionProgress([]);
      setAvatarDisplayUrl(null);
      setIsLoading(false);
      return;
    }

    const [
      profileResponse,
      statsResponse,
      recentResponse,
      collectionsResponse,
      collectionTaxaResponse,
      encountersResponse
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("user_id, display_name, avatar_url")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("user_profile_stats")
        .select(
          "taxa_seen_count, countries_count, encounters_count, collections_completed_count, seen_score"
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("encounters")
        .select(
          `encounter_id, user_id, taxon_id, location_name, country, date_seen, created_at, taxa(${taxonBaseSelect})`
        )
        .eq("user_id", user.id)
        .order("date_seen", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("collections")
        .select(
          "collection_id, name_es, description_es, total_slots, sort_order, type"
        )
        .order("sort_order", { ascending: true }),
      supabase
        .from("collection_taxa")
        .select(
          "collection_id, taxon_id, slot_key, slot_label_es, sort_order, is_required"
        )
        .order("sort_order", { ascending: true }),
      supabase.from("encounters").select("taxon_id").eq("user_id", user.id)
    ]);

    if (profileResponse.error) {
      setErrorMessage(profileResponse.error.message);
      setAvatarDisplayUrl(null);
    } else {
      const nextProfile = (profileResponse.data as Profile | null) ?? {
        avatar_url: null,
        display_name: user.email ?? "Seen",
        user_id: user.id
      };
      const nextAvatarDisplayUrl = createAvatarDisplayUrl(
        nextProfile.avatar_url,
        user.id
      );

      setProfile(nextProfile);
      setAvatarDisplayUrl(nextAvatarDisplayUrl);
      setDidAvatarFailToLoad(false);
    }

    if (statsResponse.data) {
      setStats({
        completed_collections:
          Number(statsResponse.data.collections_completed_count) ||
          emptyStats.completed_collections,
        countries_seen:
          Number(statsResponse.data.countries_count) || emptyStats.countries_seen,
        encounters_count:
          Number(statsResponse.data.encounters_count) ||
          emptyStats.encounters_count,
        seen_score: Number(statsResponse.data.seen_score) || emptyStats.seen_score,
        species_seen:
          Number(statsResponse.data.taxa_seen_count) || emptyStats.species_seen
      });
    } else {
      setStats(emptyStats);
    }

    if (recentResponse.error) {
      setRecentSpecies([]);
    } else {
      setRecentSpecies(
        dedupeRecentSpecies((recentResponse.data ?? []) as RecentSpecies[])
      );
    }

    const collectionError =
      collectionsResponse.error ??
      collectionTaxaResponse.error ??
      encountersResponse.error;

    if (collectionError) {
      setCollectionProgress([]);
    } else {
      setCollectionProgress(
        buildCollectionPreviews({
          collectionTaxa: (collectionTaxaResponse.data ?? []) as CollectionTaxon[],
          collections: (collectionsResponse.data ?? []) as WildlifeCollection[],
          encounters: (encountersResponse.data ?? []) as EncounterTaxon[]
        })
      );
    }

    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchProfile();
    }, [fetchProfile])
  );

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  async function handleResetOnboarding() {
    await AsyncStorage.removeItem(ONBOARDING_STORAGE_KEY);
    setDevMessage("Onboarding reseteado. Cierra y vuelve a abrir la app.");
  }

  async function handleChangeAvatar() {
    if (isUploadingAvatar) {
      return;
    }

    setAvatarErrorMessage(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setAvatarErrorMessage("Permite acceso a tus fotos para añadir una imagen.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: false,
      mediaTypes: ["images"],
      quality: 0.9
    });

    if (result.canceled) {
      return;
    }

    const asset = result.assets[0];

    if (!asset?.uri) {
      setAvatarErrorMessage("No se pudo leer la imagen seleccionada.");
      return;
    }

    setIsUploadingAvatar(true);

    try {
      const {
        data: { user },
        error: userError
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error(userError?.message ?? "No se encontró la sesión.");
      }

      const contentType = getImageContentType(asset);
      const extension = getImageExtension(contentType, asset);
      const filePath = `${user.id}/avatar-${Date.now()}.${extension}`;
      const uploadPayload = await createAvatarUploadPayload(asset);

      if (uploadPayload.size <= 0) {
        throw new Error(
          "La imagen seleccionada no contiene datos válidos. Prueba con otra foto."
        );
      }

      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(filePath, uploadPayload.body, {
          contentType,
          upsert: true
        });

      if (uploadError) {
        throw uploadError;
      }

      const { data: publicUrlData } = supabase.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(filePath);
      const avatarUrl = publicUrlData.publicUrl;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: avatarUrl })
        .eq("user_id", user.id);

      if (updateError) {
        throw updateError;
      }

      setProfile((currentProfile) => ({
        avatar_url: avatarUrl,
        display_name: currentProfile?.display_name ?? user.email ?? "Seen",
        user_id: currentProfile?.user_id ?? user.id
      }));
      setAvatarDisplayUrl(avatarUrl);
      setDidAvatarFailToLoad(false);
    } catch (error) {
      setAvatarErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudo actualizar la foto de perfil."
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView contentContainerStyle={sharedStyles.content}>
        {isLoading ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <>
            <View style={styles.header}>
              <View style={styles.identityRow}>
                <Avatar
                  hasLoadError={didAvatarFailToLoad}
                  onError={() => setDidAvatarFailToLoad(true)}
                  profile={profile}
                  uri={avatarDisplayUrl}
                />
                <View style={styles.identityText}>
                  <Text style={styles.name}>
                    {profile?.display_name ?? "Perfil Seen"}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isUploadingAvatar}
                    onPress={handleChangeAvatar}
                    style={({ pressed }) => [
                      styles.avatarButton,
                      pressed || isUploadingAvatar ? styles.pressed : undefined
                    ]}
                  >
                    <Text style={styles.avatarButtonText}>
                      {isUploadingAvatar
                        ? "Subiendo..."
                        : profile?.avatar_url || avatarDisplayUrl
                          ? "Cambiar foto"
                          : "Añadir foto"}
                    </Text>
                  </Pressable>
                </View>
              </View>
              <Text style={styles.subtitle}>
                Tu colección personal de fauna vista en libertad.
              </Text>
              {avatarErrorMessage ? (
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {avatarErrorMessage}
                </Text>
              ) : null}
              {errorMessage ? (
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {errorMessage}
                </Text>
              ) : null}
            </View>

            <View style={[sharedStyles.card, styles.scoreCard]}>
              <Text style={styles.scoreLabel}>Seen Score</Text>
              <Text style={styles.scoreValue}>{stats.seen_score}</Text>
              <Text style={sharedStyles.hint}>
                Suma de especies únicas registradas en libertad.
              </Text>
            </View>

            <View style={[sharedStyles.card, styles.statsCard]}>
              <StatBlock label="especies vistas" value={stats.species_seen} />
              <StatBlock label="países" value={stats.countries_seen} />
              <StatBlock label="avistamientos" value={stats.encounters_count} />
              <StatBlock
                label="colecciones completadas"
                value={stats.completed_collections}
              />
            </View>

            <ProfileSection title="Últimas especies vistas">
              {recentSpecies.length > 0 ? (
                <View style={styles.list}>
                  {recentSpecies.map((encounter) => (
                    <RecentSpeciesCard
                      encounter={encounter}
                      key={`${encounter.taxon_id}-${encounter.date_seen}-${encounter.encounter_id}`}
                    />
                  ))}
                </View>
              ) : (
                <View style={sharedStyles.card}>
                  <Text style={sharedStyles.hint}>
                    Aún no has registrado especies vistas.
                  </Text>
                </View>
              )}
            </ProfileSection>

            <ProfileSection title="Colecciones en progreso">
              {collectionProgress.length > 0 ? (
                <View style={styles.list}>
                  {collectionProgress.map((item) => (
                    <CollectionProgressCard
                      item={item}
                      key={String(item.collection.collection_id)}
                    />
                  ))}
                </View>
              ) : (
                <View style={sharedStyles.card}>
                  <Text style={sharedStyles.hint}>
                    Registra especies para empezar a avanzar en colecciones.
                  </Text>
                </View>
              )}
            </ProfileSection>

            <View style={styles.signOutBlock}>
              {__DEV__ ? (
                <>
                  {devMessage ? (
                    <Text style={sharedStyles.hint}>{devMessage}</Text>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleResetOnboarding}
                    style={({ pressed }) => [
                      styles.devButton,
                      pressed ? styles.pressed : undefined
                    ]}
                  >
                    <Text style={styles.devButtonText}>Reset onboarding</Text>
                  </Pressable>
                </>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={handleSignOut}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.secondaryButtonText}>Cerrar sesión</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Avatar({
  hasLoadError,
  onError,
  profile,
  uri
}: {
  hasLoadError: boolean;
  onError: () => void;
  profile: Profile | null;
  uri: string | null;
}) {
  if (uri && !hasLoadError) {
    return (
      <Image
        accessibilityLabel="Foto de perfil"
        onError={onError}
        source={{ uri }}
        style={styles.avatarImage}
      />
    );
  }

  return (
    <View style={styles.avatarFallback}>
      <Text style={styles.avatarInitials}>
        {getProfileInitials(profile?.display_name)}
      </Text>
    </View>
  );
}

function ProfileSection({
  children,
  title
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function RecentSpeciesCard({ encounter }: { encounter: RecentSpecies }) {
  const taxon = getTaxonFromRelation(encounter.taxa);
  const displayLocation = [encounter.location_name, encounter.country]
    .filter(Boolean)
    .join(", ");

  return (
    <View style={[sharedStyles.card, styles.recentSpeciesCard]}>
      <TaxonImage taxon={taxon} taxonId={encounter.taxon_id} />
      <View style={styles.recentSpeciesText}>
        <Text style={styles.itemName}>
          {getTaxonDisplayName(taxon, encounter.taxon_id)}
        </Text>
        <View style={styles.taxonMetaRow}>
          {taxon?.subcategory_es ? (
            <Text style={sharedStyles.hint}>{taxon.subcategory_es}</Text>
          ) : null}
          <DifficultyBadge label={taxon?.difficulty_label_es} />
        </View>
        {displayLocation ? (
          <Text style={styles.itemDetail}>{displayLocation}</Text>
        ) : null}
        <Text style={sharedStyles.hint}>{encounter.date_seen ?? "Sin fecha"}</Text>
      </View>
    </View>
  );
}

function CollectionProgressCard({
  item
}: {
  item: CollectionProgressPreview;
}) {
  const progressPercent =
    `${Math.round(item.progressRatio * 100)}%` as DimensionValue;

  return (
    <View style={sharedStyles.card}>
      <Text style={styles.itemName}>
        {item.collection.name_es ?? "Colección sin nombre"}
      </Text>
      <Text style={styles.progressLabel}>
        {item.completedSlots} de {item.totalSlots} especies vistas
      </Text>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: progressPercent }]} />
      </View>
    </View>
  );
}

function StatBlock({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statBlock}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function dedupeRecentSpecies(encounters: RecentSpecies[]) {
  const seenTaxonIds = new Set<string>();
  const recentSpecies: RecentSpecies[] = [];

  encounters.forEach((encounter) => {
    const taxonId = String(encounter.taxon_id);

    if (seenTaxonIds.has(taxonId) || recentSpecies.length >= 3) {
      return;
    }

    seenTaxonIds.add(taxonId);
    recentSpecies.push(encounter);
  });

  return recentSpecies;
}

function buildCollectionPreviews({
  collectionTaxa,
  collections,
  encounters
}: {
  collectionTaxa: CollectionTaxon[];
  collections: WildlifeCollection[];
  encounters: EncounterTaxon[];
}) {
  const seenTaxonIds = new Set(encounters.map((encounter) => String(encounter.taxon_id)));
  const membershipsByCollection = new Map<string, CollectionTaxon[]>();

  collectionTaxa.forEach((membership) => {
    const collectionId = String(membership.collection_id);
    const existing = membershipsByCollection.get(collectionId) ?? [];

    existing.push(membership);
    membershipsByCollection.set(collectionId, existing);
  });

  return collections
    .map((collection) => {
      const memberships =
        membershipsByCollection.get(String(collection.collection_id)) ?? [];
      const completedSlotKeys = new Set<string>();
      const allSlotKeys = new Set<string>();

      memberships.forEach((membership) => {
        const slotKey = membership.slot_key ?? String(membership.taxon_id);

        allSlotKeys.add(slotKey);

        if (seenTaxonIds.has(String(membership.taxon_id))) {
          completedSlotKeys.add(slotKey);
        }
      });

      const completedSlots = completedSlotKeys.size;
      const totalSlots = Math.max(
        Number(collection.total_slots) || allSlotKeys.size,
        completedSlots,
        0
      );
      const progressRatio = totalSlots > 0 ? completedSlots / totalSlots : 0;

      return {
        collection,
        completedSlots,
        progressRatio,
        totalSlots
      };
    })
    .filter((item) => item.completedSlots > 0 && item.completedSlots < item.totalSlots)
    .sort((left, right) => {
      if (left.progressRatio !== right.progressRatio) {
        return right.progressRatio - left.progressRatio;
      }

      if (left.completedSlots !== right.completedSlots) {
        return right.completedSlots - left.completedSlots;
      }

      return (
        (Number(left.collection.sort_order) || 0) -
        (Number(right.collection.sort_order) || 0)
      );
    })
    .slice(0, 3);
}

type AvatarUploadPayload = {
  body: Uint8Array;
  size: number;
};

function getImageContentType(asset: ImagePicker.ImagePickerAsset) {
  if (asset.mimeType) {
    return asset.mimeType;
  }

  const fileName = asset.fileName ?? asset.uri;
  const lowerFileName = fileName.toLowerCase();

  if (lowerFileName.endsWith(".png")) {
    return "image/png";
  }

  if (lowerFileName.endsWith(".webp")) {
    return "image/webp";
  }

  return "image/jpeg";
}

function getImageExtension(
  contentType: string,
  asset?: ImagePicker.ImagePickerAsset
) {
  if (contentType.includes("png")) {
    return "png";
  }

  if (contentType.includes("webp")) {
    return "webp";
  }

  const fileName = asset?.fileName ?? asset?.uri ?? "";
  const extension = fileName.toLowerCase().match(/\.([a-z0-9]+)(?:\?|$)/)?.[1];

  if (extension === "png" || extension === "webp" || extension === "jpg") {
    return extension;
  }

  return "jpg";
}

async function createAvatarUploadPayload(
  asset: ImagePicker.ImagePickerAsset
): Promise<AvatarUploadPayload> {
  let base64: string;

  try {
    base64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.Base64
    });
  } catch {
    throw new Error("No se pudo leer la imagen seleccionada.");
  }

  console.log("Avatar base64.length", base64.length);

  if (!base64 || base64.length === 0) {
    throw new Error(
      "La imagen seleccionada no contiene datos válidos. Prueba con otra foto."
    );
  }

  const bytes = base64ToUint8Array(base64);

  console.log("Avatar upload payload bytes", bytes.byteLength);

  if (bytes.byteLength === 0) {
    throw new Error(
      "La imagen seleccionada no contiene datos válidos. Prueba con otra foto."
    );
  }

  return {
    body: bytes,
    size: bytes.byteLength
  };
}

function base64ToUint8Array(base64: string) {
  const cleanBase64 = base64.replace(/[\r\n\s]/g, "");
  const lookup =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const outputLength =
    Math.floor((cleanBase64.length * 3) / 4) -
    (cleanBase64.endsWith("==") ? 2 : cleanBase64.endsWith("=") ? 1 : 0);
  const bytes = new Uint8Array(Math.max(outputLength, 0));
  let buffer = 0;
  let bits = 0;
  let byteIndex = 0;

  for (let index = 0; index < cleanBase64.length; index += 1) {
    const character = cleanBase64[index];

    if (character === "=") {
      break;
    }

    const value = lookup.indexOf(character);

    if (value < 0) {
      continue;
    }

    buffer = (buffer << 6) | value;
    bits += 6;

    if (bits >= 8) {
      bits -= 8;
      bytes[byteIndex] = (buffer >> bits) & 0xff;
      byteIndex += 1;
    }
  }

  return byteIndex === bytes.length ? bytes : bytes.slice(0, byteIndex);
}

function createAvatarDisplayUrl(avatarValue: string | null, userId: string) {
  const avatarPath = getAvatarStoragePath(avatarValue, userId);

  if (!avatarValue) {
    return null;
  }

  if (avatarValue.trim().startsWith("http")) {
    return avatarValue.trim();
  }

  if (!avatarPath) {
    return null;
  }

  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(avatarPath).data
    .publicUrl;
}

function getAvatarStoragePath(value: string | null, userId: string) {
  if (!value) {
    return null;
  }

  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return null;
  }

  if (!trimmedValue.startsWith("http")) {
    return normalizeAvatarPath(trimmedValue);
  }

  try {
    const url = new URL(trimmedValue);
    const segments = url.pathname
      .split("/")
      .map((segment) => decodeURIComponent(segment))
      .filter(Boolean);
    const bucketIndex = segments.findIndex(
      (segment) => segment.toLowerCase() === AVATAR_BUCKET
    );

    if (bucketIndex >= 0) {
      return normalizeAvatarPath(segments.slice(bucketIndex + 1).join("/"));
    }

    const userIndex = segments.findIndex((segment) => segment === userId);

    if (userIndex >= 0) {
      return normalizeAvatarPath(segments.slice(userIndex).join("/"));
    }
  } catch {
    return null;
  }

  return null;
}

function normalizeAvatarPath(value: string) {
  const path = value.replace(/^\/+/, "");
  const bucketPrefix = `${AVATAR_BUCKET}/`;

  if (path.toLowerCase().startsWith(bucketPrefix)) {
    return path.slice(bucketPrefix.length);
  }

  return path;
}

function getProfileInitials(displayName: string | null | undefined) {
  const words = displayName?.trim().split(/\s+/).filter(Boolean) ?? [];

  if (words.length === 0) {
    return "S";
  }

  return words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

const styles = StyleSheet.create({
  avatarButton: {
    alignSelf: "flex-start",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 10
  },
  avatarButtonText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18
  },
  avatarFallback: {
    alignItems: "center",
    backgroundColor: "#EEE9DF",
    borderColor: colors.border,
    borderRadius: 34,
    borderWidth: 1,
    height: 68,
    justifyContent: "center",
    width: 68
  },
  avatarImage: {
    backgroundColor: "#EEE9DF",
    borderColor: colors.border,
    borderRadius: 34,
    borderWidth: 1,
    height: 68,
    width: 68
  },
  avatarInitials: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 28
  },
  devButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 38,
    paddingHorizontal: 12
  },
  devButtonText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700"
  },
  header: {
    gap: 6
  },
  identityRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 14
  },
  identityText: {
    flex: 1,
    gap: 8
  },
  itemDetail: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6
  },
  itemName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 22
  },
  list: {
    gap: 10
  },
  name: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 34
  },
  pressed: {
    opacity: 0.72
  },
  progressFill: {
    backgroundColor: colors.accent,
    borderRadius: 999,
    height: "100%"
  },
  progressLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    marginTop: 6
  },
  progressTrack: {
    backgroundColor: "#EEE9DF",
    borderRadius: 999,
    height: 7,
    marginTop: 8,
    overflow: "hidden"
  },
  recentSpeciesCard: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12
  },
  recentSpeciesText: {
    flex: 1,
    gap: 3
  },
  taxonMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  scoreCard: {
    gap: 6
  },
  scoreLabel: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  scoreValue: {
    color: colors.text,
    fontSize: 42,
    fontWeight: "700",
    lineHeight: 48
  },
  section: {
    gap: 10
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "700",
    lineHeight: 25
  },
  secondaryButton: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 18
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700"
  },
  signOutBlock: {
    gap: 10,
    paddingTop: 4
  },
  statBlock: {
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flexBasis: "47%",
    flexGrow: 1,
    gap: 4,
    minHeight: 82,
    padding: 12
  },
  statLabel: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  statsCard: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  statValue: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30
  },
  subtitle: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21
  }
});
