import type { LanguageId } from './languages';
import { ar } from './locales/ar';
import { de } from './locales/de';
import { elv } from './locales/elv';
import { en, type Dictionary, type TranslationKey } from './locales/en';
import { es } from './locales/es';
import { fa } from './locales/fa';
import { fr } from './locales/fr';
import { it } from './locales/it';
import { ja } from './locales/ja';
import { orc } from './locales/orc';
import { pl } from './locales/pl';
import { pt } from './locales/pt';
import { ru } from './locales/ru';
import { uk } from './locales/uk';
import { vi } from './locales/vi';
import { zh } from './locales/zh';

export type { TranslationKey };

export const DICTIONARIES: Record<LanguageId, Dictionary> = {
  en,
  fr,
  de,
  es,
  pt,
  zh,
  ar,
  uk,
  ru,
  ja,
  pl,
  it,
  vi,
  fa,
  elv,
  orc,
};

export type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

export const createTranslator =
  (language: LanguageId): Translate =>
  (key, values) => {
    const text = DICTIONARIES[language][key] ?? en[key];
    if (!values) return text;
    return text.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
  };
