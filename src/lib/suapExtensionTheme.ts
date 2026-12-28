import type { SuapExtensionTheme, SuapExtensionThemeMode } from '@/lib/suapExtensionDispatch';

type ResolvedPalette = {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  onPrimary: string;
  danger: string;
};

const FALLBACK_PALETTES: Record<SuapExtensionThemeMode, ResolvedPalette> = {
  light: {
    bg: '#f8fafc',
    surface: '#ffffff',
    surface2: '#f1f5f9',
    border: '#d9e2dd',
    text: '#0f3729',
    muted: '#596b63',
    primary: '#015f33',
    onPrimary: '#ffffff',
    danger: '#d03434',
  },
  dark: {
    bg: '#18181b',
    surface: '#202124',
    surface2: '#2c2d31',
    border: '#3f3f46',
    text: '#f4f4f5',
    muted: '#a1a1aa',
    primary: '#14b8aa',
    onPrimary: '#042f2e',
    danger: '#f87171',
  },
  'high-contrast': {
    bg: '#000000',
    surface: '#000000',
    surface2: '#141414',
    border: '#ffff00',
    text: '#ffffff',
    muted: '#facc15',
    primary: '#ffff00',
    onPrimary: '#000000',
    danger: '#ff6b6b',
  },
};

export function hexToHslChannels(hex: string): string | null {
  const match = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!match) return null;
  const value = match[1];
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function hexRelativeLuminance(hex: string | undefined): number | null {
  if (!hex) return null;
  const match = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!match) return null;
  const value = match[1];
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(value.slice(0, 2), 16));
  const g = toLinear(parseInt(value.slice(2, 4), 16));
  const b = toLinear(parseInt(value.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function pickCoherentHex(
  candidate: string | undefined,
  fallback: string,
  mode: SuapExtensionThemeMode,
  role: 'surface' | 'text' | 'muted',
): string {
  const lum = hexRelativeLuminance(candidate);
  if (lum === null || !candidate) return fallback;
  if (mode === 'light') {
    if (role === 'surface') return lum >= 0.28 ? candidate : fallback;
    if (role === 'text') return lum < 0.25 ? candidate : fallback;
    return lum < 0.45 ? candidate : fallback;
  }
  if (role === 'surface') return lum < 0.28 ? candidate : fallback;
  if (role === 'text') return lum >= 0.4 ? candidate : fallback;
  return lum >= 0.2 ? candidate : fallback;
}

export function parseSuapThemeModeFromSearch(search: string): SuapExtensionThemeMode | null {
  try {
    const mode = new URLSearchParams(search).get('theme');
    if (mode === 'light' || mode === 'dark' || mode === 'high-contrast') return mode;
  } catch {
    // Query string inválida é ignorada com segurança.
  }
  return null;
}

const CSS_VAR_NAMES = [
  '--background',
  '--card',
  '--popover',
  '--muted',
  '--secondary',
  '--accent',
  '--border',
  '--input',
  '--foreground',
  '--card-foreground',
  '--popover-foreground',
  '--secondary-foreground',
  '--muted-foreground',
  '--primary',
  '--primary-foreground',
  '--accent-foreground',
  '--ring',
  '--destructive',
] as const;

/**
 * Aplica os tokens do tema ativo no SUAP às CSS variables do documento do iframe,
 * permitindo que todos os componentes Tailwind/Radix (incluindo dialogs em portal) acompanhem o SUAP.
 */
export function applySuapThemeToDocument(
  theme: SuapExtensionTheme | null | undefined,
  doc: Document = document,
): () => void {
  if (!theme || !doc?.documentElement) return () => undefined;

  const root = doc.documentElement;
  const fallback = FALLBACK_PALETTES[theme.mode];
  const palette: ResolvedPalette = {
    bg: pickCoherentHex(theme.bg, fallback.bg, theme.mode, 'surface'),
    surface: pickCoherentHex(theme.surface, fallback.surface, theme.mode, 'surface'),
    surface2: pickCoherentHex(theme.surface2, fallback.surface2, theme.mode, 'surface'),
    border: theme.border || fallback.border,
    text: pickCoherentHex(theme.text, fallback.text, theme.mode, 'text'),
    muted: pickCoherentHex(theme.muted, fallback.muted, theme.mode, 'muted'),
    primary: theme.primary || fallback.primary,
    onPrimary: theme.onPrimary || fallback.onPrimary,
    danger: theme.danger || fallback.danger,
  };

  const previousVars = new Map<string, string>();
  for (const name of CSS_VAR_NAMES) {
    previousVars.set(name, root.style.getPropertyValue(name));
  }
  const previousColorScheme = root.style.colorScheme;
  const previousAttr = root.dataset.suapDispatchTheme;

  const bgHsl = hexToHslChannels(palette.bg);
  const surfaceHsl = hexToHslChannels(palette.surface);
  const surface2Hsl = hexToHslChannels(palette.surface2);
  const borderHsl = hexToHslChannels(palette.border);
  const textHsl = hexToHslChannels(palette.text);
  const mutedHsl = hexToHslChannels(palette.muted);
  const primaryHsl = hexToHslChannels(palette.primary);
  const onPrimaryHsl = hexToHslChannels(palette.onPrimary);
  const dangerHsl = hexToHslChannels(palette.danger);

  const assignments: Partial<Record<(typeof CSS_VAR_NAMES)[number], string | null>> = {
    '--background': bgHsl,
    '--card': surfaceHsl,
    '--popover': surfaceHsl,
    '--muted': surface2Hsl,
    '--secondary': surface2Hsl,
    '--accent': surface2Hsl,
    '--border': borderHsl,
    '--input': borderHsl,
    '--foreground': textHsl,
    '--card-foreground': textHsl,
    '--popover-foreground': textHsl,
    '--secondary-foreground': textHsl,
    '--muted-foreground': mutedHsl,
    '--primary': primaryHsl,
    '--primary-foreground': onPrimaryHsl,
    '--accent-foreground': primaryHsl,
    '--ring': primaryHsl,
    '--destructive': dangerHsl,
  };

  for (const [name, value] of Object.entries(assignments)) {
    if (value) root.style.setProperty(name, value);
  }
  root.style.colorScheme = theme.mode === 'light' ? 'light' : 'dark';
  root.dataset.suapDispatchTheme = theme.mode;

  return () => {
    for (const [name, previous] of previousVars.entries()) {
      if (previous) root.style.setProperty(name, previous);
      else root.style.removeProperty(name);
    }
    root.style.colorScheme = previousColorScheme;
    if (previousAttr === undefined) delete root.dataset.suapDispatchTheme;
    else root.dataset.suapDispatchTheme = previousAttr;
  };
}
