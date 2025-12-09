// app/(tabs)/_layout.tsx
import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import React from "react";
import { Platform } from "react-native";

export default function Layout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: "#8A2BE2",
        tabBarInactiveTintColor: "#888",

        tabBarStyle: {
          backgroundColor: "#000",
          borderTopColor: "#222",
          height: Platform.OS === "ios" ? 90 : 65,
          paddingBottom: Platform.OS === "ios" ? 20 : 10,
          paddingTop: 5,
        },

        tabBarIcon: ({ color, size, focused }) => {
          let icon: keyof typeof Ionicons.glyphMap;

          switch (route.name) {
            case "index":
              icon = focused ? "home" : "home-outline";
              break;
            case "search":
              icon = focused ? "search" : "search-outline";
              break;
            case "foryou":
              icon = focused ? "heart" : "heart-outline";
              break;
            case "friends":
              icon = focused ? "people" : "people-outline";
              break;
            case "profile":
              icon = focused ? "person" : "person-outline";
              break;
            default:
              icon = "ellipse";
          }

          return (
            <Ionicons
              name={icon}
              size={size + (focused ? 2 : 0)}
              color={color}
            />
          );
        },
      })}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="foryou" />
      <Tabs.Screen name="friends" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
