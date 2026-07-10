import { StyleSheet, Text, View } from "react-native";

type Props = {
  label: string | null | undefined;
};

type BadgeTone = "common" | "difficult" | "easy" | "rare" | "unknown" | "veryRare";

const tones: Record<BadgeTone, { backgroundColor: string; color: string }> = {
  common: { backgroundColor: "#EEF2ED", color: "#526557" },
  difficult: { backgroundColor: "#FFF5DF", color: "#C47A12" },
  easy: { backgroundColor: "#E8F5EE", color: "#2E8B64" },
  rare: { backgroundColor: "#FFF0E3", color: "#D85F0B" },
  unknown: { backgroundColor: "#F0EEE9", color: "#6F6A63" },
  veryRare: { backgroundColor: "#FCEBEC", color: "#C63E43" }
};

export function DifficultyBadge({ label }: Props) {
  const displayLabel = label?.trim();

  if (!displayLabel) {
    return null;
  }

  const tone = tones[getBadgeTone(displayLabel)];

  return (
    <View style={[styles.badge, { backgroundColor: tone.backgroundColor }]}>
      <Text style={[styles.label, { color: tone.color }]}>{displayLabel}</Text>
    </View>
  );
}

function getBadgeTone(label: string): BadgeTone {
  const normalized = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (normalized === "muy raro" || normalized === "very rare") {
    return "veryRare";
  }

  if (normalized === "raro" || normalized === "rare") {
    return "rare";
  }

  if (normalized === "dificil" || normalized === "difficult") {
    return "difficult";
  }

  if (normalized === "facil" || normalized === "easy") {
    return "easy";
  }

  if (normalized === "comun" || normalized === "common") {
    return "common";
  }

  return "unknown";
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 16
  }
});
