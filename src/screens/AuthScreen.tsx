import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { colors, sharedStyles } from "./styles";

type AuthMode = "login" | "signup";

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSignup = mode === "signup";

  async function handleSubmit() {
    const normalizedEmail = email.trim().toLowerCase();
    setErrorMessage(null);

    if (!isSupabaseConfigured) {
      setErrorMessage(
        "Crea un archivo .env con EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    if (!normalizedEmail || !password || (isSignup && !displayName.trim())) {
      setErrorMessage("Completa todos los campos.");
      return;
    }

    setIsSubmitting(true);

    try {
      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: {
              display_name: displayName.trim()
            }
          }
        });

        if (error) {
          throw error;
        }

        if (!data.user) {
          throw new Error("No se pudo crear la cuenta.");
        }

        const { error: profileError } = await supabase
          .from("profiles")
          .upsert({
            display_name: displayName.trim(),
            user_id: data.user.id
          }, {
            onConflict: "user_id"
          });

        if (profileError) {
          throw profileError;
        }

        if (!data.session) {
          throw new Error(
            "La cuenta se creó, pero Supabase no devolvió sesión. Desactiva la confirmación por email para entrar directamente."
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password
        });

        if (error) {
          throw error;
        }
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudo completar la autenticación."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setErrorMessage(null);
  }

  return (
    <SafeAreaView style={sharedStyles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        <View style={styles.wrapper}>
          <View style={styles.header}>
            <Text style={styles.brand}>Seen</Text>
            <Text style={styles.subtitle}>
              Tu colección personal de fauna observada en libertad.
            </Text>
          </View>

          <View style={styles.segmentedControl}>
            <Pressable
              accessibilityRole="button"
              onPress={() => switchMode("login")}
              style={[
                styles.segment,
                !isSignup ? styles.segmentActive : undefined
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  !isSignup ? styles.segmentTextActive : undefined
                ]}
              >
                Entrar
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => switchMode("signup")}
              style={[
                styles.segment,
                isSignup ? styles.segmentActive : undefined
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  isSignup ? styles.segmentTextActive : undefined
                ]}
              >
                Crear cuenta
              </Text>
            </Pressable>
          </View>

          <View style={styles.form}>
            {isSignup ? (
              <View style={styles.field}>
                <Text style={sharedStyles.label}>Nombre</Text>
                <TextInput
                  autoCapitalize="words"
                  onChangeText={setDisplayName}
                  placeholder="Tu nombre"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  value={displayName}
                />
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={sharedStyles.label}>Email</Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="tu@email.com"
                placeholderTextColor={colors.muted}
                style={styles.input}
                textContentType="emailAddress"
                value={email}
              />
            </View>

            <View style={styles.field}>
              <Text style={sharedStyles.label}>Contraseña</Text>
              <TextInput
                autoCapitalize="none"
                onChangeText={setPassword}
                placeholder="Contraseña"
                placeholderTextColor={colors.muted}
                secureTextEntry
                style={styles.input}
                textContentType={isSignup ? "newPassword" : "password"}
                value={password}
              />
            </View>

            {errorMessage ? (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {errorMessage}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed || isSubmitting ? styles.pressed : undefined
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {isSignup ? "Crear cuenta" : "Entrar"}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  brand: {
    color: colors.text,
    fontSize: 42,
    fontWeight: "700"
  },
  field: {
    gap: 8
  },
  form: {
    gap: 16
  },
  header: {
    gap: 8
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14
  },
  keyboardView: {
    flex: 1
  },
  pressed: {
    opacity: 0.78
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 18
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700"
  },
  segment: {
    alignItems: "center",
    borderRadius: 8,
    flex: 1,
    paddingVertical: 10
  },
  segmentActive: {
    backgroundColor: colors.card
  },
  segmentedControl: {
    backgroundColor: "#EFE9DD",
    borderRadius: 8,
    flexDirection: "row",
    gap: 4,
    padding: 4
  },
  segmentText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700"
  },
  segmentTextActive: {
    color: colors.text
  },
  subtitle: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 22
  },
  wrapper: {
    flex: 1,
    gap: 28,
    justifyContent: "center",
    padding: 24
  }
});
