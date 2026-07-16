import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CollectionScreen } from "../screens/CollectionScreen";
import { EncounterDetailScreen } from "../screens/EncounterDetailScreen";
import { EncountersHistoryScreen } from "../screens/EncountersHistoryScreen";
import { MapScreen } from "../screens/MapScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { RegisterScreen } from "../screens/RegisterScreen";
import { SpeciesDetailScreen } from "../screens/SpeciesDetailScreen";
import { SpeciesScreen } from "../screens/SpeciesScreen";
import { colors } from "../screens/styles";

export type RootTabParamList = {
  Map: { focusEncounterId?: string } | undefined;
  EncounterDetail: {
    encounterId: string;
    returnTo?: "EncountersHistory" | "Map";
  };
  EncountersHistory: undefined;
  Species: undefined;
  SpeciesDetail: {
    taxonId: string;
    returnTo?: "Collection" | "Species";
  };
  Register:
    | {
        country?: string;
        latitude?: number;
        locationName?: string;
        longitude?: number;
        taxonId?: string;
      }
    | undefined;
  Collection: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

export function AppNavigator() {
  const insets = useSafeAreaInsets();

  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.background
          },
          headerTintColor: colors.text,
          tabBarActiveTintColor: "#2B3029",
          tabBarHideOnKeyboard: true,
          tabBarInactiveTintColor: "#96928D",
          tabBarIconStyle: styles.tabIconSlot,
          tabBarItemStyle: {
            justifyContent: "center",
            paddingTop: 2,
            transform: [{ translateY: 3 }]
          },
          tabBarStyle: {
            backgroundColor: "#FFFEFC",
            borderTopColor: "#EFede8",
            borderTopWidth: StyleSheet.hairlineWidth,
            height: 64 + insets.bottom,
            paddingBottom: Math.max(insets.bottom, 8),
            paddingTop: 6,
            shadowColor: "#201D18",
            shadowOffset: { height: -1, width: 0 },
            shadowOpacity: 0.02,
            shadowRadius: 5
          }
        }}
      >
        <Tab.Screen
          name="Map"
          component={MapScreen}
          options={{
            headerShown: false,
            title: "Mapa",
            tabBarIcon: ({ color, focused }) => (
              <TabIcon color={color} focused={focused} name="map" />
            ),
            tabBarLabel: ({ color, focused }) => (
              <TabLabel color={color} focused={focused} label="Mapa" />
            )
          }}
        />
        <Tab.Screen
          name="EncounterDetail"
          component={EncounterDetailScreen}
          options={{
            tabBarButton: () => null,
            tabBarItemStyle: styles.hiddenTabItem,
            title: "Avistamiento"
          }}
        />
        <Tab.Screen
          name="EncountersHistory"
          component={EncountersHistoryScreen}
          options={{
            headerShown: false,
            tabBarButton: () => null,
            tabBarItemStyle: styles.hiddenTabItem,
            title: "Avistamientos"
          }}
        />
        <Tab.Screen
          name="Species"
          component={SpeciesScreen}
          options={{
            headerShown: false,
            title: "Especies",
            tabBarIcon: ({ color, focused }) => (
              <TabIcon color={color} focused={focused} name="species" />
            ),
            tabBarLabel: ({ color, focused }) => (
              <TabLabel color={color} focused={focused} label="Especies" />
            )
          }}
        />
        <Tab.Screen
          name="SpeciesDetail"
          component={SpeciesDetailScreen}
          options={{
            tabBarButton: () => null,
            tabBarItemStyle: styles.hiddenTabItem,
            title: "Detalle"
          }}
        />
        <Tab.Screen
          name="Register"
          component={RegisterScreen}
          options={{
            headerShown: false,
            title: "Registrar",
            tabBarStyle: { display: "none" },
            tabBarIcon: () => <PrimaryTabIcon />,
            tabBarIconStyle: styles.primaryTabIconSlot,
            tabBarItemStyle: styles.primaryTabItem,
            tabBarLabel: () => null
          }}
        />
        <Tab.Screen
          name="Collection"
          component={CollectionScreen}
          options={{
            headerShown: false,
            title: "Colección",
            tabBarIcon: ({ color, focused }) => (
              <TabIcon color={color} focused={focused} name="collection" />
            ),
            tabBarLabel: ({ color, focused }) => (
              <TabLabel color={color} focused={focused} label="Colección" />
            )
          }}
        />
        <Tab.Screen
          name="Profile"
          component={ProfileScreen}
          options={({ navigation }) => {
            const state = navigation.getState();
            const activeRoute = state.routes[state.index];
            const encounterParams =
              activeRoute.name === "EncounterDetail"
                ? (activeRoute.params as
                    | RootTabParamList["EncounterDetail"]
                    | undefined)
                : undefined;
            const isProfileFlowActive =
              activeRoute.name === "EncountersHistory" ||
              encounterParams?.returnTo === "EncountersHistory";

            return {
              headerShown: false,
              title: "Perfil",
              tabBarIcon: ({ color, focused }) => (
                <TabIcon
                  color={isProfileFlowActive ? "#2B3029" : color}
                  focused={focused || isProfileFlowActive}
                  name="profile"
                />
              ),
              tabBarLabel: ({ color, focused }) => (
                <TabLabel
                  color={isProfileFlowActive ? "#2B3029" : color}
                  focused={focused || isProfileFlowActive}
                  label="Perfil"
                />
              )
            };
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

function TabLabel({
  color,
  focused,
  label
}: {
  color: string;
  focused: boolean;
  label: string;
}) {
  return (
    <Text
      numberOfLines={1}
      style={[
        styles.tabLabel,
        focused ? styles.tabLabelActive : undefined,
        { color }
      ]}
    >
      {label}
    </Text>
  );
}

type TabIconName = "collection" | "map" | "profile" | "species";

function TabIcon({
  color,
  focused,
  name
}: {
  color: string;
  focused: boolean;
  name: TabIconName;
}) {
  const strokeWidth = focused ? 1.8 : 1.45;

  if (name === "species") {
    return (
      <View
        style={[
          styles.compassIcon,
          { borderColor: color, borderWidth: strokeWidth }
        ]}
      >
        <View style={styles.compassNeedle}>
          <View
            style={[
              styles.compassNeedleNorth,
              { borderBottomColor: color }
            ]}
          />
          <View
            style={[
              styles.compassNeedleSouth,
              { borderTopColor: color }
            ]}
          />
        </View>
      </View>
    );
  }

  if (name === "collection") {
    return (
      <View style={styles.collectionGrid}>
        {[0, 1, 2, 3].map((cell) => (
          <View
            key={cell}
            style={[
              styles.collectionGridCell,
              { borderColor: color, borderWidth: strokeWidth }
            ]}
          />
        ))}
      </View>
    );
  }

  if (name === "profile") {
    return (
      <View style={styles.profileIcon}>
        <View
          style={[
            styles.profileHead,
            { borderColor: color, borderWidth: strokeWidth }
          ]}
        />
        <View
          style={[
            { borderColor: color, borderWidth: strokeWidth },
            styles.profileBody
          ]}
        />
      </View>
    );
  }

  return (
    <View style={styles.mapIcon}>
      <View
        style={[
          styles.mapPanel,
          { borderColor: color, borderWidth: strokeWidth },
          styles.mapPanelLeft
        ]}
      />
      <View
        style={[
          styles.mapPanel,
          styles.mapPanelCenter,
          { borderColor: color, borderWidth: strokeWidth }
        ]}
      />
      <View
        style={[
          styles.mapPanel,
          { borderColor: color, borderWidth: strokeWidth },
          styles.mapPanelRight
        ]}
      />
    </View>
  );
}

function PrimaryTabIcon() {
  return (
    <View style={styles.primaryButton}>
      <Text style={styles.primaryButtonText}>+</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  collectionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 3,
    height: 25,
    width: 25
  },
  collectionGridCell: {
    borderRadius: 2.5,
    height: 10,
    width: 10
  },
  compassIcon: {
    alignItems: "center",
    borderRadius: 13,
    height: 26,
    justifyContent: "center",
    width: 26
  },
  compassNeedle: {
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "36deg" }]
  },
  compassNeedleNorth: {
    borderLeftColor: "transparent",
    borderLeftWidth: 5,
    borderRightColor: "transparent",
    borderRightWidth: 5,
    borderBottomWidth: 9,
    height: 0,
    width: 0
  },
  compassNeedleSouth: {
    borderLeftColor: "transparent",
    borderLeftWidth: 5,
    borderRightColor: "transparent",
    borderRightWidth: 5,
    borderTopWidth: 9,
    height: 0,
    marginTop: -1,
    width: 0
  },
  hiddenTabItem: {
    display: "none"
  },
  mapIcon: {
    flexDirection: "row",
    height: 22,
    marginTop: 1,
    width: 25
  },
  mapPanel: {
    height: 19,
    width: 8
  },
  mapPanelCenter: {
    marginTop: 1.5,
    transform: [{ skewY: "-17deg" }]
  },
  mapPanelLeft: {
    borderBottomLeftRadius: 3,
    borderRightWidth: 0,
    borderTopLeftRadius: 3,
    marginTop: 1.5,
    transform: [{ skewY: "17deg" }]
  },
  mapPanelRight: {
    borderBottomRightRadius: 3,
    borderLeftWidth: 0,
    borderTopRightRadius: 3,
    marginTop: 1.5,
    transform: [{ skewY: "17deg" }]
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#1C1C1C",
    borderRadius: 26,
    height: 52,
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOffset: { height: 4, width: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 7,
    width: 52
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "300",
    lineHeight: 32,
    marginTop: -2,
    textAlign: "center"
  },
  primaryTabIconSlot: {
    height: 52,
    marginBottom: 0,
    transform: [{ translateY: -11 }],
    width: 52
  },
  primaryTabItem: {
    justifyContent: "flex-start",
    paddingTop: 0,
    transform: [{ translateY: 3 }]
  },
  profileBody: {
    borderBottomWidth: 0,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    height: 8,
    width: 20
  },
  profileHead: {
    borderRadius: 5.5,
    height: 11,
    width: 11
  },
  profileIcon: {
    alignItems: "center",
    gap: 4,
    height: 27,
    justifyContent: "center",
    width: 27
  },
  tabIconSlot: {
    height: 26,
    marginBottom: 3,
    width: 28
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: "500",
    lineHeight: 13,
    textAlign: "center"
  },
  tabLabelActive: {
    fontWeight: "600"
  }
});
