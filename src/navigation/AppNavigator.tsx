import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CollectionScreen } from "../screens/CollectionScreen";
import { EncounterDetailScreen } from "../screens/EncounterDetailScreen";
import { MapScreen } from "../screens/MapScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { RegisterScreen } from "../screens/RegisterScreen";
import { SpeciesDetailScreen } from "../screens/SpeciesDetailScreen";
import { SpeciesScreen } from "../screens/SpeciesScreen";
import { colors } from "../screens/styles";

export type RootTabParamList = {
  Map: undefined;
  EncounterDetail: { encounterId: string };
  Species: undefined;
  SpeciesDetail: { taxonId: string };
  Register: { taxonId?: string } | undefined;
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
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.muted,
          tabBarIcon: () => null,
          tabBarIconStyle: styles.hiddenIcon,
          tabBarItemStyle: {
            justifyContent: "center",
            paddingTop: 0
          },
          tabBarStyle: {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            height: 62 + insets.bottom,
            paddingBottom: Math.max(insets.bottom, 8),
            paddingTop: 4
          }
        }}
      >
        <Tab.Screen
          name="Map"
          component={MapScreen}
          options={{
            title: "Mapa",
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
          name="Species"
          component={SpeciesScreen}
          options={{
            headerShown: false,
            title: "Especies",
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
            title: "Registrar",
            tabBarLabel: ({ color, focused }) => (
              <TabLabel color={color} focused={focused} isPrimary label="+" />
            )
          }}
        />
        <Tab.Screen
          name="Collection"
          component={CollectionScreen}
          options={{
            title: "Colección",
            tabBarLabel: ({ color, focused }) => (
              <TabLabel color={color} focused={focused} label="Colección" />
            )
          }}
        />
        <Tab.Screen
          name="Profile"
          component={ProfileScreen}
          options={{
            title: "Perfil",
            tabBarLabel: ({ color, focused }) => (
              <TabLabel color={color} focused={focused} label="Perfil" />
            )
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

function TabLabel({
  color,
  focused,
  isPrimary = false,
  label
}: {
  color: string;
  focused: boolean;
  isPrimary?: boolean;
  label: string;
}) {
  return (
    <Text
      numberOfLines={1}
      style={[
        styles.tabLabel,
        focused ? styles.tabLabelActive : undefined,
        isPrimary ? styles.primaryTabLabel : undefined,
        { color }
      ]}
    >
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  hiddenIcon: {
    display: "none",
    height: 0,
    width: 0
  },
  hiddenTabItem: {
    display: "none"
  },
  primaryTabLabel: {
    fontSize: 22,
    lineHeight: 24
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 14,
    textAlign: "center"
  },
  tabLabelActive: {
    fontWeight: "800"
  }
});
