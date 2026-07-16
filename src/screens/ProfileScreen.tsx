import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Image,
  ImageBackground,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View
} from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";

import { DifficultyBadge } from "../components/DifficultyBadge";
import { TaxonImage } from "../components/TaxonImage";
import {
  fetchUserAchievements,
  RecentUserAchievement
} from "../lib/achievements";
import { supabase } from "../lib/supabase";
import {
  getTaxonDisplayName,
  getTaxonFromRelation,
  taxonBaseSelect
} from "../lib/taxa";
import { RootTabParamList } from "../navigation/AppNavigator";
import { EncounterWithTaxon, Profile, ProfileStats } from "../types/database";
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

type Props = BottomTabScreenProps<RootTabParamList, "Profile">;
type RecentEncounter = EncounterWithTaxon;

type ProfileIdentity = {
  createdAt: string | null;
  displayName: string;
};

type AchievementVisual = {
  accent: string;
  background: string;
  overlay: string;
};

const achievementVisuals: Record<
  RecentUserAchievement["cardVariant"],
  AchievementVisual
> = {
  explorer: {
    accent: "#C4D8CF",
    background: "#163032",
    overlay: "rgba(9, 29, 31, 0.64)"
  },
  origin: {
    accent: "#D6E5CF",
    background: "#17251C",
    overlay: "rgba(11, 25, 16, 0.61)"
  },
  rare_wildlife: {
    accent: "#E7D7A8",
    background: "#262018",
    overlay: "rgba(28, 20, 12, 0.65)"
  },
  score: {
    accent: "#C8DFC9",
    background: "#173426",
    overlay: "rgba(10, 37, 25, 0.63)"
  },
  wildlife_milestone: {
    accent: "#DFE1C6",
    background: "#293126",
    overlay: "rgba(21, 27, 17, 0.59)"
  }
};

