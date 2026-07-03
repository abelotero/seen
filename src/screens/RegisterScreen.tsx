import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors, sharedStyles } from "./styles";

export function RegisterScreen() {
  return (
    <SafeAreaView edges={["left", "right"]} style={sharedStyles.container}>
      <View style={sharedStyles.center}>
        <View style={[sharedStyles.card, styles.card]}>
          <Text style={styles.title}>Registrar avistamiento</Text>
          <Text style={sharedStyles.hint}>
            Esta será la entrada para guardar una especie vista en libertad.
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
    maxWidth: 420,
    width: "100%"
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30
  }
});
