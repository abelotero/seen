import { ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";

import { RecentUserAchievement } from "../lib/achievements";
import { colors } from "../screens/styles";

type AchievementCardMode = "profile" | "unlock";

type Props = {
  achievement: RecentUserAchievement;
  collectorName: string;
  mode?: AchievementCardMode;
  onShare?: () => void;
  showShareAction?: boolean;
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
  collection: {
    accent: "#E1D7B7",
    background: "#253328",
    overlay: "rgba(20, 36, 25, 0.61)"
  },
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

export function AchievementCard({
  achievement,
  collectorName,
  mode = "profile",
  onShare,
  showShareAction = false
}: Props) {
  const visual = achievementVisuals[achievement.cardVariant];
  const isUnlock = mode === "unlock";
  const content = (
    <View style={[styles.content, isUnlock ? styles.contentUnlock : undefined]}>
      <View style={styles.topline}>
        <Text style={[styles.eyebrow, { color: visual.accent }]}>Logro</Text>
        <View style={[styles.accentLine, { backgroundColor: visual.accent }]} />
      </View>

      <View style={[styles.copy, isUnlock ? styles.copyUnlock : undefined]}>
        {achievement.collectionName ? (
          <Text style={[styles.collectionName, { color: visual.accent }]}>
            {achievement.collectionName}
          </Text>
        ) : null}
        {achievement.commonName ? (
          <View style={styles.taxonBlock}>
            <Text style={styles.taxonName}>{achievement.commonName}</Text>
            {achievement.scientificName ? (
              <Text style={styles.scientificName}>
                {achievement.scientificName}
              </Text>
            ) : null}
          </View>
        ) : null}
        <Text
          adjustsFontSizeToFit
          numberOfLines={3}
          style={[styles.title, isUnlock ? styles.titleUnlock : undefined]}
        >
          {achievement.title}
        </Text>
        <Text style={[styles.description, isUnlock ? styles.descriptionUnlock : undefined]}>
          {achievement.description}
        </Text>
      </View>

      <View style={styles.footer}>
        <View>
          <Text style={styles.collectorLabel}>Coleccionista</Text>
          <Text style={styles.collector}>{collectorName}</Text>
          <Text style={styles.date}>{formatAchievementDate(achievement.earnedOn)}</Text>
        </View>
        <Text style={styles.seal}>Seen</Text>
      </View>
    </View>
  );

  return (
    <View
      accessibilityLabel={`Logro: ${achievement.title}`}
      style={styles.root}
    >
      <View style={styles.frame}>
        {achievement.imageUrl ? (
          <ImageBackground
            imageStyle={styles.image}
            resizeMode="cover"
            source={{ uri: achievement.imageUrl }}
            style={[
              styles.card,
              isUnlock ? styles.cardUnlock : undefined,
              { backgroundColor: visual.background }
            ]}
          >
            <View
              style={[styles.overlay, { backgroundColor: visual.overlay }]}
            />
            {content}
          </ImageBackground>
        ) : (
          <View
            style={[
              styles.card,
              isUnlock ? styles.cardUnlock : undefined,
              { backgroundColor: visual.background }
            ]}
          >
            <View style={styles.fallbackTexture} />
            {content}
          </View>
        )}
      </View>

      {showShareAction && onShare ? (
        <Pressable
          accessibilityLabel={`Compartir logro ${achievement.title}`}
          accessibilityRole="button"
          onPress={onShare}
          style={({ pressed }) => [
            styles.shareButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.shareText}>Compartir logro</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function formatAchievementDate(value: string | null | undefined) {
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

const styles = StyleSheet.create({
  accentLine: {
    borderRadius: 999,
    height: 2,
    opacity: 0.72,
    width: 38
  },
  card: {
    aspectRatio: 0.8,
    borderRadius: 24,
    justifyContent: "flex-end",
    overflow: "hidden"
  },
  cardUnlock: {
    aspectRatio: 1
  },
  collector: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 21
  },
  collectorLabel: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 10,
    fontWeight: "700",
    lineHeight: 14,
    textTransform: "uppercase"
  },
  collectionName: {
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 15,
    textTransform: "uppercase"
  },
  content: {
    flex: 1,
    justifyContent: "space-between",
    padding: 26
  },
  contentUnlock: {
    padding: 22
  },
  copy: {
    gap: 11
  },
  copyUnlock: {
    gap: 8
  },
  date: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 3
  },
  description: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 14,
    lineHeight: 20,
    maxWidth: "90%"
  },
  descriptionUnlock: {
    fontSize: 13,
    lineHeight: 18
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 15,
    textTransform: "uppercase"
  },
  fallbackTexture: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.025)",
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 24,
    borderWidth: 18
  },
  footer: {
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "space-between"
  },
  frame: {
    backgroundColor: "#1D2921",
    borderRadius: 24,
    elevation: 3,
    shadowColor: "#17150F",
    shadowOffset: { height: 5, width: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 12
  },
  image: {
    borderRadius: 24
  },
  overlay: {
    ...StyleSheet.absoluteFillObject
  },
  pressed: {
    opacity: 0.65
  },
  root: {
    width: "100%"
  },
  scientificName: {
    color: "rgba(255,255,255,0.61)",
    fontSize: 12,
    fontStyle: "italic",
    lineHeight: 16
  },
  seal: {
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
  shareButton: {
    alignItems: "center",
    backgroundColor: "#EEEAE4",
    borderRadius: 14,
    justifyContent: "center",
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 16
  },
  shareText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  taxonBlock: {
    gap: 1,
    marginBottom: 2
  },
  taxonName: {
    color: "rgba(255,255,255,0.84)",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19
  },
  title: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "700",
    lineHeight: 36
  },
  titleUnlock: {
    fontSize: 28,
    lineHeight: 32
  },
  topline: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10
  }
});
