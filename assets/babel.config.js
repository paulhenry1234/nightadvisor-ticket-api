// babel.config.js
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    plugins: [
      // Expo Router (si tu l’utilises dans le projet)
      "expo-router/babel",
      // Optionnel mais pratique : alias pour imports propres
      [
        "module-resolver",
        {
          extensions: [".tsx", ".ts", ".js", ".json"],
          alias: {
            "@": "./",
            "@app": "./app",
            "@assets": "./app/assets",
            "@tabs": "./app/(tabs)",
          },
        },
      ],
      // ⚠️ Reanimated toujours en dernier
      "react-native-reanimated/plugin",
    ],
  };
};