export function ProfileScreen({ navigation }: Props) {
  const { width: viewportWidth } = useWindowDimensions();
  const [identity, setIdentity] = useState<ProfileIdentity>({
    createdAt: null,
    displayName: "Seen"
  });
  const [recentEncounters, setRecentEncounters] = useState<RecentEncounter[]>([]);
  const [achievements, setAchievements] = useState<RecentUserAchievement[]>([]);
  const [activeAchievementIndex, setActiveAchievementIndex] = useState(0);
  const [stats, setStats] = useState<ProfileStats>(emptyStats);
  const [avatarDisplayUrl, setAvatarDisplayUrl] = useState<string | null>(null);
  const [avatarErrorMessage, setAvatarErrorMessage] = useState<string | null>(
    null
  );
  const [didAvatarFailToLoad, setDidAvatarFailToLoad] = useState(false);
  const [devMessage, setDevMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [achievementErrorMessage, setAchievementErrorMessage] = useState<
    string | null
  >(null);
  const [shareErrorMessage, setShareErrorMessage] = useState<string | null>(
    null
  );
  const [recentErrorMessage, setRecentErrorMessage] = useState<string | null>(
    null
  );
  const [hasStatsData, setHasStatsData] = useState(false);
  const [hasAuthenticatedUser, setHasAuthenticatedUser] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const achievementCardWidth = Math.max(260, viewportWidth - 56);
  const achievementSnapInterval = achievementCardWidth + 12;

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    setAchievementErrorMessage(null);
    setShareErrorMessage(null);
    setRecentErrorMessage(null);
    setHasStatsData(false);
    setHasAuthenticatedUser(false);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setRecentEncounters([]);
      setAchievements([]);
      setAvatarDisplayUrl(null);
      setIsLoading(false);
      return;
    }

    setHasAuthenticatedUser(true);

    const [profileResponse, statsResponse, recentResponse, achievementResponse] =
      await Promise.all([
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
        .limit(3),
      fetchUserAchievements(user.id)
    ]);

    const profileData = profileResponse.data as Profile | null;
    const displayName = resolveDisplayName({
      email: user.email,
      metadata: user.user_metadata,
      profileName: profileData?.display_name
    });

    setIdentity({ createdAt: user.created_at ?? null, displayName });

    if (profileResponse.error) {
      setErrorMessage(profileResponse.error.message);
      setAvatarDisplayUrl(null);
    } else {
      const nextProfile = profileData ?? {
        avatar_url: null,
        display_name: displayName,
        user_id: user.id
      };
      const nextAvatarDisplayUrl = createAvatarDisplayUrl(
        nextProfile.avatar_url,
        user.id
      );

      setAvatarDisplayUrl(nextAvatarDisplayUrl);
      setDidAvatarFailToLoad(false);
    }

    if (statsResponse.error) {
      setStats(emptyStats);
      setErrorMessage((current) => current ?? statsResponse.error.message);
      setHasStatsData(false);
    } else if (statsResponse.data) {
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
      setHasStatsData(true);
    } else {
      setStats(emptyStats);
      setHasStatsData(true);
    }

    if (recentResponse.error) {
      setRecentEncounters([]);
      setRecentErrorMessage(recentResponse.error.message);
    } else {
      setRecentEncounters(
        (recentResponse.data ?? []) as RecentEncounter[]
      );
    }

    if (achievementResponse.error) {
      setAchievements([]);
      setAchievementErrorMessage(achievementResponse.error.message);
    } else {
      setAchievements(achievementResponse.data ?? []);
      setActiveAchievementIndex(0);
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

  async function handleShareAchievement(achievement: RecentUserAchievement) {
    setShareErrorMessage(null);

    try {
      await Share.share({
        message: achievement.shareText
      });
    } catch {
      setShareErrorMessage("No se pudo compartir el logro.");
    }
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

  const memberSinceYear = getMemberSinceYear(identity.createdAt);

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={sharedStyles.container}
    >
      <ScrollView contentContainerStyle={styles.profileContent}>
        <Text style={styles.screenTitle}>Perfil</Text>
        {isLoading ? (
          <ProfileLoadingState />
        ) : !hasAuthenticatedUser ? (
          <View style={styles.errorCard}>
            <Text accessibilityRole="alert" style={sharedStyles.error}>
              {errorMessage ?? "No se pudo cargar el perfil."}
            </Text>
            <Pressable accessibilityRole="button" onPress={fetchProfile}>
              <Text style={styles.retryText}>Reintentar</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.profileHeader}>
              <View style={styles.avatarWrap}>
                <Avatar
                  displayName={identity.displayName}
                  hasLoadError={didAvatarFailToLoad}
                  onError={() => setDidAvatarFailToLoad(true)}
                  uri={avatarDisplayUrl}
                />
                <Pressable
                  accessibilityLabel="Cambiar foto"
                  accessibilityRole="button"
                  disabled={isUploadingAvatar}
                  onPress={handleChangeAvatar}
                  style={({ pressed }) => [
                    styles.avatarEditButton,
                    pressed || isUploadingAvatar ? styles.pressed : undefined
                  ]}
                >
                  {isUploadingAvatar ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <CameraGlyph />
                  )}
                </Pressable>
              </View>
              <Text style={styles.profileName}>{identity.displayName}</Text>
              {memberSinceYear ? (
                <Text style={styles.memberSince}>
                  Miembro desde {memberSinceYear}
                </Text>
              ) : null}
              {isUploadingAvatar ? (
                <Text style={styles.uploadStatus}>Subiendo foto...</Text>
              ) : null}
            </View>

            {avatarErrorMessage ? (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {avatarErrorMessage}
              </Text>
            ) : null}
            {errorMessage ? (
              <View style={styles.errorCard}>
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {errorMessage}
                </Text>
                <Pressable accessibilityRole="button" onPress={fetchProfile}>
                  <Text style={styles.retryText}>Reintentar</Text>
                </Pressable>
              </View>
            ) : null}

            {hasStatsData ? (
              <>
                <View style={styles.speciesStatCard}>
                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={styles.speciesStatValue}
                  >
                    {formatProfileNumber(stats.species_seen)}
                  </Text>
                  <Text style={styles.speciesStatLabel}>especies vistas</Text>
                </View>

                <View style={styles.compactStatsRow}>
                  <CompactStatCard label="países" value={stats.countries_seen} />
                  <CompactStatCard
                    label="avistamientos"
                    value={stats.encounters_count}
                  />
                  <CompactStatCard
                    label="colecciones completadas"
                    value={stats.completed_collections}
                  />
                </View>

                <View style={styles.seenScoreCard}>
                  <Text style={styles.eyebrow}>Seen Score</Text>
                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={styles.seenScoreValue}
                  >
                    <AnimatedProfileNumber value={stats.seen_score} />
                  </Text>
                  <Text numberOfLines={2} style={styles.seenScoreDescription}>
                    Tu puntuación crece con cada especie nueva que registras y
                    su nivel de dificultad.
                  </Text>
                  <Text style={styles.seenScoreClarification}>
                    Cada especie suma una sola vez.
                  </Text>
                </View>
              </>
            ) : null}

            <View style={styles.sectionBlock}>
              <SectionTitle>Logros</SectionTitle>
              {achievementErrorMessage ? (
                <SectionErrorCard
                  message="No se pudieron cargar tus logros."
                  onRetry={fetchProfile}
                />
              ) : achievements.length > 0 ? (
                <>
                  <ScrollView
                    contentContainerStyle={styles.achievementCarouselContent}
                    decelerationRate="fast"
                    horizontal
                    onScroll={(event) => {
                      const nextIndex = Math.round(
                        event.nativeEvent.contentOffset.x /
                          achievementSnapInterval
                      );

                      setActiveAchievementIndex(
                        Math.max(0, Math.min(nextIndex, achievements.length - 1))
                      );
                    }}
                    scrollEventThrottle={16}
                    showsHorizontalScrollIndicator={false}
                    snapToAlignment="start"
                    snapToInterval={achievementSnapInterval}
                  >
                    {achievements.map((achievement) => (
                      <View
                        key={achievement.userAchievementId}
                        style={{ width: achievementCardWidth }}
                      >
                        <AchievementCard
                          achievement={achievement}
                          displayName={identity.displayName}
                          onShare={() => handleShareAchievement(achievement)}
                        />
                      </View>
                    ))}
                  </ScrollView>
                  {achievements.length > 1 ? (
                    <View
                      accessibilityLabel={`Logro ${activeAchievementIndex + 1} de ${achievements.length}`}
                      style={styles.achievementPagination}
                    >
                      {achievements.map((achievement, index) => (
                        <View
                          key={achievement.userAchievementId}
                          style={[
                            styles.achievementPaginationSegment,
                            index === activeAchievementIndex
                              ? styles.achievementPaginationSegmentActive
                              : undefined
                          ]}
                        />
                      ))}
                    </View>
                  ) : null}
                  {shareErrorMessage ? (
                    <Text accessibilityRole="alert" style={sharedStyles.error}>
                      {shareErrorMessage}
                    </Text>
                  ) : null}
                </>
              ) : (
                <View style={styles.achievementEmptyCard}>
                  <Text style={styles.emptyTitle}>
                    Tu primer logro aparecerá aquí
                  </Text>
                  <Text style={sharedStyles.hint}>
                    Registra tu primer avistamiento para empezar.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => navigation.navigate("Register")}
                    style={styles.emptyAction}
                  >
                    <Text style={styles.emptyActionText}>
                      Registrar avistamiento
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>

            <View style={[styles.sectionBlock, styles.recentSectionBlock]}>
              <View style={styles.sectionHeadingRow}>
                <SectionTitle>Últimos avistamientos</SectionTitle>
                <Pressable
                  accessibilityLabel="Ver todos los avistamientos"
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => navigation.navigate("EncountersHistory")}
                  style={({ pressed }) =>
                    pressed ? styles.sectionActionPressed : undefined
                  }
                >
                  <Text style={styles.sectionAction}>Ver todos</Text>
                </Pressable>
              </View>
              {recentErrorMessage ? (
                <SectionErrorCard
                  message="No se pudieron cargar tus últimos avistamientos."
                  onRetry={fetchProfile}
                />
              ) : recentEncounters.length > 0 ? (
                <View style={styles.recentList}>
                  {recentEncounters.map((encounter, index) => (
                    <RecentEncounterRow
                      encounter={encounter}
                      isLast={index === recentEncounters.length - 1}
                      key={String(encounter.encounter_id)}
                      onPress={() =>
                        encounter.encounter_id !== undefined
                          ? navigation.navigate("EncounterDetail", {
                              encounterId: String(encounter.encounter_id)
                            })
                          : undefined
                      }
                    />
                  ))}
                </View>
              ) : (
                <View style={styles.emptyRecentCard}>
                  <Text style={sharedStyles.hint}>
                    Todavía no tienes avistamientos.
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.signOutBlock}>
              {__DEV__ ? (
                <View style={styles.devBlock}>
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
                </View>
              ) : (
                null
              )}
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
  displayName,
  hasLoadError,
  onError,
  uri
}: {
  displayName: string;
  hasLoadError: boolean;
  onError: () => void;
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
        {getProfileInitials(displayName)}
      </Text>
    </View>
  );
}

function CameraGlyph() {
  return (
    <View style={styles.cameraGlyph}>
      <View style={styles.cameraLens} />
    </View>
  );
}

function ProfileLoadingState() {
  return (
    <View accessibilityLabel="Cargando perfil" style={styles.loadingState}>
      <View style={styles.loadingIdentity}>
        <View style={[styles.loadingBlock, styles.loadingAvatar]} />
        <View style={[styles.loadingBlock, styles.loadingName]} />
        <View style={[styles.loadingBlock, styles.loadingMember]} />
      </View>
      <View style={[styles.loadingBlock, styles.loadingPrimaryStat]} />
      <View style={styles.compactStatsRow}>
        {[0, 1, 2].map((item) => (
          <View
            key={item}
            style={[styles.loadingBlock, styles.loadingCompactStat]}
          />
        ))}
      </View>
      <View style={[styles.loadingBlock, styles.loadingScore]} />
      <ActivityIndicator color={colors.accent} style={styles.loadingIndicator} />
    </View>
  );
}

function SectionErrorCard({
  message,
  onRetry
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.sectionErrorCard}>
      <Text style={sharedStyles.hint}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry}>
        <Text style={styles.retryText}>Reintentar</Text>
      </Pressable>
    </View>
  );
}

