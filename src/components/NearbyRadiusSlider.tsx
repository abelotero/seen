import { useMemo, useState } from "react";
import {
  PanResponder,
  StyleSheet,
  Text,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  View
} from "react-native";

import { colors } from "../screens/styles";

export function NearbyRadiusSlider({
  onChange,
  value
}: {
  onChange: (value: number) => void;
  value: number;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const progress = Math.min(100, Math.max(0, value));

  function updateValueFromEvent(event: GestureResponderEvent) {
    if (trackWidth <= 0) {
      return;
    }

    const nextProgress = Math.min(
      1,
      Math.max(0, event.nativeEvent.locationX / trackWidth)
    );

    onChange(Math.round(nextProgress * 100));
  }

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: updateValueFromEvent,
        onPanResponderMove: updateValueFromEvent,
        onStartShouldSetPanResponder: () => true
      }),
    [trackWidth]
  );

  function handleLayout(event: LayoutChangeEvent) {
    setTrackWidth(event.nativeEvent.layout.width);
  }

  return (
    <View
      accessibilityLabel={`Radio ${value} kilómetros`}
      accessibilityRole="adjustable"
      style={styles.wrap}
    >
      <View
        onLayout={handleLayout}
        style={styles.hitArea}
        {...panResponder.panHandlers}
      >
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress}%` }]} />
          <View style={[styles.thumb, { left: `${progress}%` }]} />
        </View>
      </View>
      <View style={styles.labels}>
        <Text style={styles.label}>0 km</Text>
        <Text style={styles.label}>100 km</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    backgroundColor: colors.accent,
    borderRadius: 999,
    height: 3,
    left: 0,
    position: "absolute",
    top: 0
  },
  hitArea: {
    justifyContent: "center",
    minHeight: 34
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16
  },
  labels: {
    flexDirection: "row",
    justifyContent: "space-between"
  },
  thumb: {
    backgroundColor: colors.accent,
    borderColor: colors.card,
    borderRadius: 9,
    borderWidth: 1,
    height: 18,
    marginLeft: -9,
    marginTop: -8,
    position: "absolute",
    top: 0,
    width: 18
  },
  track: {
    backgroundColor: colors.border,
    borderRadius: 999,
    height: 3,
    justifyContent: "center",
    position: "relative"
  },
  wrap: {
    gap: 2
  }
});
