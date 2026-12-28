(function () {
  if (globalThis.SiagesSuapTheme) return;

  const SUAP_HOST_RE = /(^|\.)suap\.ifrn\.edu\.br$/i;
  const OWN_UI_SELECTOR = [
    '#siages-suap-toolkit',
    '#suape-cp-overlay',
    '#suape-cp-detail-overlay',
    '#suape-paste-overlay',
    '.suape-bdocs-modal-overlay',
    '.siages-suap-document-ai-slot',
    '#siages-suap-dispatch-modal',
    '#siages-suap-document-analysis-modal',
    '#siages-suap-lc-modal',
    '.siages-action-bar-item',
  ].join(', ');

  const THEME_LABELS = {
    default: 'Padrão',
    padrao: 'Padrão',
    luna: 'Luna',
    dunas: 'Dunas',
    aurora: 'Aurora',
    contraste: 'Alto contraste',
    alto_contraste: 'Alto contraste',
    'alto-contraste': 'Alto contraste',
    high_contrast: 'Alto contraste',
    'high-contrast': 'Alto contraste',
    govbr: 'Gov.br',
    ifs: 'IFs',
    daltonismo: 'Daltonismo',
  };

  const DARK_THEME_HINTS = /(^|[-_\s])(luna|dark|escuro|noturno|night)([-_\s]|$)/i;
  const HIGH_CONTRAST_HINTS = /(^|[-_\s])(contraste|alto[-_]?contraste|high[-_]?contrast)([-_\s]|$)/i;

  const TOOLKIT_VAR_NAMES = [
    '--suape-bg',
    '--suape-surface',
    '--suape-surface-2',
    '--suape-border',
    '--suape-text',
    '--suape-muted',
    '--suape-heading',
    '--suape-primary',
    '--suape-primary-strong',
    '--suape-primary-soft',
    '--suape-on-primary',
    '--suape-danger',
    '--suape-chip-bg',
    '--suape-chip-text',
    '--suape-shadow',
    '--suape-backdrop',
  ];

  const CP_VAR_NAMES = [
    '--suape-cp-bg',
    '--suape-cp-dialog-bg',
    '--suape-cp-header-bg',
    '--suape-cp-border',
    '--suape-cp-border-subtle',
    '--suape-cp-text',
    '--suape-cp-text-muted',
    '--suape-cp-text-dim',
    '--suape-cp-primary',
    '--suape-cp-primary-soft',
    '--suape-cp-primary-border',
    '--suape-cp-chip-bg',
    '--suape-cp-chip-border',
    '--suape-cp-chip-text',
    '--suape-cp-chip-hover-bg',
    '--suape-cp-chip-active-bg',
    '--suape-cp-chip-active-text',
    '--suape-cp-screen-icon-bg',
    '--suape-cp-screen-icon-color',
    '--suape-cp-kbd-bg',
    '--suape-cp-kbd-border',
    '--suape-cp-kbd-text',
    '--suape-cp-footer-bg',
    '--suape-cp-item-hover',
    '--suape-cp-item-selected',
    '--suape-cp-item-selected-border',
    '--suape-cp-shadow',
  ];

  const PASTE_VAR_NAMES = [
    '--suape-paste-backdrop',
    '--suape-paste-bg',
    '--suape-paste-surface',
    '--suape-paste-surface-2',
    '--suape-paste-border',
    '--suape-paste-border-subtle',
    '--suape-paste-text',
    '--suape-paste-text-secondary',
    '--suape-paste-muted',
    '--suape-paste-dim',
    '--suape-paste-primary',
    '--suape-paste-primary-strong',
    '--suape-paste-primary-soft',
    '--suape-paste-primary-border',
    '--suape-paste-on-primary',
    '--suape-paste-shadow',
  ];

  const FALLBACK_PALETTES = {
    light: {
      bg: { r: 248, g: 250, b: 252, a: 1 },
      surface: { r: 255, g: 255, b: 255, a: 1 },
      surface2: { r: 241, g: 245, b: 249, a: 1 },
      border: { r: 226, g: 232, b: 240, a: 1 },
      text: { r: 15, g: 23, b: 42, a: 1 },
      muted: { r: 100, g: 116, b: 139, a: 1 },
      primary: { r: 0, g: 102, b: 51, a: 1 },
      danger: { r: 220, g: 38, b: 38, a: 1 },
    },
    dark: {
      bg: { r: 24, g: 24, b: 27, a: 1 },
      surface: { r: 39, g: 39, b: 42, a: 1 },
      surface2: { r: 63, g: 63, b: 70, a: 1 },
      border: { r: 63, g: 63, b: 70, a: 1 },
      text: { r: 244, g: 244, b: 245, a: 1 },
      muted: { r: 161, g: 161, b: 170, a: 1 },
      heading: { r: 20, g: 184, b: 170, a: 1 },
      primary: { r: 20, g: 184, b: 170, a: 1 },
      danger: { r: 248, g: 113, b: 113, a: 1 },
    },
    'high-contrast': {
      bg: { r: 0, g: 0, b: 0, a: 1 },
      surface: { r: 0, g: 0, b: 0, a: 1 },
      surface2: { r: 20, g: 20, b: 20, a: 1 },
      border: { r: 255, g: 255, b: 0, a: 1 },
      text: { r: 255, g: 255, b: 255, a: 1 },
      muted: { r: 250, g: 204, b: 21, a: 1 },
      primary: { r: 255, g: 255, b: 0, a: 1 },
      danger: { r: 255, g: 107, b: 107, a: 1 },
    },
  };

  const WHITE = { r: 255, g: 255, b: 255, a: 1 };
  const BLACK = { r: 0, g: 0, b: 0, a: 1 };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function parseCssColor(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const text = raw.trim().toLowerCase();
    if (!text || text === 'transparent' || text === 'none' || text === 'inherit' || text === 'initial' || text === 'unset') {
      return null;
    }
    if (text === 'white') return { r: 255, g: 255, b: 255, a: 1 };
    if (text === 'black') return { r: 0, g: 0, b: 0, a: 1 };
    if (text === 'yellow') return { r: 255, g: 255, b: 0, a: 1 };

    const hexMatch = text.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
    if (hexMatch) {
      const hex = hexMatch[1];
      if (hex.length === 3 || hex.length === 4) {
        const r = parseInt(hex[0] + hex[0], 16);
        const g = parseInt(hex[1] + hex[1], 16);
        const b = parseInt(hex[2] + hex[2], 16);
        const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
        return a > 0 ? { r, g, b, a } : null;
      }
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return a > 0 ? { r, g, b, a } : null;
    }

    const rgbMatch = text.match(/^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/);
    if (rgbMatch) {
      const channel = (token) => (token.endsWith('%') ? (parseFloat(token) / 100) * 255 : parseFloat(token));
      const r = clamp(Math.round(channel(rgbMatch[1])), 0, 255);
      const g = clamp(Math.round(channel(rgbMatch[2])), 0, 255);
      const b = clamp(Math.round(channel(rgbMatch[3])), 0, 255);
      let a = 1;
      if (rgbMatch[4] != null) {
        a = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
      }
      if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a) || a <= 0) {
        return null;
      }
      return { r, g, b, a: clamp(a, 0, 1) };
    }

    const srgbMatch = text.match(/^color\(\s*srgb\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)(?:\s*\/\s*([0-9.]+%?))?\s*\)$/);
    if (srgbMatch) {
      const r = clamp(Math.round(parseFloat(srgbMatch[1]) * 255), 0, 255);
      const g = clamp(Math.round(parseFloat(srgbMatch[2]) * 255), 0, 255);
      const b = clamp(Math.round(parseFloat(srgbMatch[3]) * 255), 0, 255);
      let a = 1;
      if (srgbMatch[4] != null) {
        a = srgbMatch[4].endsWith('%') ? parseFloat(srgbMatch[4]) / 100 : parseFloat(srgbMatch[4]);
      }
      return a > 0 ? { r, g, b, a: clamp(a, 0, 1) } : null;
    }

    return null;
  }

  function compositeOver(fg, bg) {
    if (!fg) return bg || null;
    if (!bg || fg.a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
    const alpha = clamp(fg.a, 0, 1);
    return {
      r: Math.round(fg.r * alpha + bg.r * (1 - alpha)),
      g: Math.round(fg.g * alpha + bg.g * (1 - alpha)),
      b: Math.round(fg.b * alpha + bg.b * (1 - alpha)),
      a: 1,
    };
  }

  function relativeLuminance(rgb) {
    if (!rgb) return 0;
    const toLinear = (c) => {
      const s = clamp(c, 0, 255) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
  }

  function contrastRatio(c1, c2) {
    const l1 = relativeLuminance(c1);
    const l2 = relativeLuminance(c2);
    const bright = Math.max(l1, l2);
    const dark = Math.min(l1, l2);
    return (bright + 0.05) / (dark + 0.05);
  }

  function colorSaturation(rgb) {
    if (!rgb) return 0;
    const max = Math.max(rgb.r, rgb.g, rgb.b);
    const min = Math.min(rgb.r, rgb.g, rgb.b);
    if (max === 0) return 0;
    return (max - min) / max;
  }

  function colorDistance(a, b) {
    if (!a || !b) return 999;
    return Math.sqrt(
      Math.pow(a.r - b.r, 2) +
      Math.pow(a.g - b.g, 2) +
      Math.pow(a.b - b.b, 2)
    );
  }

  function mixRgb(a, b, weight) {
    const w = clamp(weight, 0, 1);
    return {
      r: Math.round(a.r * (1 - w) + b.r * w),
      g: Math.round(a.g * (1 - w) + b.g * w),
      b: Math.round(a.b * (1 - w) + b.b * w),
      a: 1,
    };
  }

  function rgbToHex(rgb) {
    if (!rgb) return '#000000';
    const hex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return `#${hex(rgb.r)}${hex(rgb.g)}${hex(rgb.b)}`;
  }

  function rgbToRgba(rgb, alpha) {
    if (!rgb) return `rgba(0, 0, 0, ${alpha})`;
    const a = Number(clamp(alpha, 0, 1).toFixed(3));
    return `rgba(${clamp(Math.round(rgb.r), 0, 255)}, ${clamp(Math.round(rgb.g), 0, 255)}, ${clamp(Math.round(rgb.b), 0, 255)}, ${a})`;
  }

  function pickReadableOnColor(bg) {
    return contrastRatio(WHITE, bg) >= contrastRatio(BLACK, bg) ? WHITE : BLACK;
  }

  function ensureContrast(fg, bg, minRatio = 4.5) {
    if (!fg || !bg) return fg || WHITE;
    if (contrastRatio(fg, bg) >= minRatio) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };

    const pole = pickReadableOnColor(bg);
    if (contrastRatio(pole, bg) < minRatio) return pole;

    let low = 0;
    let high = 1;
    let best = pole;
    for (let i = 0; i < 12; i += 1) {
      const mid = (low + high) / 2;
      const candidate = mixRgb(fg, pole, mid);
      if (contrastRatio(candidate, bg) >= minRatio) {
        best = candidate;
        high = mid;
      } else {
        low = mid;
      }
    }
    return best;
  }

  function isOwnUiElement(el) {
    if (!el || typeof el.closest !== 'function') return false;
    return Boolean(el.closest(OWN_UI_SELECTOR));
  }

  function isSuapHost(win = globalThis.window) {
    try {
      return SUAP_HOST_RE.test(String(win?.location?.hostname || ''));
    } catch {
      return false;
    }
  }

  function normalizeThemeId(raw) {
    const clean = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '');
    if (!clean) return '';
    if (HIGH_CONTRAST_HINTS.test(clean)) return 'contraste';
    if (clean === 'padrao') return 'default';
    return clean;
  }

  function extractStylesheetThemeId(doc) {
    const links = Array.from(doc?.querySelectorAll?.('link[rel~="stylesheet"][href]') || []);
    for (const link of links) {
      const href = String(link.getAttribute('href') || '');
      const mainMatch = href.match(/(?:^|\/)main_([a-z0-9_-]+)\.css(?:[?#]|$)/i);
      if (mainMatch) {
        return normalizeThemeId(mainMatch[1]);
      }
      const themeDirMatch = href.match(/\/temas?\/([a-z0-9_-]+)(?:\/|\.css)/i);
      if (themeDirMatch) {
        return normalizeThemeId(themeDirMatch[1]);
      }
      if (/alto[-_]?contraste|contraste\.css/i.test(href)) {
        return 'contraste';
      }
    }
    return '';
  }

  function extractDomThemeHint(doc) {
    const roots = [doc?.documentElement, doc?.body].filter(Boolean);
    const attrValues = [];
    for (const el of roots) {
      const ds = el.dataset || {};
      if (ds.theme) attrValues.push(String(ds.theme));
      if (ds.tema) attrValues.push(String(ds.tema));
      if (ds.colorScheme) attrValues.push(String(ds.colorScheme));
      const className = typeof el.className === 'string' ? el.className : '';
      if (className) attrValues.push(className);
    }
    const combined = attrValues.join(' ');
    if (!combined.trim()) return '';
    if (HIGH_CONTRAST_HINTS.test(combined)) return 'contraste';
    const explicitMatch = combined.match(/(?:theme[-_]|tema[-_])([a-z0-9_-]+)/i);
    if (explicitMatch) return normalizeThemeId(explicitMatch[1]);
    const knownMatch = combined.match(/\b(luna|aurora|dunas|govbr|daltonismo|dark|escuro)\b/i);
    if (knownMatch) return normalizeThemeId(knownMatch[1]);
    return '';
  }

  function readCustomVar(styles, names) {
    for (const style of styles) {
      if (!style || typeof style.getPropertyValue !== 'function') continue;
      for (const name of names) {
        const value = style.getPropertyValue(name);
        const parsed = parseCssColor(value);
        if (parsed) return parsed;
      }
    }
    return null;
  }

  function readElementBg(el, win, fallbackBg) {
    if (!el || isOwnUiElement(el)) return null;
    try {
      const style = win.getComputedStyle(el);
      const parsed = parseCssColor(style?.backgroundColor);
      if (!parsed) return null;
      return compositeOver(parsed, fallbackBg);
    } catch {
      return null;
    }
  }

  function readElementColor(el, win) {
    if (!el || isOwnUiElement(el)) return null;
    try {
      const style = win.getComputedStyle(el);
      const parsed = parseCssColor(style?.color);
      return parsed ? { r: parsed.r, g: parsed.g, b: parsed.b, a: 1 } : null;
    } catch {
      return null;
    }
  }

  function readElementBorder(el, win, surfaceBg) {
    if (!el || isOwnUiElement(el)) return null;
    try {
      const style = win.getComputedStyle(el);
      const width = parseFloat(style?.borderTopWidth) || parseFloat(style?.borderBottomWidth) || parseFloat(style?.borderLeftWidth) || 0;
      if (width <= 0) return null;
      const raw = style?.borderTopColor || style?.borderBottomColor || style?.borderColor;
      const parsed = parseCssColor(raw);
      return parsed ? compositeOver(parsed, surfaceBg) : null;
    } catch {
      return null;
    }
  }

  function isChromaticAccent(rgb) {
    if (!rgb) return false;
    return colorSaturation(rgb) >= 0.16;
  }

  function sampleAccentColor(doc, win, rootStyles, isHighContrast) {
    const fromVar = readCustomVar(rootStyles, [
      '--primary',
      '--primary-color',
      '--color-primary',
      '--cor-primaria',
      '--brand-primary',
      '--suap-primary',
      '--accent-color',
      '--accent',
      '--link-color',
    ]);
    if (fromVar && (isHighContrast || isChromaticAccent(fromVar))) {
      return { r: fromVar.r, g: fromVar.g, b: fromVar.b, a: 1 };
    }

    const bgSelectors = [
      '.btn.primary',
      '.btn.success',
      'button.primary',
      'input[type="submit"].btn',
      '.action-bar a.btn',
      '.action-bar a',
      'nav.main-menu',
      '.menu-principal',
      'aside.left',
      'header',
    ];
    for (const selector of bgSelectors) {
      const candidates = Array.from(doc?.querySelectorAll?.(selector) || []).slice(0, 6);
      for (const el of candidates) {
        if (isOwnUiElement(el)) continue;
        const bg = readElementBg(el, win, null);
        if (bg && (isHighContrast ? colorDistance(bg, BLACK) > 60 : isChromaticAccent(bg))) {
          return bg;
        }
      }
    }

    const textSelectors = [
      'main a[href]',
      '.box a[href]',
      '#content a[href]',
      'a[href]',
    ];
    for (const selector of textSelectors) {
      const candidates = Array.from(doc?.querySelectorAll?.(selector) || []).slice(0, 8);
      for (const el of candidates) {
        if (isOwnUiElement(el)) continue;
        const color = readElementColor(el, win);
        if (color && (isHighContrast ? colorDistance(color, BLACK) > 80 : isChromaticAccent(color))) {
          return color;
        }
      }
    }

    return null;
  }

  function sampleFirstTextColor(doc, win, selectors) {
    for (const selector of selectors) {
      const candidates = Array.from(doc?.querySelectorAll?.(selector) || []).slice(0, 6);
      for (const el of candidates) {
        if (isOwnUiElement(el)) continue;
        const color = readElementColor(el, win);
        if (color) return color;
      }
    }
    return null;
  }

  function sampleNativeButtonStyle(doc, win, isHighContrast) {
    const selectors = [
      'ul.action-bar a.btn.primary',
      '.action-bar .btn.primary',
      'ul.action-bar a.btn.success',
      '.action-bar .btn.success',
      'a.btn.primary',
      'button.btn.primary',
      '.btn.primary',
      'a.btn.success',
      'button.btn.success',
      '.btn.success',
    ];
    for (const selector of selectors) {
      const candidates = Array.from(doc?.querySelectorAll?.(selector) || []).slice(0, 4);
      for (const el of candidates) {
        if (isOwnUiElement(el)) continue;
        const bg = readElementBg(el, win, null);
        if (!bg) continue;
        if (!isHighContrast && !isChromaticAccent(bg)) continue;
        const text = readElementColor(el, win);
        return { bg, text };
      }
    }
    return null;
  }

  function buildPaletteTokens({
    mode,
    pageBg,
    surfaceBg,
    borderColor,
    textColor,
    mutedColor,
    headingColor,
    primaryColor,
    nativeButton,
  }) {
    const safeMode = mode === 'dark' || mode === 'high-contrast' ? mode : 'light';
    const fallback = FALLBACK_PALETTES[safeMode];
    const isDark = safeMode === 'dark' || safeMode === 'high-contrast';
    const isHighContrast = safeMode === 'high-contrast';

    if (isHighContrast) {
      const bg = pageBg && relativeLuminance(pageBg) < 0.08 ? pageBg : fallback.bg;
      const surface = surfaceBg && relativeLuminance(surfaceBg) < 0.12 ? surfaceBg : bg;
      const surface2 = mixRgb(surface, WHITE, 0.1);
      const text = ensureContrast(textColor || fallback.text, surface, 12);
      const primarySeed = primaryColor && colorDistance(primaryColor, surface) > 80 ? primaryColor : fallback.primary;
      const primary = ensureContrast(primarySeed, surface, 7);
      const primaryStrong = primary;
      const onPrimary = pickReadableOnColor(primaryStrong);
      const border = ensureContrast(borderColor || primary, surface, 7);
      const muted = ensureContrast(mutedColor || mixRgb(text, primary, 0.25), surface, 7);
      const heading = ensureContrast(headingColor || primary, surface, 7);
      const dim = ensureContrast(mixRgb(text, surface, 0.2), surface, 7);
      const danger = ensureContrast(fallback.danger, surface, 7);

      return {
        mode: 'high-contrast',
        bg: rgbToHex(bg),
        surface: rgbToHex(surface),
        surface2: rgbToHex(surface2),
        border: rgbToHex(border),
        borderSubtle: rgbToHex(border),
        text: rgbToHex(text),
        textSecondary: rgbToHex(text),
        muted: rgbToHex(muted),
        heading: rgbToHex(heading),
        dim: rgbToHex(dim),
        primary: rgbToHex(primary),
        primaryStrong: rgbToHex(primaryStrong),
        onPrimary: rgbToHex(onPrimary),
        primarySoft: rgbToRgba(primary, 0.22),
        primaryBorder: rgbToHex(primary),
        danger: rgbToHex(danger),
        chipBg: rgbToRgba(primary, 0.22),
        chipText: rgbToHex(primary),
        shadow: `0 0 0 2px ${rgbToHex(border)}, 0 18px 40px rgba(0, 0, 0, 0.85)`,
        backdrop: 'rgba(0, 0, 0, 0.82)',
      };
    }

    const matchesMode = (rgb) => Boolean(rgb && (isDark ? relativeLuminance(rgb) < 0.28 : relativeLuminance(rgb) >= 0.28));
    const baseSurface = (matchesMode(surfaceBg) ? surfaceBg : null)
      || (matchesMode(pageBg) ? pageBg : null)
      || fallback.surface;
    const validPageBg = matchesMode(pageBg) ? pageBg : null;
    let baseBg = validPageBg || fallback.bg;
    if (!validPageBg || colorDistance(baseBg, baseSurface) < 12) {
      baseBg = isDark
        ? mixRgb(baseSurface, BLACK, 0.24)
        : mixRgb(baseSurface, { r: 15, g: 23, b: 42, a: 1 }, 0.035);
    }

    const textSeed = textColor || fallback.text;
    let text = ensureContrast(textSeed, baseSurface, isDark ? 12 : 7);
    text = ensureContrast(text, baseBg, isDark ? 10 : 7);

    const surface2 = isDark
      ? mixRgb(baseSurface, WHITE, 0.09)
      : mixRgb(baseSurface, text, 0.05);

    let border = borderColor;
    if (!border || isChromaticAccent(border) || contrastRatio(border, baseSurface) < 1.12 || contrastRatio(border, baseSurface) > 3.2) {
      border = mixRgb(baseSurface, text, isDark ? 0.16 : 0.14);
    }
    const borderSubtle = mixRgb(baseSurface, border, 0.55);

    const mutedSeed = mutedColor || mixRgb(text, baseSurface, isDark ? 0.28 : 0.34);
    let muted = ensureContrast(mutedSeed, baseSurface, isDark ? 5.5 : 4.5);
    muted = ensureContrast(muted, baseBg, 4.5);
    const dim = ensureContrast(mixRgb(text, baseSurface, isDark ? 0.38 : 0.48), baseSurface, 3.5);
    const textSecondary = ensureContrast(mixRgb(text, baseSurface, 0.14), baseSurface, isDark ? 8 : 6);

    const primarySeed = primaryColor && isChromaticAccent(primaryColor) ? primaryColor : fallback.primary;
    const hasChromaticHeading = Boolean(headingColor && isChromaticAccent(headingColor));
    const headingSeed = hasChromaticHeading
      ? headingColor
      : (fallback.heading || primarySeed);
    const heading = ensureContrast(headingSeed, baseSurface, 4.5);
    const primary = hasChromaticHeading
      ? heading
      : ensureContrast(primarySeed, baseSurface, 4.5);

    let primaryStrong = hasChromaticHeading
      ? heading
      : (isDark && fallback.heading
        ? fallback.heading
        : (nativeButton?.bg || mixRgb(primarySeed, BLACK, 0.12)));
    let onPrimary = pickReadableOnColor(primaryStrong);
    if (contrastRatio(onPrimary, primaryStrong) < 4.5) {
      primaryStrong = ensureContrast(primaryStrong, onPrimary, 4.5);
      onPrimary = pickReadableOnColor(primaryStrong);
    }

    const danger = ensureContrast(fallback.danger, baseSurface, 4.5);

    return {
      mode: safeMode,
      bg: rgbToHex(baseBg),
      surface: rgbToHex(baseSurface),
      surface2: rgbToHex(surface2),
      border: rgbToHex(border),
      borderSubtle: rgbToHex(borderSubtle),
      text: rgbToHex(text),
      textSecondary: rgbToHex(textSecondary),
      muted: rgbToHex(muted),
      heading: rgbToHex(heading),
      dim: rgbToHex(dim),
      primary: rgbToHex(primary),
      primaryStrong: rgbToHex(primaryStrong),
      onPrimary: rgbToHex(onPrimary),
      primarySoft: rgbToRgba(primary, isDark ? 0.16 : 0.10),
      primaryBorder: rgbToRgba(primary, isDark ? 0.34 : 0.26),
      danger: rgbToHex(danger),
      chipBg: rgbToRgba(primary, isDark ? 0.18 : 0.10),
      chipText: rgbToHex(primary),
      shadow: isDark
        ? '0 25px 50px -12px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.08)'
        : '0 20px 45px -10px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(15, 23, 42, 0.08)',
      backdrop: isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(15, 23, 42, 0.58)',
    };
  }

  function formatThemeLabel(mode, themeId) {
    const modeLabel = mode === 'high-contrast'
      ? 'Alto contraste'
      : mode === 'dark'
        ? 'Escuro'
        : 'Claro';
    const named = THEME_LABELS[themeId] || (themeId && themeId !== 'custom' ? themeId.charAt(0).toUpperCase() + themeId.slice(1) : '');
    if (!named || named.toLowerCase() === modeLabel.toLowerCase()) return modeLabel;
    return `${modeLabel} (${named})`;
  }

  function detectSuapTheme(options = {}) {
    const doc = options.doc || globalThis.document;
    const win = options.win || globalThis.window;
    const force = Boolean(options.force);
    const onSuap = isSuapHost(win);

    if (!doc || !win || (!force && !onSuap)) {
      return {
        isSuap: onSuap,
        detected: false,
        mode: 'light',
        themeId: 'default',
        label: 'Claro',
        tokens: null,
        signature: 'none',
      };
    }

    const stylesheetThemeId = extractStylesheetThemeId(doc);
    const domThemeHint = extractDomThemeHint(doc);
    const themeId = stylesheetThemeId || domThemeHint || 'default';

    let rootStyles = [];
    try {
      rootStyles = [
        doc.documentElement ? win.getComputedStyle(doc.documentElement) : null,
        doc.body ? win.getComputedStyle(doc.body) : null,
      ].filter(Boolean);
    } catch {
      rootStyles = [];
    }

    const varPageBg = readCustomVar(rootStyles, ['--bg-color', '--background-color', '--suap-bg', '--body-bg']);
    const varSurfaceBg = readCustomVar(rootStyles, ['--surface-color', '--card-bg', '--box-bg', '--suap-surface']);
    const varTextColor = readCustomVar(rootStyles, ['--text-color', '--color-text', '--suap-text', '--body-color']);
    const varBorderColor = readCustomVar(rootStyles, ['--border-color', '--color-border', '--suap-border']);

    const pageBg = varPageBg
      || readElementBg(doc.querySelector('main, #content, .content, .holder'), win, null)
      || readElementBg(doc.body, win, null)
      || readElementBg(doc.documentElement, win, null);

    const surfaceCandidates = [
      doc.querySelector('aside.right .box'),
      doc.querySelector('.box'),
      doc.querySelector('.card'),
      doc.querySelector('.module'),
      doc.querySelector('fieldset.module'),
      options.hostEl && !isOwnUiElement(options.hostEl) ? options.hostEl : null,
      doc.querySelector('aside.right'),
      doc.querySelector('main, #content, .content'),
      doc.body,
    ].filter(Boolean);

    let surfaceEl = null;
    let surfaceBg = varSurfaceBg || null;
    let borderColor = varBorderColor || null;
    let textColor = varTextColor || null;

    for (const el of surfaceCandidates) {
      if (isOwnUiElement(el)) continue;
      if (!surfaceBg) {
        const bg = readElementBg(el, win, pageBg);
        if (bg) {
          surfaceBg = bg;
          surfaceEl = el;
        }
      }
      if (!borderColor) {
        const border = readElementBorder(el, win, surfaceBg || pageBg);
        if (border) borderColor = border;
      }
      if (!textColor) {
        const color = readElementColor(el, win);
        if (color) textColor = color;
      }
      if (surfaceBg && borderColor && textColor) break;
    }

    const contentTextColor = sampleFirstTextColor(doc, win, ['.box dd', 'main dd', '.title-container h2', 'h2', '.box strong', 'main p']);
    if (contentTextColor) {
      textColor = contentTextColor;
    } else if (!textColor) {
      textColor = readElementColor(surfaceEl || doc.querySelector('main, #content') || doc.body, win);
    }
    const mutedColor = sampleFirstTextColor(doc, win, ['.box dt', 'main dt', 'dl dt', '.form-row label']);
    const headingColor = sampleFirstTextColor(doc, win, [
      '.box > h3',
      '.box h3',
      'ul.tabs li.active a',
      '.tabs .active a',
      '.tab-container .active a',
      '.module > h2',
      '.module h2',
    ]);

    const forcedColors = Boolean(win.matchMedia?.('(forced-colors: active)')?.matches);
    const isHighContrastHint = forcedColors || HIGH_CONTRAST_HINTS.test(stylesheetThemeId) || HIGH_CONTRAST_HINTS.test(domThemeHint);
    const isDarkHint = DARK_THEME_HINTS.test(stylesheetThemeId) || DARK_THEME_HINTS.test(domThemeHint);

    const primaryColor = sampleAccentColor(doc, win, rootStyles, isHighContrastHint);
    const nativeButton = sampleNativeButtonStyle(doc, win, isHighContrastHint);
    const bgSample = surfaceBg || pageBg;

    const isPureBlackBg = Boolean(bgSample && bgSample.r === 0 && bgSample.g === 0 && bgSample.b === 0);
    const isYellowAccent = Boolean(primaryColor && primaryColor.r >= 240 && primaryColor.g >= 240 && primaryColor.b <= 40);

    let mode = 'light';
    if (isHighContrastHint) {
      mode = 'high-contrast';
    } else if (
      isPureBlackBg
      && isYellowAccent
      && textColor
      && contrastRatio(textColor, bgSample) >= 14
    ) {
      mode = 'high-contrast';
    } else if (bgSample) {
      mode = relativeLuminance(bgSample) < 0.28 ? 'dark' : 'light';
    } else if (isDarkHint) {
      mode = 'dark';
    }

    const hasComputed = Boolean(pageBg || surfaceBg || textColor || primaryColor);
    const detected = hasComputed || Boolean(stylesheetThemeId || domThemeHint);
    const tokens = buildPaletteTokens({
      mode,
      pageBg,
      surfaceBg,
      borderColor,
      textColor,
      mutedColor,
      headingColor,
      primaryColor,
      nativeButton,
    });

    const signature = [
      mode,
      themeId,
      tokens.bg,
      tokens.surface,
      tokens.border,
      tokens.text,
      tokens.primary,
    ].join('|');

    return {
      isSuap: onSuap || force,
      detected,
      mode,
      themeId,
      label: formatThemeLabel(mode, themeId),
      tokens,
      signature,
    };
  }

  function clearVars(el, names) {
    if (!el?.style) return;
    for (const name of names) {
      el.style.removeProperty(name);
    }
  }

  function setVars(el, map) {
    if (!el?.style || !map) return;
    Object.entries(map).forEach(([name, value]) => {
      if (value != null && value !== '') {
        el.style.setProperty(name, String(value));
      }
    });
  }

  function normalizeElementList(elements) {
    if (!elements) return [];
    if (Array.isArray(elements) || typeof elements[Symbol.iterator] === 'function') {
      return Array.from(elements).filter(Boolean);
    }
    return [elements];
  }

  function applyToToolkit(elements, themeResult, options = {}) {
    const list = normalizeElementList(elements);
    const overrideMode = options.overrideMode || 'auto';

    if (overrideMode === 'light' || overrideMode === 'dark') {
      list.forEach((el) => {
        el.dataset.theme = overrideMode;
        delete el.dataset.suapTheme;
        clearVars(el, TOOLKIT_VAR_NAMES);
      });
      return overrideMode;
    }

    const effective = themeResult?.mode || 'light';
    const tokens = themeResult?.tokens;
    list.forEach((el) => {
      el.dataset.theme = effective;
      if (themeResult?.themeId) el.dataset.suapTheme = themeResult.themeId;
      if (tokens && themeResult?.detected) {
        setVars(el, {
          '--suape-bg': tokens.bg,
          '--suape-surface': tokens.surface,
          '--suape-surface-2': tokens.surface2,
          '--suape-border': tokens.border,
          '--suape-text': tokens.text,
          '--suape-muted': tokens.muted,
          '--suape-heading': tokens.heading,
          '--suape-primary': tokens.primary,
          '--suape-primary-strong': tokens.primaryStrong,
          '--suape-primary-soft': tokens.primarySoft,
          '--suape-on-primary': tokens.onPrimary,
          '--suape-danger': tokens.danger,
          '--suape-chip-bg': tokens.chipBg,
          '--suape-chip-text': tokens.chipText,
          '--suape-shadow': tokens.shadow,
          '--suape-backdrop': tokens.backdrop,
        });
      } else {
        clearVars(el, TOOLKIT_VAR_NAMES);
      }
    });
    return effective;
  }

  function applyToCommandPalette(elements, themeResult, options = {}) {
    const list = normalizeElementList(elements);
    const overrideMode = options.overrideMode || 'auto';

    if (overrideMode === 'light' || overrideMode === 'dark' || !themeResult?.isSuap || !themeResult?.tokens) {
      const effective = overrideMode === 'dark' ? 'dark' : 'light';
      list.forEach((el) => {
        el.dataset.theme = effective;
        delete el.dataset.suapTheme;
        clearVars(el, CP_VAR_NAMES);
      });
      return effective;
    }

    const tokens = themeResult.tokens;
    const isDark = tokens.mode === 'dark' || tokens.mode === 'high-contrast';
    list.forEach((el) => {
      el.dataset.theme = tokens.mode;
      if (themeResult.themeId) el.dataset.suapTheme = themeResult.themeId;
      if (themeResult.detected) {
        setVars(el, {
          '--suape-cp-bg': tokens.surface,
          '--suape-cp-dialog-bg': tokens.surface,
          '--suape-cp-header-bg': tokens.surface,
          '--suape-cp-border': tokens.border,
          '--suape-cp-border-subtle': tokens.borderSubtle,
          '--suape-cp-text': tokens.text,
          '--suape-cp-text-muted': tokens.muted,
          '--suape-cp-text-dim': tokens.dim,
          '--suape-cp-primary': tokens.primary,
          '--suape-cp-primary-soft': tokens.primarySoft,
          '--suape-cp-primary-border': tokens.primaryBorder,
          '--suape-cp-chip-bg': isDark ? tokens.surface2 : tokens.surface,
          '--suape-cp-chip-border': tokens.border,
          '--suape-cp-chip-text': tokens.textSecondary,
          '--suape-cp-chip-hover-bg': tokens.surface2,
          '--suape-cp-chip-active-bg': tokens.primaryStrong,
          '--suape-cp-chip-active-text': tokens.onPrimary,
          '--suape-cp-screen-icon-bg': tokens.surface2,
          '--suape-cp-screen-icon-color': tokens.muted,
          '--suape-cp-kbd-bg': tokens.surface2,
          '--suape-cp-kbd-border': tokens.border,
          '--suape-cp-kbd-text': tokens.muted,
          '--suape-cp-footer-bg': tokens.bg,
          '--suape-cp-item-hover': tokens.primarySoft,
          '--suape-cp-item-selected': tokens.primarySoft,
          '--suape-cp-item-selected-border': tokens.primaryBorder,
          '--suape-cp-shadow': tokens.shadow,
        });
      } else {
        clearVars(el, CP_VAR_NAMES);
      }
    });
    return tokens.mode;
  }

  function applyToPastePicker(elements, themeResult) {
    const list = normalizeElementList(elements);
    if (!themeResult?.isSuap || !themeResult?.tokens) {
      list.forEach((el) => {
        delete el.dataset.theme;
        delete el.dataset.suapTheme;
        clearVars(el, PASTE_VAR_NAMES);
      });
      return 'light';
    }

    const tokens = themeResult.tokens;
    list.forEach((el) => {
      el.dataset.theme = tokens.mode;
      if (themeResult.themeId) el.dataset.suapTheme = themeResult.themeId;
      if (themeResult.detected) {
        setVars(el, {
          '--suape-paste-backdrop': tokens.backdrop,
          '--suape-paste-bg': tokens.bg,
          '--suape-paste-surface': tokens.surface,
          '--suape-paste-surface-2': tokens.surface2,
          '--suape-paste-border': tokens.border,
          '--suape-paste-border-subtle': tokens.borderSubtle,
          '--suape-paste-text': tokens.text,
          '--suape-paste-text-secondary': tokens.textSecondary,
          '--suape-paste-muted': tokens.muted,
          '--suape-paste-dim': tokens.dim,
          '--suape-paste-primary': tokens.primary,
          '--suape-paste-primary-strong': tokens.primaryStrong,
          '--suape-paste-primary-soft': tokens.primarySoft,
          '--suape-paste-primary-border': tokens.primaryBorder,
          '--suape-paste-on-primary': tokens.onPrimary,
          '--suape-paste-shadow': tokens.shadow,
        });
      } else {
        clearVars(el, PASTE_VAR_NAMES);
      }
    });
    return tokens.mode;
  }

  function getNoticeStyles(tone, themeResult) {
    const tokens = themeResult?.tokens;
    const isError = tone === 'error';
    if (!tokens || !themeResult?.detected) {
      return isError
        ? { bg: '#fef2f2', border: '#fecaca', text: '#7f1d1d', muted: '#991b1b', badgeBg: '#fee2e2', badgeText: '#991b1b', accentBg: '#b91c1c', accentText: '#ffffff' }
        : { bg: '#f0f7ff', border: '#bfdbfe', text: '#0f172a', muted: '#334155', badgeBg: '#dbeafe', badgeText: '#1d4ed8', accentBg: '#047857', accentText: '#ffffff' };
    }
    if (isError) {
      return {
        bg: tokens.surface,
        border: tokens.danger,
        text: tokens.text,
        muted: tokens.danger,
        badgeBg: tokens.mode === 'light' ? '#fee2e2' : 'rgba(248, 113, 113, 0.2)',
        badgeText: tokens.danger,
        accentBg: tokens.danger,
        accentText: rgbToHex(pickReadableOnColor(parseCssColor(tokens.danger) || BLACK)),
      };
    }
    return {
      bg: tokens.surface,
      border: tokens.primaryBorder,
      text: tokens.text,
      muted: tokens.muted,
      badgeBg: tokens.primarySoft,
      badgeText: tokens.primary,
      accentBg: tokens.primaryStrong,
      accentText: tokens.onPrimary,
    };
  }

  function watchSuapTheme(onChange, options = {}) {
    const doc = options.doc || globalThis.document;
    const win = options.win || globalThis.window;
    if (!doc || !win || typeof onChange !== 'function') return () => {};
    if (!options.force && !isSuapHost(win)) return () => {};

    let lastSignature = detectSuapTheme(options).signature;
    let timer = null;
    const scheduleCheck = () => {
      if (timer) win.clearTimeout(timer);
      timer = win.setTimeout(() => {
        timer = null;
        if (!doc?.documentElement || !doc?.body) return;
        const next = detectSuapTheme(options);
        if (next.signature !== lastSignature) {
          lastSignature = next.signature;
          onChange(next);
        }
      }, 120);
    };

    const observer = typeof MutationObserver === 'function'
      ? new MutationObserver(scheduleCheck)
      : null;

    if (observer) {
      if (doc.head) observer.observe(doc.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'disabled'] });
      if (doc.documentElement) observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-tema'] });
      if (doc.body) observer.observe(doc.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-tema'] });
    }

    const mediaQueries = ['(prefers-color-scheme: dark)', '(prefers-contrast: more)', '(forced-colors: active)']
      .map((query) => {
        try {
          return win.matchMedia ? win.matchMedia(query) : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    mediaQueries.forEach((mq) => {
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', scheduleCheck);
    });

    return () => {
      if (timer) win.clearTimeout(timer);
      observer?.disconnect();
      mediaQueries.forEach((mq) => {
        if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', scheduleCheck);
      });
    };
  }

  globalThis.SiagesSuapTheme = {
    TOOLKIT_VAR_NAMES,
    CP_VAR_NAMES,
    PASTE_VAR_NAMES,
    parseCssColor,
    compositeOver,
    relativeLuminance,
    contrastRatio,
    colorSaturation,
    mixRgb,
    rgbToHex,
    rgbToRgba,
    pickReadableOnColor,
    ensureContrast,
    isSuapHost,
    detectSuapTheme,
    buildPaletteTokens,
    applyToToolkit,
    applyToCommandPalette,
    applyToPastePicker,
    getNoticeStyles,
    watchSuapTheme,
  };
})();