function RecentEncounterRow({
  encounter,
  isLast,
  onPress
}: {
  encounter: RecentEncounter;
  isLast: boolean;
  onPress: () => void;
}) {
  const taxon = getTaxonFromRelation(encounter.taxa);
  const displayLocation = [encounter.location_name, encounter.country]
    .filter(Boolean)
    .join(", ");

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.recentEncounterRow,
        !isLast ? styles.recentEncounterDivider : undefined,
        pressed ? styles.pressed : undefined
      ]}
    >
      <TaxonImage taxon={taxon} taxonId={encounter.taxon_id} />
      <View style={styles.recentEncounterText}>
        <Text numberOfLines={2} style={styles.itemName}>
          {getTaxonDisplayName(taxon, encounter.taxon_id)}
        </Text>
        <View style={styles.taxonMetaRow}>
          {taxon?.subcategory_es ? (
            <Text style={sharedStyles.hint}>{taxon.subcategory_es}</Text>
          ) : null}
          <DifficultyBadge label={taxon?.difficulty_label_es} />
        </View>
        {displayLocation ? (
          <Text numberOfLines={2} style={styles.itemDetail}>
            {displayLocation}
          </Text>
        ) : null}
        <Text style={styles.recentDate}>
          {formatProfileDate(encounter.date_seen)}
        </Text>
      </View>
      <Text style={styles.rowChevron}>›</Text>
    </Pressable>
  );
}

