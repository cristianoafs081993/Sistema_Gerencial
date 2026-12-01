import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { pickRotationUasgs } from '../atasRegistroPrecos';
import { DEFAULT_PNCP_UASGS } from '../licitacoesPncp';

const root = resolve(__dirname, '../../..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

describe('sincronizacao rotativa dos pregoes PNCP', () => {
  it('avanca a fila mesmo quando a tentativa anterior falhou ou ficou presa', () => {
    const [primeira, segunda, terceira] = DEFAULT_PNCP_UASGS;
    // O modo rotate passa todas as execucoes rotate recentes, sem filtrar status.
    const runs = [
      { started_at: '2026-12-01T10:15:00Z', unidade_codigos: [primeira] },
      { started_at: '2026-12-01T10:45:00Z', unidade_codigos: [segunda] },
    ];

    expect(pickRotationUasgs(DEFAULT_PNCP_UASGS, runs, 1)).toEqual([terceira]);
  });

  it('volta para a UASG tentada ha mais tempo depois de percorrer o catalogo', () => {
    const runs = DEFAULT_PNCP_UASGS.map((codigo, index) => ({
      started_at: new Date(Date.UTC(2026, 11, 1, 0, index * 30)).toISOString(),
      unidade_codigos: [codigo],
    }));

    expect(pickRotationUasgs(DEFAULT_PNCP_UASGS, runs, 1)).toEqual([DEFAULT_PNCP_UASGS[0]]);
  });

  it('troca o cron diario (19 UASGs numa chamada) pelo cron rotativo', () => {
    const sql = read('supabase/migrations/20261201120000_licitacoes_pncp_rotate.sql');

    expect(sql).toMatch(/cron\.unschedule\('sync-licitacoes-pncp-daily'\)/);
    expect(sql).toMatch(/cron\.schedule\(\s*'sync-licitacoes-pncp-rotativo',\s*'15,45 \* \* \* \*'/);
    expect(sql).toContain('"mode": "rotate"');
    expect(sql).toMatch(/set status = 'error'[\s\S]*where status = 'running'/);
  });

  it('a function atende o modo rotate e registra o modo na trilha', () => {
    const source = read('supabase/functions/sync-licitacoes-pncp/index.ts');

    expect(source).toContain("if (body.mode === 'rotate') return jsonResponse(await runRotate(supabase, body));");
    expect(source).toContain(".eq('details->>mode', 'rotate')");
    expect(source).toContain("mode: body.mode ?? 'sync'");
  });
});
