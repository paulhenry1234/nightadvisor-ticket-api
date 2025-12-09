import "dotenv/config";
import type { ConfigContext, ExpoConfig } from "expo/config";

const appJson = require("./app.json");
const TEST_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const TEST_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";

export default ({ config }: ConfigContext): ExpoConfig => {
  const baseExpoConfig = appJson?.expo ?? {};

  const extra = {
    ...baseExpoConfig.extra,
    GOOGLE_PLACES_KEY: process.env.EXPO_PUBLIC_GOOGLE_PLACES_KEY,
    admobBannerId: process.env.EXPO_PUBLIC_ADMOB_BANNER_ID ?? "",
    admobInterstitialId: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ID ?? "",
    admobRewardedId: process.env.EXPO_PUBLIC_ADMOB_REWARDED_ID ?? "",
    ticketsApiBase: process.env.EXPO_PUBLIC_TICKETS_API ?? "",
    qrValidationUrl:
      process.env.EXPO_PUBLIC_QR_VALIDATION_URL ??
      "https://nightadvisor.app/scan",
  };

  const androidAppId =
    process.env.ADMOB_APP_ID_ANDROID ??
    baseExpoConfig.android?.config?.googleMobileAdsAppId ??
    TEST_ANDROID_APP_ID;

  const iosAppId =
    process.env.ADMOB_APP_ID_IOS ??
    baseExpoConfig.ios?.infoPlist?.GADApplicationIdentifier ??
    TEST_IOS_APP_ID;

  return {
    ...config,
    ...baseExpoConfig,
    extra,
    android: {
      ...(config.android ?? {}),
      ...(baseExpoConfig.android ?? {}),
      config: {
        ...(config.android?.config ?? {}),
        ...(baseExpoConfig.android?.config ?? {}),
        googleMobileAdsAppId: androidAppId,
      },
    },
    ios: {
      ...(config.ios ?? {}),
      ...(baseExpoConfig.ios ?? {}),
      infoPlist: {
        ...(config.ios?.infoPlist ?? {}),
        ...(baseExpoConfig.ios?.infoPlist ?? {}),
        GADApplicationIdentifier: iosAppId,
      },
    },
  };
};
