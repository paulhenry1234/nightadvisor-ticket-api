import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  defaultLanguage,
  LANGUAGE_STORAGE_KEY,
  setRuntimeLanguage,
  SupportedLanguage,
  translateLiteral,
  translations,
} from "../../constants/translations";
import "../utils/patchText";

type LanguageContextValue = {
  language: SupportedLanguage;
  setLanguage(next: SupportedLanguage): void;
  t(key: string, fallback?: string): string;
  translateLiteral(value: string): string;
};

const LanguageContext = createContext<LanguageContextValue | undefined>(
  undefined
);

export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(defaultLanguage);

  useEffect(() => {
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((stored) => {
        if (stored === "en" || stored === "fr") {
          setLanguageState(stored);
          setRuntimeLanguage(stored);
        }
      })
      .catch(() => {});
  }, []);

  const persistLanguage = useCallback(async (next: SupportedLanguage) => {
    setLanguageState(next);
    try {
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {}
  }, []);

  const translate = useCallback(
    (key: string, fallback?: string) => {
      const dict = translations[language] || translations[defaultLanguage];
      return dict[key] ?? fallback ?? key;
    },
    [language]
  );

  useEffect(() => {
    setRuntimeLanguage(language);
  }, [language]);

  const translateLiteralValue = useCallback(
    (value: string) => translateLiteral(value, language),
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      setLanguage: persistLanguage,
      t: translate,
      translateLiteral: translateLiteralValue,
    }),
    [language, persistLanguage, translate, translateLiteralValue]
  );

  return (
    <LanguageContext.Provider value={value}>
      <React.Fragment key={language}>{children}</React.Fragment>
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return ctx;
};
