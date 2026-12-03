// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type DedupeApi = { dedupeInvoices: (list: unknown) => Array<Record<string, unknown>> };

function loadExtensionDedupe(): DedupeApi {
  const sandbox: { SiagesInvoiceDedupe?: DedupeApi } = {};
  const script = readFileSync(extensionFixturePath('invoice-dedupe.js'), 'utf8');
  new Function('globalThis', 'window', script)(sandbox, sandbox);
  if (!sandbox.SiagesInvoiceDedupe) throw new Error('invoice-dedupe.js nao expôs SiagesInvoiceDedupe');
  return sandbox.SiagesInvoiceDedupe;
}

describe('extensao: notas fiscais sem repeticao', () => {
  it('processo 508723: mostra uma unica nota com o valor bruto', () => {
    const { dedupeInvoices } = loadExtensionDedupe();
    expect(dedupeInvoices([
      { numero: '170593045', data_emissao: '27/11/2026', valor: '16.938,73' },
      { numero: '170593045', data_emissao: null, valor: '17.851,40' },
      { numero: null, data_emissao: null, valor: '17.851,40' },
    ])).toEqual([{ numero: '170593045', data_emissao: '27/11/2026', valor: '17.851,40' }]);
  });

  it('carrega o script antes do painel do processo e do Alt+V', () => {
    const manifest = JSON.parse(readFileSync(extensionFixturePath('manifest.json'), 'utf8'));
    const scripts = manifest.content_scripts.map((entry: { js: string[] }) => entry.js);
    for (const target of ['process-document.js', 'process-paste-picker.js']) {
      const js = scripts.find((list: string[]) => list.includes(target));
      expect(js.indexOf('invoice-dedupe.js')).toBeGreaterThan(-1);
      expect(js.indexOf('invoice-dedupe.js')).toBeLessThan(js.indexOf(target));
    }
  });
});
