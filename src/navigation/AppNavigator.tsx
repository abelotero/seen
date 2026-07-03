import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";

import { CollectionScreen } from "../screens/CollectionScreen";
import { MapScreen } from "../screens/MapScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { RegisterScreen } from "../screens/RegisterScreen";
import { SpeciesScreen } from "../screens/SpeciesScreen";
import { colors } from "../screens/styles";

export type RootTabParamList = {
  Map: undefined;
  Species: undefined;
  Register: undefined;
  Collection: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

export function AppNavigator() {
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
          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: "600"
          },
          tabBarStyle: {
            backgroundColor: colors.card,
            borderTopColor: colors.border
          }
        }}
      >
        <Tab.Screen
          name="Map"
          component={MapScreen}
          options={{ title: "Mapa", tabBarLabel: "Mapa" }}
        />
        <Tab.Screen
          name="Species"
          component={SpeciesScreen}
          options={{ title: "Especies", tabBarLabel: "Especies" }}
        />
        <Tab.Screen
          name="Register"
          component={RegisterScreen}
          options={{ title: "Registrar", tabBarLabel: "+" }}
        />
        <Tab.Screen
          name="Collection"
          component={CollectionScreen}
          options={{ title: "Colección", tabBarLabel: "Colección" }}
        />
        <Tab.Screen
          name="Profile"
          component={ProfileScreen}
          options={{ title: "Perfil", tabBarLabel: "Perfil" }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
