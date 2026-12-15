// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { runBolsasPdfsCleanup, type BolsasPdfsCleanupStore } from '../../../supabase/functions/_shared/bolsas_pdfs_cleanup';

function store(lotes: Array<Array<{ id: string; storage_path: string | null }>>, removeError: unknown = null): BolsasPdfsCleanupStore {
  const pendentes = [...lotes];
  return {
    vencidos: vi.fn(async () => ({ data: pendentes.shift() || [], error: null })),
    remove: vi.fn().mockResolvedValue({ data: [], error: removeError }),
    marcarApagado: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
}

describe('limpeza dos PDFs das bolsas', () => {
  it('apaga os arquivos vencidos e marca cada documento', async () => {
    const s = store([[{ id: '1', storage_path: 'a.pdf' }, { id: '2', storage_path: 'b.pdf' }]]);
    const resumo = await runBolsasPdfsCleanup(s, { batchSize: 100 });
    expect(resumo).toEqual({ deletedObjects: 2, markedRows: 2, failedBatches: 0 });
    expect(s.remove).toHaveBeenCalledWith(['a.pdf', 'b.pdf']);
  });

  it('nao marca nada quando o Storage falha', async () => {
    const s = store([[{ id: '1', storage_path: 'a.pdf' }]], new Error('storage fora'));
    const resumo = await runBolsasPdfsCleanup(s);
    expect(resumo).toEqual({ deletedObjects: 0, markedRows: 0, failedBatches: 1 });
    expect(s.marcarApagado).not.toHaveBeenCalled();
  });

  it('segue para o proximo lote quando o anterior veio cheio', async () => {
    const s = store([[{ id: '1', storage_path: 'a.pdf' }, { id: '2', storage_path: null }], [{ id: '3', storage_path: 'c.pdf' }]]);
    const resumo = await runBolsasPdfsCleanup(s, { batchSize: 2 });
    expect(resumo).toEqual({ deletedObjects: 2, markedRows: 3, failedBatches: 0 });
  });
});
