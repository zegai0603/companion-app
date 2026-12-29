import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { zhCN } from "@/locales/zh-CN";

export type AppLanguage = "en" | "zh-CN";

export type TranslationParams = Record<string, string | number>;

/**
 * Keys are the English source strings, with `{name}` placeholders for values.
 * English renders the key itself; Simplified Chinese looks the key up in
 * `src/locales/zh-CN`. User-entered data is never passed through `t`.
 */
/** Marks a key built at runtime (category names, nav labels) for the i18n checker; translate it with t(key). */
export const i18nKey = (key: string): string => key;

export type Translate = (key: string, params?: TranslationParams) => string;

interface LanguageContextValue {
  language: AppLanguage;
  locale: string;
  setLanguage: (language: AppLanguage) => void;
  toggleLanguage: () => void;
  t: Translate;
}

const LANGUAGE_STORAGE_KEY = "sophos-language";

const LanguageContext = createContext<LanguageContextValue | null>(null);

const interpolate = (template: string, params?: TranslationParams): string =>
  params
    ? template.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in params ? String(params[name]) : match
      )
    : template;

export const translate = (
  language: AppLanguage,
  key: string,
  params?: TranslationParams
): string => {
  const template = language === "zh-CN" ? zhCN[key] ?? key : key;
  return interpolate(template, params);
};

const readStoredLanguage = (): AppLanguage => {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "zh-CN"
      ? "zh-CN"
      : "en";
  } catch {
    return "en";
  }
};

const storeLanguage = (language: AppLanguage): void => {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage can be unavailable in private windows; the choice lasts the session.
  }
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [language, setLanguageState] = useState<AppLanguage>(readStoredLanguage);

  const setLanguage = useCallback((nextLanguage: AppLanguage) => {
    setLanguageState(nextLanguage);
    storeLanguage(nextLanguage);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === "en" ? "zh-CN" : "en");
  }, [language, setLanguage]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = useCallback<Translate>(
    (key, params) => translate(language, key, params),
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      locale: language === "zh-CN" ? "zh-CN" : "en-US",
      setLanguage,
      toggleLanguage,
      t,
    }),
    [language, setLanguage, t, toggleLanguage]
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextValue => {
  const context = useContext(LanguageContext);

  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }

  return context;
};

export const useT = (): Translate => useLanguage().t;