function CompactStatCard({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.compactStatCard}>
      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.compactStatValue}>
        {formatProfileNumber(value)}
      </Text>
      <Text numberOfLines={2} style={styles.compactStatLabel}>{label}</Text>
    </View>
  );
}

function AnimatedProfileNumber({ value }: { value: number }) {
  const targetValue = Math.max(0, Math.round(value));
  const [displayValue, setDisplayValue] = useState(0);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    let isCancelled = false;
    let startTime: number | null = null;

    setDisplayValue(0);

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotionEnabled) => {
        if (isCancelled) {
          return;
        }

        if (reduceMotionEnabled || targetValue === 0) {
          setDisplayValue(targetValue);
          return;
        }

        const animate = (timestamp: number) => {
          if (isCancelled) {
            return;
          }

          startTime ??= timestamp;
          const progress = Math.min((timestamp - startTime) / 700, 1);
          const easedProgress = 1 - Math.pow(1 - progress, 3);

          setDisplayValue(Math.round(targetValue * easedProgress));

          if (progress < 1) {
            frameRef.current = requestAnimationFrame(animate);
          }
        };

        frameRef.current = requestAnimationFrame(animate);
      })
      .catch(() => {
        if (!isCancelled) {
          setDisplayValue(targetValue);
        }
      });

    return () => {
      isCancelled = true;

      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, [targetValue]);

  return formatProfileNumber(displayValue);
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text style={styles.sectionTitle}>{children}</Text>
  );
}

