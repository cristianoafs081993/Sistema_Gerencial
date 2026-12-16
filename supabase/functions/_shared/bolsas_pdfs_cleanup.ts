// Limpeza diária dos PDFs que o orientador anexou no módulo Bolsas (bucket bolsas-docs).
// O prazo de guarda é calculado no banco (bolsa_calcular_apagar_em); aqui só se apagam os vencidos:
// primeiro o arquivo no Storage, depois a marca apagado_em na linha (o histórico do documento fica).

export const BOLSAS_DOCS_BUCKET = 'bolsas-docs';

type Result<T> = { data: T | null; error: unknown };

export interface BolsasPdfsCleanupStore {
  vencidos: (limit: number) => Promise<Result<Array<{ id: string; storage_path: string | null }>>>;
  remove: (paths: string[]) => Promise<Result<unknown>>;
  marcarApagado: (id: string) => Promise<Result<unknown>>;
}

export interface BolsasPdfsCleanupSummary {
  deletedObjects: number;
  markedRows: number;
  failedBatches: number;
}

export async function runBolsasPdfsCleanup(
  store: BolsasPdfsCleanupStore,
  { batchSize = 100, maxBatches = 20 }: { batchSize?: number; maxBatches?: number } = {},
): Promise<BolsasPdfsCleanupSummary> {
  let deletedObjects = 0;
  let markedRows = 0;
  let failedBatches = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    const { data, error } = await store.vencidos(batchSize);
    if (error) throw error;
    const rows = (data || []).filter((row) => row.id);
    if (!rows.length) break;
    const paths = rows.map((row) => row.storage_path).filter((path): path is string => Boolean(path));
    if (paths.length) {
      const removed = await store.remove(paths);
      if (removed.error) {
        // Falha do Storage: nada é marcado, a próxima execução tenta de novo.
        failedBatches += 1;
        break;
      }
      deletedObjects += paths.length;
    }
    for (const row of rows) {
      const marked = await store.marcarApagado(row.id);
      if (marked.error) throw marked.error;
      markedRows += 1;
    }
    if (rows.length < batchSize) break;
  }
  return { deletedObjects, markedRows, failedBatches };
}
