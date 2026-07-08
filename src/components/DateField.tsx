import DateTimePicker, {
  DateTimePickerEvent
} from "@react-native-community/datetimepicker";
import { useState } from "react";
import {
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
};

export function DateField({ label, onChange, value }: Props) {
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
          style={styles.input}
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
        <View style={styles.pickerContainer}>
          <DateTimePicker
            display={Platform.OS === "ios" ? "spinner" : "default"}
            locale={Platform.OS === "ios" ? DATE_PICKER_LOCALE : undefined}
            mode="date"
            onChange={handleDateChange}
            style={Platform.OS === "ios" ? styles.iosPicker : undefined}
            value={pickerDate}
          />
          {Platform.OS === "ios" ? (
            <View style={styles.pickerActions}>
              <Pressable
                accessibilityRole="button"
                onPress={handleCancelPicker}
                style={({ pressed }) => [
                  styles.pickerAction,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.cancelText}>Cerrar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleConfirmPicker}
                style={({ pressed }) => [
                  styles.pickerAction,
                  pressed ? styles.pressed : undefined
                ]}
              >
                <Text style={styles.okText}>OK</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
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
    height: 150,
    marginVertical: -8
  },
  pickerContainer: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6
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
