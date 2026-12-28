import { describe, expect, it } from 'vitest';

import { sanitizeSuapExtensionTheme } from '@/lib/suapExtensionDispatch';
import {
  applySuapThemeToDocument,
  hexToHslChannels,
  parseSuapThemeModeFromSearch,
} from '@/lib/suapExtensionTheme';

describe('suapExtensionTheme', () => {
  it('converte hex #rrggbb para canais HSL do Tailwind e rejeita entradas invalidas', () => {
    expect(hexToHslChannels('#ffffff')).toBe('0 0% 100%');
    expect(hexToHslChannels('#000000')).toBe('0 0% 0%');
    expect(hexToHslChannels('#14b8aa')).toBe('175 80% 40%');
    expect(hexToHslChannels('rgb(0,0,0)')).toBeNull();
  });

  it('sanitiza tema recebido por postMessage descartando valores nao hex', () => {
    expect(sanitizeSuapExtensionTheme({
      mode: 'dark',
      bg: '#18181B',
      primary: 'red; background:url(x)',
      surface: '#202124',
    })).toEqual({
      mode: 'dark',
      bg: '#18181b',
      surface: '#202124',
    });
    expect(sanitizeSuapExtensionTheme({ mode: 'invalido' })).toBeUndefined();
  });

  it('le o modo inicial da query string e aplica/restaura variaveis CSS no documento', () => {
    expect(parseSuapThemeModeFromSearch('?theme=dark')).toBe('dark');
    expect(parseSuapThemeModeFromSearch('?theme=high-contrast')).toBe('high-contrast');
    expect(parseSuapThemeModeFromSearch('?theme=outro')).toBeNull();

    const cleanup = applySuapThemeToDocument({ mode: 'dark', primary: '#14b8aa', surface: '#1e1e1e' });
    expect(document.documentElement.dataset.suapDispatchTheme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('175 80% 40%');
    expect(document.documentElement.style.getPropertyValue('--card')).toBe('0 0% 12%');

    cleanup();
    expect(document.documentElement.dataset.suapDispatchTheme).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('');
  });
});
