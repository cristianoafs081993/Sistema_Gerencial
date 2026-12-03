import type { SuapDadosCompletos, SuapNotaFiscal } from '@/types';

import { dedupeInvoices } from '../../supabase/functions/_shared/invoice_utils';

export function getNotasFiscais(dadosCompletos?: SuapDadosCompletos | null): SuapNotaFiscal[] {
  const notas = (dadosCompletos?.notas_fiscais || []).filter((nota) =>
    Boolean(nota.numero?.trim() || nota.data_emissao?.trim() || nota.valor?.trim()),
  );
  // Registros antigos podem ter a mesma nota repetida pela IA (bruto e liquido como notas diferentes).
  const unicas = dedupeInvoices(notas.map((nota) => ({
    numero: nota.numero ?? null,
    data_emissao: nota.data_emissao ?? null,
    valor: nota.valor ?? null,
  })));
  return unicas.map((nota) => ({
    numero: nota.numero ?? undefined,
    data_emissao: nota.data_emissao ?? undefined,
    valor: nota.valor ?? undefined,
  }));
}

export function formatNotasFiscaisField(
  notasFiscais: SuapNotaFiscal[],
  field: keyof SuapNotaFiscal,
  fallback = '-',
): string {
  const values = notasFiscais
    .map((nota) => nota[field]?.trim())
    .filter((value): value is string => Boolean(value));
  return values.length > 0 ? values.join('\n') : fallback;
}

export function hasNotaFiscalNumero(notasFiscais: SuapNotaFiscal[]): boolean {
  return notasFiscais.some((nota) => Boolean(nota.numero?.trim()));
}
