import type { editor } from 'monaco-editor';

export const editorColorLabels = {
  background: 'พื้นหลัง', foreground: 'ข้อความ', accent: 'เคอร์เซอร์และการเลือกข้อความ',
  keyword: 'คีย์เวิร์ด', type: 'ชนิดข้อมูล', function: 'ฟังก์ชัน',
  string: 'สตริง', number: 'ตัวเลข', comment: 'คอมเมนต์', operator: 'ตัวดำเนินการ',
  directive: 'คำสั่ง #include / #define', constant: 'ชื่อค่าคงที่',
} as const;
export type EditorColor = keyof typeof editorColorLabels;
export type EditorTheme = {
  id: string;
  name: string;
  base: 'light' | 'dark';
  colors: Record<EditorColor, string>;
};

function preset(id: string, name: string, base: EditorTheme['base'], palette: string): EditorTheme {
  const keys = Object.keys(editorColorLabels) as EditorColor[];
  const values = palette.split(' ');
  const extra = { directive: values[3], constant: values[5] };
  const colors = Object.fromEntries(keys.map((key, index) => [key, '#' + (values[index] ?? extra[key as keyof typeof extra])])) as EditorTheme['colors'];
  return { id, name, base, colors };
}

export const editorThemes = [
  preset('dark-plus', 'Dark+', 'dark', '1e1e1e d4d4d4 569cd6 c586c0 4ec9b0 dcdcaa ce9178 b5cea8 6a9955 d4d4d4'),
  preset('light-plus', 'Light+', 'light', 'ffffff 222222 0451a5 af00db 267f99 795e26 a31515 098658 008000 303030'),
  preset('monokai', 'Monokai', 'dark', '272822 f8f8f2 a6e22e f92672 66d9ef a6e22e e6db74 ae81ff 9b9985 f92672'),
  preset('nord', 'Nord', 'dark', '2e3440 d8dee9 88c0d0 81a1c1 8fbcbb 88c0d0 a3be8c b48ead 9aa7bd 81a1c1'),
  preset('arduino-light', 'Arduino IDE 2 · สว่าง', 'light', 'ffffff 263238 007c82 994592 006b70 a75300 006b70 006b70 657174 37474f 994592 a75300'),
  preset('arduino-dark', 'Arduino IDE 2 · มืด', 'dark', '1d2528 c9d2d3 0b999e bb7fb6 0b999e e79411 79c1c3 79c1c3 798586 c9d2d3 bb7fb6 e79411'),
  preset('solarized', 'Solarized Dark', 'dark', '002b36 9ab0b3 268bd2 859900 b58900 268bd2 2aa198 d33682 819ba2 93a1a1'),
  preset('high-contrast', 'High Contrast', 'dark', '101216 ffffff 74d9ff ffabeb b9f18f 84dfff ffe28a d8c1ff aebbc9 ffffff'),
];

export function parseEditorTheme(value: unknown): Omit<EditorTheme, 'id'> | null {
  if (!value || typeof value !== 'object') return null;
  const { name, base, colors } = value as Partial<EditorTheme>;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 48 ||
      (base !== 'light' && base !== 'dark') || !colors || typeof colors !== 'object') return null;
  const palette = { ...editorThemes[0].colors };
  for (const key of Object.keys(editorColorLabels) as EditorColor[]) {
    // Older exported themes used the keyword and function colors for these tokens.
    const color = colors[key] ?? (key === 'directive' ? colors.keyword : key === 'constant' ? colors.function : undefined);
    if (typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color)) return null;
    palette[key] = color;
  }
  return { name: name.trim(), base, colors: palette };
}

export function activeEditorTheme(settings: {
  theme: string; editorTheme: string; editorThemes: EditorTheme[];
  customThemes?: {id:string; background:string; foreground:string; accent:string}[];
}) {
  const explicit = [...settings.editorThemes, ...editorThemes].find(theme => theme.id === settings.editorTheme);
  if (explicit) return explicit;
  const app = settings.customThemes?.find(item => item.id === settings.theme);
  const [r,g,b] = app?.background.slice(1).match(/../g)?.map(n => parseInt(n,16)) ?? [0,0,0];
  const light = app ? (r * 299 + g * 587 + b * 114) > 150000 : settings.theme === 'light';
  const theme = editorThemes.find(theme => theme.id === (light ? 'arduino-light' : 'arduino-dark'))!;
  return { ...theme, colors: { ...theme.colors,
    background: app?.background ?? (light ? '#ffffff' : '#1d2528'),
    foreground: app?.foreground ?? (light ? '#202124' : '#c9d2d3'),
    accent: app?.accent ?? theme.colors.accent,
  }};
}

export function monacoEditorTheme({ colors: c, base }: EditorTheme): editor.IStandaloneThemeData {
  const rules = {
    keyword: c.keyword, type: c.type, function: c.function, 'type.identifier': c.type,
    string: c.string, number: c.number, comment: c.comment, 'delimiter': c.operator,
    operator: c.operator, 'keyword.operator': c.operator, 'keyword.directive': c.directive,
    'constant.macro': c.constant, 'identifier.api': c.function,
  };
  return {
    base: base === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules: Object.entries(rules).map(([token, foreground]) => ({ token, foreground: foreground.slice(1) })),
    colors: {
      'editor.background': c.background,
      'editor.foreground': c.foreground,
      'editorCursor.foreground': c.accent,
      'editor.selectionBackground': c.accent + '55',
      'editor.inactiveSelectionBackground': c.accent + '33',
      'editor.lineHighlightBackground': c.accent + '17',
      'editorBracketHighlight.foreground1': c.operator,
      'editorBracketHighlight.foreground2': c.operator,
      'editorBracketHighlight.foreground3': c.operator,
      'editorBracketHighlight.foreground4': c.operator,
      'editorBracketHighlight.foreground5': c.operator,
      'editorBracketHighlight.foreground6': c.operator,
      'editorLineNumber.foreground': c.comment,
      'editorLineNumber.activeForeground': c.foreground,
      'editorSuggestWidget.background': c.background,
      'editorSuggestWidget.foreground': c.foreground,
      'editorSuggestWidget.selectedBackground': c.accent + '38',
      'editorHoverWidget.background': c.background,
      'editorHoverWidget.foreground': c.foreground,
    },
  };
}
