import React from "react";
import {
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { NativeModulesProxy } from "expo-modules-core";
import { getAdUnitId } from "../../constants/admob";

type Props = {
  size?:
    | "banner"
    | "fullBanner"
    | "largeBanner"
    | "mediumRectangle"
    | "smartBannerPortrait"
    | "smartBannerLandscape"
    | "adaptiveBanner";
  style?: StyleProp<ViewStyle>;
};

let ResolvedAdMobBanner: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  ResolvedAdMobBanner = require("expo-ads-admob").AdMobBanner;
} catch {
  ResolvedAdMobBanner = null;
}

const hasNativeBanner =
  Platform.OS !== "web" &&
  Boolean(
    NativeModulesProxy &&
      (NativeModulesProxy as Record<string, unknown>)
        ?.ExpoAdsAdMobBannerView &&
      ResolvedAdMobBanner
  );

export function BannerAd({ size = "adaptiveBanner", style }: Props) {
  if (!hasNativeBanner) {
    return (
      <View style={[styles.fallback, style]}>
        <Text style={styles.fallbackText}>Ad placeholder (Expo Go)</Text>
      </View>
    );
  }

  const unitId = getAdUnitId("banner");

  if (!unitId) {
    return null;
  }

  return (
    <View style={[styles.container, style]}>
      <ResolvedAdMobBanner
        bannerSize={size}
        adUnitID={unitId}
        servePersonalizedAds
        onDidFailToReceiveAdWithError={(error: unknown) =>
          console.warn("[AdMob] banner error", error)
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
  },
  fallback: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    backgroundColor: "#111",
  },
  fallbackText: {
    color: "#777",
    fontSize: 12,
  },
});
