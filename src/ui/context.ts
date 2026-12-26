import { createContext, useContext, useMemo } from 'react';
import type { AppController, UiState } from '../app/AppController';
import { useStore } from '../app/store';
import { createTranslator } from '../i18n';

export const AppContext = createContext<AppController | null>(null);

export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppContext is missing');
  return app;
}

export const useUi = <S>(selector: (state: UiState) => S) => useStore(useApp().store, selector);

export function useT() {
  const language = useUi((s) => s.settings.language);
  return useMemo(() => createTranslator(language), [language]);
}
