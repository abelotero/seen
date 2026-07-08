import { Session } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { supabase } from "./lib/supabase";
import { AppNavigator } from "./navigation/AppNavigator";
import { AuthScreen } from "./screens/AuthScreen";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import { colors } from "./screens/styles";

const ONBOARDING_STORAGE_KEY = "seen:onboarding:v1";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.auth.getSession(),
      AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
    ]).then(([{ data }, onboardingValue]) => {
      setSession(data.session);
      setHasSeenOnboarding(onboardingValue === "true");
      setIsLoading(false);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setIsLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleCompleteOnboarding() {
    await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
    setHasSeenOnboarding(true);
  }

  if (isLoading) {
    return (
      <SafeAreaProvider>
        <View
          style={{
            alignItems: "center",
            backgroundColor: colors.background,
            flex: 1,
            justifyContent: "center"
          }}
        >
          <ActivityIndicator color={colors.accent} />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      {session ? (
        <AppNavigator />
      ) : hasSeenOnboarding ? (
        <AuthScreen />
      ) : (
        <OnboardingScreen onComplete={handleCompleteOnboarding} />
      )}
    </SafeAreaProvider>
  );
}
