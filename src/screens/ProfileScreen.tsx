import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";
import { Profile, ProfileStats } from "../types/database";
import { colors, sharedStyles } from "./styles";

const emptyStats: ProfileStats = {
  completed_collections: 0,
  countries_seen: 0,
  encounters_count: 0,
  seen_score: 0,
  species_seen: 0
};

export function ProfileScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<ProfileStats>(emptyStats);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setErrorMessage(userError?.message ?? "No se encontró la sesión.");
      setIsLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("user_id, display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      setErrorMessage(error.message);
    } else {
      setProfile((data as Profile | null) ?? {
        display_name: user.email ?? "Seen",
        user_id: user.id
      });
    }

    const { data: statsData } = await supabase
      .from("user_profile_stats")
      .select(
        "taxa_seen_count, countries_count, encounters_count, collections_completed_count, seen_score"
      )
      .eq("user_id", user.id)
      .maybeSingle();

    if (statsData) {
      setStats({
        completed_collections:
          Number(statsData.collections_completed_count) ||
          emptyStats.completed_collections,
        countries_seen: Number(statsData.countries_count) || emptyStats.countries_seen,
        encounters_count:
          Number(statsData.encounters_count) || emptyStats.encounters_count,
        seen_score: Number(statsData.seen_score) || emptyStats.seen_score,
        species_seen: Number(statsData.taxa_seen_count) || emptyStats.species_seen
      });
    } else {
      setStats(emptyStats);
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

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView contentContainerStyle={sharedStyles.content}>
        {isLoading ? (
          <View style={sharedStyles.card}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <>
            <View style={sharedStyles.card}>
              <Text style={styles.name}>
                {profile?.display_name ?? "Perfil Seen"}
              </Text>
              {errorMessage ? (
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {errorMessage}
                </Text>
              ) : null}
            </View>

            <View style={sharedStyles.card}>
              <StatRow label="especies vistas" value={stats.species_seen} />
              <StatRow label="países" value={stats.countries_seen} />
              <StatRow label="avistamientos" value={stats.encounters_count} />
              <StatRow
                label="colecciones completadas"
                value={stats.completed_collections}
              />
              <View style={styles.scoreRow}>
                <Text style={styles.scoreLabel}>Seen Score</Text>
                <Text style={styles.scoreValue}>{stats.seen_score}</Text>
              </View>
            </View>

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
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatRow({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 34
  },
  pressed: {
    opacity: 0.72
  },
  scoreLabel: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700"
  },
  scoreRow: {
    alignItems: "center",
    borderTopColor: colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 14
  },
  scoreValue: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700"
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
  statLabel: {
    color: colors.muted,
    flex: 1,
    fontSize: 16
  },
  statRow: {
    alignItems: "baseline",
    flexDirection: "row",
    gap: 10,
    paddingVertical: 8
  },
  statValue: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    minWidth: 30
  }
});
