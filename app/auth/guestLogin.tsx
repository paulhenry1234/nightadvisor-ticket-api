// app/auth/guestLogin.tsx
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, Text } from "react-native";
import { useAuth } from "../context/AuthProvider";

export default function GuestLogin() {
  const router = useRouter();
  const { continueAsGuest } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleGuest = async () => {
    if (loading) return;
    setLoading(true);
    const user = await continueAsGuest();
    setLoading(false);
    if (user) router.replace("/(tabs)");
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}
    >
      <Text style={{ color: "#fff", fontSize: 22, fontWeight: "600" }}>
        Continue as guest
      </Text>

      <Pressable
        onPress={handleGuest}
        style={{
          marginTop: 30,
          backgroundColor: "#8A2BE2",
          paddingVertical: 14,
          paddingHorizontal: 30,
          borderRadius: 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        }}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>
            Enter
          </Text>
        )}
      </Pressable>
    </SafeAreaView>
  );
}
