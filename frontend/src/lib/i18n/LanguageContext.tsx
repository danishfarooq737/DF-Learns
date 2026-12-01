import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { translations, type Language, type TranslationKey } from './translations';

/**
 * Hand-rolled language provider (no i18n library installed). The
 * language is persisted in localStorage, and switching applies
 * `lang` + `dir` to <html> immediately: Urdu renders right-to-left.
 * Components read strings through `t(key)` / `t(key, { name })`.
 */

const LANGUAGE_STORAGE_KEY = 'df-learn-language';

export type TranslateFunction = (
  key: TranslationKey,
  replacements?: Record<string, string | number>,
) => string;

export interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
  t: TranslateFunction;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

/** Reads the stored language; anything else falls back to English. */
function readStoredLanguage(): Language {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return stored === 'ur' ? 'ur' : 'en';
  } catch {
    return 'en';
  }
}

/** Applies lang + direction to the document root. */
function applyLanguageToDocument(language: Language): void {
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr';
}

/** Fills `{placeholder}` tokens in a translation string. */
function fillPlaceholders(
  template: string,
  replacements: Record<string, string | number>,
): string {
  let filled = template;
  for (const [placeholder, value] of Object.entries(replacements)) {
    filled = filled.split(`{${placeholder}}`).join(String(value));
  }
  return filled;
}

export function LanguageProvider({ children }: { children: ReactNode }): ReactElement {
  const [language, setLanguageState] = useState<Language>(() => readStoredLanguage());

  useEffect(() => {
    applyLanguageToDocument(language);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Storage may be unavailable (private mode); the language still applies for this session.
    }
  }, [language]);

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(nextLanguage);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((current) => (current === 'en' ? 'ur' : 'en'));
  }, []);

  const translate = useCallback(
    (key: TranslationKey, replacements?: Record<string, string | number>): string => {
      const template = translations[language][key] ?? translations.en[key] ?? key;
      if (replacements === undefined) {
        return template;
      }
      return fillPlaceholders(template, replacements);
    },
    [language],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ language, setLanguage, toggleLanguage, t: translate }),
    [language, setLanguage, toggleLanguage, translate],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

/** Fallback when a component renders outside the provider (e.g. an older
 *  test that mounts a page directly): plain English, no crash. */
const fallbackLanguageValue: LanguageContextValue = {
  language: 'en',
  setLanguage: () => undefined,
  toggleLanguage: () => undefined,
  t: (key, replacements) => {
    const template = translations.en[key] ?? key;
    if (replacements === undefined) {
      return template;
    }
    return fillPlaceholders(template, replacements);
  },
};

/** Reads the language context; falls back to English outside the provider. */
export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (context === null) {
    return fallbackLanguageValue;
  }
  return context;
}
