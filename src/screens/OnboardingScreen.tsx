import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets
} from "react-native-safe-area-context";

import { colors, sharedStyles } from "./styles";

type Props = {
  onComplete: () => void;
};

const slides = [
  {
    title: "Tu colección de fauna en libertad",
    text: "Guarda las especies que has visto y construye un recuerdo vivo de tus viajes."
  },
  {
    title: "Registra avistamientos",
    text: "Añade especie, lugar, país y fecha. Cada encuentro queda guardado en tu mapa Seen."
  },
  {
    title: "Completa colecciones",
    text: "Sigue tu progreso en tortugas marinas, primates, Big Five, Galápagos y más."
  }
];

export function OnboardingScreen({ onComplete }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom: Math.max(insets.bottom + 24, 32),
            paddingTop: Math.max(insets.top + 16, 32)
          }
        ]}
      >
        <View style={styles.topBar}>
          <Text style={styles.brand}>Seen</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onComplete}
            style={({ pressed }) => [
              styles.skipButton,
              pressed ? styles.pressed : undefined
            ]}
          >
            <Text style={styles.skipButtonText}>Saltar</Text>
          </Pressable>
        </View>

        <View style={styles.hero}>
          <Text style={styles.title}>Tu archivo personal de vida salvaje</Text>
          <Text style={styles.subtitle}>
            Una forma tranquila de recordar los animales que has visto en
            libertad.
          </Text>
        </View>

        <View style={styles.slideList}>
          {slides.map((slide, index) => (
            <View key={slide.title} style={[sharedStyles.card, styles.slideCard]}>
              <Text style={styles.slideNumber}>0{index + 1}</Text>
              <Text style={styles.slideTitle}>{slide.title}</Text>
              <Text style={styles.slideText}>{slide.text}</Text>
            </View>
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={onComplete}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed ? styles.pressed : undefined
          ]}
        >
          <Text style={styles.primaryButtonText}>Empezar</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  brand: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 28
  },
  content: {
    gap: 22,
    paddingHorizontal: 16
  },
  hero: {
    gap: 8,
    paddingTop: 8
  },
  pressed: {
    opacity: 0.75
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
  skipButton: {
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 4
  },
  skipButtonText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700"
  },
  slideCard: {
    gap: 8
  },
  slideList: {
    gap: 10
  },
  slideNumber: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18
  },
  slideText: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21
  },
  slideTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "700",
    lineHeight: 25
  },
  subtitle: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 23
  },
  title: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "700",
    lineHeight: 36
  },
  topBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between"
  }
});
