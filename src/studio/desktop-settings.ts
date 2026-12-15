import { parseEditorTheme, type EditorTheme } from './editor-themes';
import type { StudioLocale } from './studio-locale';

export type ThemeColor = { id: string; name: string; background: string; surface: string; foreground: string; accent: string };
export type DesktopSettings = {
  theme: 'dark' | 'light' | string;
  customThemes: ThemeColor[];
  editorTheme: string;
  editorThemes: EditorTheme[];
  interfaceLanguage: StudioLocale;
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
  autoIndent: boolean;
  updateChecks: boolean;
  shortcuts: Record<string, string>;
};

export const SETTINGS_KEY = 'drone-studio:desktop-settings';

export const defaultSettings: DesktopSettings = {
  theme: 'dark',
  customThemes: [],
  editorTheme: 'follow-app',
  editorThemes: [],
  interfaceLanguage: 'th',
  fontSize: 15,
  tabSize: 2,
  wordWrap: false,
  minimap: false,
  autoIndent: true,
  updateChecks: true,
  shortcuts: {
    save: 'Ctrl+S',
    find: 'Ctrl+F',
    openSettings: 'Ctrl+,',
    compile: 'Ctrl+R',
    upload: 'Ctrl+U',
    selectNext: 'Ctrl+D',
    selectAllMatches: 'Ctrl+Shift+L',
    copyLineDown: 'Alt+Shift+↓',
    copyLineUp: 'Alt+Shift+↑',
    deleteLine: 'Ctrl+Shift+K',
    toggleComment: 'Ctrl+/',
    suggestions: 'Ctrl+Space',
  },
};

export function readDesktopSettings(raw: string | null, previousBlockLanguage?: string | null): DesktopSettings {
  const interfaceLanguage = previousBlockLanguage === 'en' ? 'en' : 'th';
  if (!raw) return { ...defaultSettings, interfaceLanguage };
  try {
    const stored = JSON.parse(raw) as Partial<DesktopSettings>;
    return {
      ...defaultSettings,
      ...stored,
      customThemes: Array.isArray(stored.customThemes) ? stored.customThemes.filter(theme =>
        theme && typeof theme.id === 'string' && typeof theme.name === 'string' &&
        /^#[\da-f]{6}$/i.test(theme.background) && /^#[\da-f]{6}$/i.test(theme.surface) &&
        /^#[\da-f]{6}$/i.test(theme.foreground) && /^#[\da-f]{6}$/i.test(theme.accent),
      ).slice(0, 12) : [],
      editorTheme: typeof stored.editorTheme === 'string' ? stored.editorTheme : 'follow-app',
      interfaceLanguage: stored.interfaceLanguage === 'en' || stored.interfaceLanguage === 'th' ? stored.interfaceLanguage : interfaceLanguage,
      editorThemes: (Array.isArray(stored.editorThemes) ? stored.editorThemes : []).flatMap(item => {
        const theme = parseEditorTheme(item);
        return theme && typeof item?.id === 'string' && /^custom-[\da-f-]+$/i.test(item.id)
          ? [{ ...theme, id: item.id }] : [];
      }).slice(0, 24),
      fontSize: Number.isFinite(stored.fontSize) ? Math.min(28, Math.max(11, stored.fontSize!)) : defaultSettings.fontSize,
      tabSize: stored.tabSize === 4 ? 4 : 2,
      shortcuts: { ...defaultSettings.shortcuts, ...(stored.shortcuts ?? {}) },
    };
  } catch {
    return defaultSettings;
  }
}

export function applyDesktopTheme(settings: DesktopSettings) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (settings.theme === 'light' || settings.theme === 'dark') {
    root.dataset.desktopTheme = settings.theme;
    root.style.removeProperty('--desktop-canvas');
    root.style.removeProperty('--desktop-surface');
    root.style.removeProperty('--desktop-foreground');
    root.style.removeProperty('--desktop-accent');
    return;
  }
  const theme = settings.customThemes.find(item => item.id === settings.theme);
  if (!theme) {
    root.dataset.desktopTheme = 'dark';
    return;
  }
  root.dataset.desktopTheme = 'custom';
  root.style.setProperty('--desktop-canvas', theme.background);
  root.style.setProperty('--desktop-surface', theme.surface);
  root.style.setProperty('--desktop-foreground', theme.foreground);
  root.style.setProperty('--desktop-accent', theme.accent);
}
