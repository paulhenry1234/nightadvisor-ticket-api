import Constants from "expo-constants";
import { Platform } from "react-native";

type AdType = "banner" | "interstitial" | "rewarded";

const TEST_IDS: Record<AdType, { ios: string; android: string }> = {
  banner: {
    ios: "ca-app-pub-3940256099942544/2934735716",
    android: "ca-app-pub-3940256099942544/6300978111",
  },
  interstitial: {
    ios: "ca-app-pub-3940256099942544/4411468910",
    android: "ca-app-pub-3940256099942544/1033173712",
  },
  rewarded: {
    ios: "ca-app-pub-3940256099942544/1712485313",
    android: "ca-app-pub-3940256099942544/5224354917",
  },
};

function readExtra() {
  const expoConfig = Constants.expoConfig as any;
  if (expoConfig?.extra) return expoConfig.extra;

  const manifest2 = (Constants as any).manifest2;
  if (manifest2?.extra) return manifest2.extra;

  const manifest = Constants.manifest;
  if (manifest?.extra) return manifest.extra;

  return {};
}

const extra = readExtra() as Record<string, string | undefined>;

export function getAdUnitId(type: AdType) {
  const key =
    type === "banner"
      ? extra?.admobBannerId
      : type === "interstitial"
      ? extra?.admobInterstitialId
      : extra?.admobRewardedId;

  const trimmed = key?.trim();
  if (trimmed) return trimmed;

  return Platform.select({
    ios: TEST_IDS[type].ios,
    android: TEST_IDS[type].android,
  });
}
