import DateTimePicker, {
  DateTimePickerEvent
} from "@react-native-community/datetimepicker";
import { useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";

import {
  formatDateForSupabase,
  parseDateSeen
} from "../lib/date";
import { colors, sharedStyles } from "../screens/styles";

const DATE_PICKER_LOCALE = "es-ES";

type Props = {
  label: string;
  onChange: (value: string) => void;
  value: string;
  variant?: "default" | "pill";
};

export function DateField({
  label,
  onChange,
  value,
  variant = "default"
}: Props) {
  const [isPickerVisible, setIsPickerVisible] = useState(false);
  const [pendingDate, setPendingDate] = useState<Date | null>(null);
  const selectedDate = parseDateSeen(value) ?? new Date();
  const pickerDate = pendingDate ?? selectedDate;
  const displayValue = value.trim() || "Seleccionar fecha";

  function handleDateChange(event: DateTimePickerEvent, date?: Date) {
    if (event.type === "dismissed") {
      setIsPickerVisible(false);
      return;
    }

    if (date) {
      if (Platform.OS === "ios") {
        setPendingDate(date);
      } else {
        onChange(formatDateForSupabase(date));
      }
    }

    if (Platform.OS === "android") {
      setIsPickerVisible(false);
    }
  }

  function handleOpenPicker() {
    setPendingDate(selectedDate);
    setIsPickerVisible(true);
  }

  function handleCancelPicker() {
    setPendingDate(null);
    setIsPickerVisible(false);
  }

  function handleConfirmPicker() {
    onChange(formatDateForSupabase(pickerDate));
    setPendingDate(null);
    setIsPickerVisible(false);
  }

  if (Platform.OS === "web") {
    return (
      <View style={styles.field}>
        <Text style={sharedStyles.label}>{label}</Text>
        <TextInput
          autoCapitalize="none"
          onChangeText={onChange}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.muted}
          style={[styles.input, variant === "pill" ? styles.pillInput : undefined]}
          value={value}
        />
      </View>
    );
  }

  return (
    <View style={styles.field}>
      <Text style={sharedStyles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={handleOpenPicker}
        style={({ pressed }) => [
          styles.input,
          variant === "pill" ? styles.pillInput : undefined,
          styles.pressableInput,
          pressed ? styles.pressed : undefined
        ]}
      >
        <Text
          style={[
            styles.valueText,
            value.trim() ? undefined : styles.placeholderText
          ]}
        >
          {displayValue}
        </Text>
      </Pressable>

      {isPickerVisible ? (
        Platform.OS === "ios" ? (
          <Modal
            animationType="fade"
            onRequestClose={handleCancelPicker}
            transparent
            visible
          >
            <Pressable
              accessibilityRole="button"
              onPress={handleCancelPicker}
              style={styles.modalBackdrop}
            >
              <Pressable onPress={() => undefined} style={styles.modalCard}>
                <Text style={styles.modalTitle}>Seleccionar fecha</Text>
                <DateTimePicker
                  display="spinner"
                  locale={DATE_PICKER_LOCALE}
                  mode="date"
                  onChange={handleDateChange}
                  style={styles.iosPicker}
                  value={pickerDate}
                />
                <View style={styles.pickerActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleCancelPicker}
                    style={({ pressed }) => [
                      styles.pickerAction,
                      pressed ? styles.pressed : undefined
                    ]}
                  >
                    <Text style={styles.cancelText}>Cancelar</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleConfirmPicker}
                    style={({ pressed }) => [
                      styles.pickerAction,
                      pressed ? styles.pressed : undefined
                    ]}
                  >
                    <Text style={styles.okText}>Confirmar</Text>
                  </Pressable>
                </View>
              </Pressable>
            </Pressable>
          </Modal>
        ) : (
          <DateTimePicker
            display="default"
            mode="date"
            onChange={handleDateChange}
            value={pickerDate}
          />
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cancelText: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: "700"
  },
  okText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "700"
  },
  pickerAction: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 36,
    paddingHorizontal: 4
  },
  pickerActions: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between"
  },
  field: {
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
  iosPicker: {
    height: 170
  },
  modalBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(25, 24, 22, 0.28)",
    flex: 1,
    justifyContent: "center",
    padding: 24
  },
  modalCard: {
    backgroundColor: "#FFFEFC",
    borderRadius: 18,
    maxWidth: 420,
    padding: 18,
    width: "100%"
  },
  modalTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24,
    textAlign: "center"
  },
  pillInput: {
    backgroundColor: "#EFEBE5",
    borderRadius: 26,
    borderWidth: 0,
    minHeight: 52,
    paddingHorizontal: 18
  },
  placeholderText: {
    color: colors.muted
  },
  pressableInput: {
    justifyContent: "center"
  },
  pressed: {
    opacity: 0.75
  },
  valueText: {
    color: colors.text,
    fontSize: 16
  }
});
