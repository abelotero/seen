import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { RootTabParamList } from "../navigation/AppNavigator";
import { colors, sharedStyles } from "./styles";

type Props = BottomTabScreenProps<RootTabParamList, "Map">;

export function MapScreen({ navigation }: Props) {
  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <View style={sharedStyles.center}>
        <View style={[sharedStyles.card, styles.emptyCard]}>
          <Text style={styles.title}>Tu mapa Seen está vacío</Text>
          <Text style={sharedStyles.hint}>
            Los avistamientos aparecerán aquí cuando empieces a registrarlos.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate("Register")}
            style={({ pressed }) => [
              styles.button,
              pressed ? styles.pressed : undefined
            ]}
          >
            <Text style={styles.buttonText}>Registrar avistamiento</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 8,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 18
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700"
  },
  emptyCard: {
    gap: 14,
    maxWidth: 420,
    width: "100%"
  },
  pressed: {
    opacity: 0.78
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30
  }
});