function AchievementCard({
  achievement,
  displayName,
  onShare
}: {
  achievement: RecentUserAchievement;
  displayName: string;
  onShare: () => void;
}) {
  const visual = achievementVisuals[achievement.cardVariant];
  const content = (
    <View style={styles.achievementContent}>
      <View style={styles.achievementTopline}>
        <Text style={[styles.achievementEyebrow, { color: visual.accent }]}>Logro</Text>
        <View
          style={[styles.achievementAccentLine, { backgroundColor: visual.accent }]}
        />
      </View>
      <View style={styles.achievementCopy}>
        {achievement.commonName ? (
          <View style={styles.achievementTaxonBlock}>
            <Text style={styles.achievementTaxonName}>
              {achievement.commonName}
            </Text>
            {achievement.scientificName ? (
              <Text style={styles.achievementScientificName}>
                {achievement.scientificName}
              </Text>
            ) : null}
          </View>
        ) : null}
        <Text adjustsFontSizeToFit numberOfLines={3} style={styles.achievementTitle}>
          {achievement.title}
        </Text>
        <Text style={styles.achievementDescription}>
          {achievement.description}
        </Text>
      </View>
      <View style={styles.achievementFooter}>
        <View>
          <Text style={styles.achievementCollectorLabel}>Coleccionista</Text>
          <Text style={styles.achievementCollector}>{displayName}</Text>
          <Text style={styles.achievementDate}>
            {formatProfileDate(achievement.earnedOn)}
          </Text>
        </View>
        <Text style={styles.achievementSeal}>Seen</Text>
      </View>
    </View>
  );

  return (
    <View>
      <View style={styles.achievementFrame}>
        {achievement.imageUrl ? (
          <ImageBackground
            imageStyle={styles.achievementImage}
            resizeMode="cover"
            source={{ uri: achievement.imageUrl }}
            style={[
              styles.achievementCard,
              { backgroundColor: visual.background }
            ]}
          >
            <View
              style={[
                styles.achievementOverlay,
                { backgroundColor: visual.overlay }
              ]}
            />
            {content}
          </ImageBackground>
        ) : (
          <View
            style={[
              styles.achievementCard,
              { backgroundColor: visual.background }
            ]}
          >
            <View style={styles.achievementFallbackTexture} />
            {content}
          </View>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onShare}
        style={({ pressed }) => [
          styles.shareAchievementButton,
          pressed ? styles.pressed : undefined
        ]}
      >
        <Text style={styles.shareAchievementText}>Compartir logro</Text>
      </Pressable>
    </View>
  );
}

function resolveDisplayName({
  email,
  metadata,
  profileName
}: {
  email?: string;
  metadata: Record<string, unknown>;
  profileName?: string | null;
}) {
  const candidates = [
    profileName,
    metadata.display_name,
    metadata.full_name,
    email?.split("@")[0],
    "Seen"
  ];

  return (
    candidates.find(
      (candidate): candidate is string =>
        typeof candidate === "string" && Boolean(candidate.trim())
    )?.trim() ?? "Seen"
  );
}

function formatProfileNumber(value: number) {
  return new Intl.NumberFormat("es-ES").format(value);
}

function getMemberSinceYear(value: string | null) {
  if (!value) {
    return null;
  }

  const year = new Date(value).getUTCFullYear();

  return Number.isFinite(year) ? year : null;
}

function formatProfileDate(value: string | null | undefined) {
  if (!value) {
    return "Sin fecha";
  }

  const date = new Date(value.includes("T") ? value : `${value}T12:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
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
  achievementAccentLine: {
    borderRadius: 999,
    height: 2,
    opacity: 0.72,
    width: 38
  },
  achievementCard: {
    aspectRatio: 0.8,
    borderRadius: 24,
    justifyContent: "flex-end",
    overflow: "hidden"
  },
  achievementCarouselContent: {
    gap: 12,
    paddingBottom: 5,
    paddingRight: 24
  },
  achievementCollector: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 21
  },
  achievementCollectorLabel: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 10,
    fontWeight: "700",
    lineHeight: 14,
    textTransform: "uppercase"
  },
  achievementContent: {
    flex: 1,
    justifyContent: "space-between",
    padding: 26
  },
  achievementCopy: {
    gap: 11
  },
  achievementDate: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 3
  },
  achievementDescription: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 14,
    lineHeight: 20,
    maxWidth: "90%"
  },
  achievementEmptyCard: {
    backgroundColor: "#F4F2ED",
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    padding: 20
  },
  achievementEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 15,
    textTransform: "uppercase"
  },
  achievementFallbackTexture: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.025)",
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 24,
    borderWidth: 18
  },
  achievementFooter: {
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "space-between"
  },
  achievementImage: {
    borderRadius: 24
  },
  achievementFrame: {
    backgroundColor: "#1D2921",
    borderRadius: 24,
    elevation: 3,
    shadowColor: "#17150F",
    shadowOffset: { height: 5, width: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 12
  },
  achievementOverlay: {
    ...StyleSheet.absoluteFillObject
  },
  achievementPagination: {
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 2,
    paddingTop: 2
  },
  achievementPaginationSegment: {
    backgroundColor: "#DDD9D0",
    borderRadius: 999,
    flex: 1,
    height: 3
  },
  achievementPaginationSegmentActive: {
    backgroundColor: "#4F6748"
  },
  achievementSeal: {
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 16,
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 7,
    textTransform: "uppercase"
  },
  achievementTitle: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "700",
    lineHeight: 36
  },
  achievementScientificName: {
    color: "rgba(255,255,255,0.61)",
    fontSize: 12,
    fontStyle: "italic",
    lineHeight: 16
  },
  achievementTaxonBlock: {
    gap: 1,
    marginBottom: 2
  },
  achievementTaxonName: {
    color: "rgba(255,255,255,0.84)",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19
  },
  achievementTopline: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10
  },
  avatarEditButton: {
    alignItems: "center",
    backgroundColor: "#4F6748",
    borderColor: "#FFFEFC",
    borderRadius: 18,
    borderWidth: 3,
    bottom: -2,
    height: 36,
    justifyContent: "center",
    position: "absolute",
    right: -2,
    width: 36
  },
  avatarWrap: {
    borderRadius: 46,
    elevation: 2,
    position: "relative",
    shadowColor: "#211E19",
    shadowOffset: { height: 3, width: 0 },
    shadowOpacity: 0.1,
    shadowRadius: 7
  },
  avatarFallback: {
    alignItems: "center",
    backgroundColor: "#E4EBDD",
    borderColor: colors.border,
    borderRadius: 46,
    borderWidth: 1,
    height: 92,
    justifyContent: "center",
    width: 92
  },
  avatarImage: {
    backgroundColor: "#EEE9DF",
    borderColor: colors.border,
    borderRadius: 46,
    borderWidth: 1,
    height: 92,
    width: 92
  },
  avatarInitials: {
    color: "#4F6748",
    fontSize: 27,
    fontWeight: "700",
    lineHeight: 32
  },
  cameraGlyph: {
    alignItems: "center",
    borderColor: "#FFFFFF",
    borderRadius: 3,
    borderWidth: 1.6,
    height: 13,
    justifyContent: "center",
    width: 17
  },
  cameraLens: {
    borderColor: "#FFFFFF",
    borderRadius: 3,
    borderWidth: 1.4,
    height: 6,
    width: 6
  },
  compactStatCard: {
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 78,
    paddingHorizontal: 6,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.05,
    shadowRadius: 7
  },
  compactStatLabel: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 13,
    textAlign: "center"
  },
  compactStatsRow: {
    flexDirection: "row",
    gap: 8
  },
  compactStatValue: {
    color: colors.text,
    fontSize: 21,
    fontWeight: "700",
    lineHeight: 25
  },
  devBlock: {
    gap: 8
  },
  emptyAction: {
    alignSelf: "flex-start",
    borderBottomColor: colors.accent,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    paddingVertical: 4
  },
  emptyActionText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "700"
  },
  emptyRecentCard: {
    backgroundColor: "#FFFFFF",
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 22
  },
  errorCard: {
    backgroundColor: "#FFFDFC",
    borderColor: "#E8D5D0",
    borderRadius: 14,
    borderWidth: 1,
    gap: 6,
    padding: 14
  },
  eyebrow: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 15,
    textTransform: "uppercase"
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
  loadingAvatar: {
    borderRadius: 46,
    height: 92,
    width: 92
  },
  loadingBlock: {
    backgroundColor: "#EEEAE2"
  },
  loadingCompactStat: {
    borderRadius: 16,
    flex: 1,
    height: 78
  },
  loadingIdentity: {
    alignItems: "center",
    gap: 10
  },
  loadingIndicator: {
    marginTop: -62
  },
  loadingMember: {
    borderRadius: 5,
    height: 14,
    width: 116
  },
  loadingName: {
    borderRadius: 7,
    height: 28,
    width: 154
  },
  loadingPrimaryStat: {
    borderRadius: 20,
    height: 122
  },
  loadingScore: {
    borderRadius: 18,
    height: 132
  },
  loadingState: {
    gap: 14
  },
  memberSince: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  profileContent: {
    gap: 14,
    paddingBottom: 44,
    paddingHorizontal: 16,
    paddingTop: 8
  },
  profileHeader: {
    alignItems: "center",
    gap: 4,
    paddingVertical: 0
  },
  profileName: {
    color: colors.text,
    fontSize: 26,
    fontWeight: "700",
    lineHeight: 31,
    marginTop: 2,
    textAlign: "center"
  },
  pressed: {
    opacity: 0.72
  },
  recentDate: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16
  },
  recentEncounterRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 92,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  recentEncounterDivider: {
    borderBottomColor: "#EEE9E1",
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  recentEncounterText: {
    flex: 1,
    gap: 3,
    minWidth: 0
  },
  recentList: {
    backgroundColor: "#FFFFFF",
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    overflow: "hidden"
  },
  retryText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "700"
  },
  rowChevron: {
    color: colors.muted,
    fontSize: 24,
    fontWeight: "300"
  },
  screenTitle: {
    color: colors.text,
    fontSize: 29,
    fontWeight: "700",
    lineHeight: 34
  },
  seenScoreCard: {
    backgroundColor: "#FFFFFF",
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    elevation: 1,
    gap: 4,
    padding: 16,
    shadowColor: "#211E19",
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.04,
    shadowRadius: 7
  },
  seenScoreValue: {
    color: "#4F6748",
    fontSize: 32,
    fontWeight: "700",
    lineHeight: 37
  },
  seenScoreClarification: {
    color: "#9B9892",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 1
  },
  seenScoreDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    maxWidth: 330
  },
  shareAchievementButton: {
    alignItems: "center",
    backgroundColor: "#EEEAE4",
    borderRadius: 14,
    justifyContent: "center",
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 16
  },
  shareAchievementText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  taxonMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  sectionTitle: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 16,
    textTransform: "uppercase"
  },
  sectionAction: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "700"
  },
  sectionActionPressed: {
    opacity: 0.55
  },
  sectionHeadingRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between"
  },
  recentSectionBlock: {
    marginTop: 10
  },
  sectionErrorCard: {
    backgroundColor: "#FFFFFF",
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 18
  },
  sectionBlock: {
    gap: 10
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
    paddingTop: 8
  },
  speciesStatCard: {
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    elevation: 2,
    justifyContent: "center",
    minHeight: 122,
    padding: 14,
    shadowColor: "#211E19",
    shadowOffset: { height: 3, width: 0 },
    shadowOpacity: 0.06,
    shadowRadius: 9
  },
  speciesStatLabel: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 19
  },
  speciesStatValue: {
    color: colors.text,
    fontSize: 46,
    fontWeight: "700",
    lineHeight: 52
  },
  uploadStatus: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center"
  }
});
