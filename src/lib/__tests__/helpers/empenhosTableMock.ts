export type EmpenhoRowMock = {
  id: string;
  campus_uasg: string;
  numero: string;
  tipo?: string | null;
  status?: string | null;
  [coluna: string]: unknown;
};

type MockError = { message: string } | null;

export type EmpenhosTableMockOptions = {
  /** Faz o upsert em lote falhar (para testar a volta ao modo uma a uma). */
  falharUpsert?: boolean;
  /** Faz o insert em lote (mais de uma linha) falhar. */
  falharInsertEmLote?: boolean;
  /** Números que falham quando gravados um a um. */
  numerosComErro?: string[];
};

/**
 * Tabela `empenhos` em memória, com o subconjunto de consultas que syncSiafiDataToDb usa:
 * select().eq('campus_uasg').in('numero'), upsert(linhas, { onConflict: 'campus_uasg,numero' }),
 * insert(linha | linhas) e update().eq('id').eq('campus_uasg').
 * `updates` guarda cada linha alterada (por upsert ou update) e `inserts` cada linha criada;
 * `chamadas` conta as requisições de escrita, para conferir que a importação grava em lote.
 */
export function createEmpenhosTableMock(initial: EmpenhoRowMock[] = [], options: EmpenhosTableMockOptions = {}) {
  const rows: EmpenhoRowMock[] = initial.map((row) => ({ ...row }));
  const updates: Array<{ id: string; campus_uasg?: string; payload: Record<string, unknown> }> = [];
  const inserts: Record<string, unknown>[] = [];
  const chamadas = { select: 0, upsert: 0, insert: 0, update: 0 };
  const comErro = new Set(options.numerosComErro ?? []);

  const thenable = <T>(executar: () => T) => ({
    then: (resolve: (value: T) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve().then(executar).then(resolve, reject),
  });

  const criar = (payload: Record<string, unknown>) => {
    const novo: EmpenhoRowMock = {
      ...payload,
      id: `novo-${inserts.length + 1}`,
      campus_uasg: String(payload.campus_uasg),
      numero: String(payload.numero),
    };
    inserts.push(payload);
    rows.push(novo);
    return novo;
  };

  const from = (table: string) => {
    if (table !== 'empenhos') throw new Error(`Tabela inesperada no teste: ${table}`);

    return {
      select: () => {
        chamadas.select += 1;
        const filtros: Record<string, string> = {};
        const consulta = {
          eq: (coluna: string, valor: string) => {
            filtros[coluna] = valor;
            return consulta;
          },
          in: async (coluna: string, valores: string[]) => ({
            data: rows
              .filter(
                (row) =>
                  valores.includes(String(row[coluna])) &&
                  Object.entries(filtros).every(([key, value]) => row[key] === value),
              )
              .map((row) => ({ ...row })),
            error: null,
          }),
        };
        return consulta;
      },
      upsert: (linhas: Record<string, unknown>[], opts?: { onConflict?: string }) => {
        chamadas.upsert += 1;
        return thenable((): { error: MockError } => {
          if (opts?.onConflict !== 'campus_uasg,numero') return { error: { message: 'onConflict inesperado' } };
          if (options.falharUpsert) return { error: { message: 'falha simulada no lote' } };
          const chaves = linhas.map((linha) => `${linha.campus_uasg}|${linha.numero}`);
          if (new Set(chaves).size !== chaves.length) {
            return { error: { message: 'ON CONFLICT DO UPDATE command cannot affect row a second time' } };
          }
          const formatos = new Set(linhas.map((linha) => Object.keys(linha).sort().join(',')));
          if (formatos.size > 1) return { error: { message: 'linhas com colunas diferentes no mesmo lote' } };
          linhas.forEach((linha) => {
            const existente = rows.find((row) => row.campus_uasg === linha.campus_uasg && row.numero === linha.numero);
            if (existente) {
              Object.assign(existente, linha);
              updates.push({ id: existente.id, campus_uasg: String(linha.campus_uasg), payload: linha });
            } else {
              criar(linha);
            }
          });
          return { error: null };
        });
      },
      update: (payload: Record<string, unknown>) => {
        chamadas.update += 1;
        const filtros: Record<string, string> = {};
        const consulta = {
          eq: (coluna: string, valor: string) => {
            filtros[coluna] = valor;
            return consulta;
          },
          ...thenable((): { error: MockError } => {
            const alvo = rows.find((row) => row.id === filtros.id);
            if (alvo && comErro.has(alvo.numero)) return { error: { message: 'falha simulada' } };
            if (alvo) Object.assign(alvo, payload);
            updates.push({ id: filtros.id, campus_uasg: filtros.campus_uasg, payload });
            return { error: null };
          }),
        };
        return consulta;
      },
      insert: (payload: Record<string, unknown> | Record<string, unknown>[]) => {
        chamadas.insert += 1;
        const linhas = Array.isArray(payload) ? payload : [payload];
        return thenable((): { error: MockError } => {
          if (linhas.length > 1 && options.falharInsertEmLote) return { error: { message: 'falha simulada no lote' } };
          if (linhas.some((linha) => comErro.has(String(linha.numero)))) return { error: { message: 'falha simulada' } };
          const duplicada = linhas.find((linha) =>
            rows.some((row) => row.campus_uasg === linha.campus_uasg && row.numero === linha.numero),
          );
          if (duplicada) return { error: { message: 'duplicate key value violates unique constraint' } };
          linhas.forEach(criar);
          return { error: null };
        });
      },
    };
  };

  return { from, rows, updates, inserts, chamadas };
}
