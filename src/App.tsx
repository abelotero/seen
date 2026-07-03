import { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { supabase } from "./lib/supabase";
import { AppNavigator } from "./navigation/AppNavigator";
import { AuthScreen } from "./screens/AuthScreen";
import { colors } from "./screens/styles";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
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
      {session ? <AppNavigator /> : <AuthScreen />}
    </SafeAreaProvider>
  );
}
