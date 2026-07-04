import { StyleSheet } from "react-native";

export const colors = {
  accent: "#59684F",
  background: "#FAF8F3",
  border: "#E6DFD2",
  card: "#FFFFFF",
  muted: "#746D63",
  text: "#1D1A16"
};

export const sharedStyles = StyleSheet.create({
  center: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 24
  },
  container: {
    backgroundColor: colors.background,
    flex: 1
  },
  content: {
    gap: 14,
    padding: 16,
    paddingBottom: 28
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    padding: 16
  },
  error: {
    color: "#8F3229",
    fontSize: 14,
    lineHeight: 20
  },
  hint: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20
  },
  label: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600"
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: "700",
    lineHeight: 32
  }
});
