export const LANGUAGES = [
  { id: 'en', name: 'English', htmlLang: 'en', dir: 'ltr' },
  { id: 'fr', name: 'Français', htmlLang: 'fr', dir: 'ltr' },
  { id: 'de', name: 'Deutsch', htmlLang: 'de', dir: 'ltr' },
  { id: 'es', name: 'Español', htmlLang: 'es', dir: 'ltr' },
  { id: 'pt', name: 'Português', htmlLang: 'pt', dir: 'ltr' },
  { id: 'zh', name: '中文', htmlLang: 'zh-CN', dir: 'ltr' },
  { id: 'ar', name: 'العربية', htmlLang: 'ar', dir: 'rtl' },
  { id: 'uk', name: 'Українська', htmlLang: 'uk', dir: 'ltr' },
  { id: 'ru', name: 'Русский', htmlLang: 'ru', dir: 'ltr' },
  { id: 'ja', name: '日本語', htmlLang: 'ja', dir: 'ltr' },
  { id: 'pl', name: 'Polski', htmlLang: 'pl', dir: 'ltr' },
  { id: 'it', name: 'Italiano', htmlLang: 'it', dir: 'ltr' },
  { id: 'vi', name: 'Tiếng Việt', htmlLang: 'vi', dir: 'ltr' },
  { id: 'fa', name: 'فارسی', htmlLang: 'fa', dir: 'rtl' },
  { id: 'elv', name: 'Edhellen · Elvish', htmlLang: 'art', dir: 'ltr' },
  { id: 'orc', name: 'Uruk · Orcish', htmlLang: 'art', dir: 'ltr' },
] as const;

export type LanguageId = (typeof LANGUAGES)[number]['id'];

export const isLanguage = (value: unknown): value is LanguageId => LANGUAGES.some((l) => l.id === value);

export const getLanguage = (id: LanguageId) => LANGUAGES.find((l) => l.id === id)!;
