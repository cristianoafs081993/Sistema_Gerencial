import type { AtaItemSaldoRow } from '@/services/atasRegistroPrecos';

export type VigenciaTone = 'critical' | 'warning' | 'ok' | 'expired' | 'unknown';

/** Faixa de vencimento usada nas telas de atas: até 30 dias crítico, até 90 dias atenção. */
export function getVigenciaTone(diasParaVencer: number | null | undefined): VigenciaTone {
  if (diasParaVencer === null || diasParaVencer === undefined || !Number.isFinite(diasParaVencer)) return 'unknown';
  if (diasParaVencer < 0) return 'expired';
  if (diasParaVencer <= 30) return 'critical';
  if (diasParaVencer <= 90) return 'warning';
  return 'ok';
}

export function diasParaVencerDe(dataVigenciaFinal: string | null | undefined, today = new Date()): number | null {
  if (!dataVigenciaFinal) return null;
  const end = Date.parse(`${dataVigenciaFinal.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(end)) return null;
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((end - start) / 86_400_000);
}

export function formatVencimento(diasParaVencer: number | null | undefined) {
  if (diasParaVencer === null || diasParaVencer === undefined) return 'Sem data';
  if (diasParaVencer < 0) return `Vencida há ${Math.abs(diasParaVencer)} dia(s)`;
  if (diasParaVencer === 0) return 'Vence hoje';
  if (diasParaVencer === 1) return 'Vence amanhã';
  return `Vence em ${diasParaVencer} dias`;
}

export type SaldoTone = 'empty' | 'low' | 'ok' | 'unknown';

/** Saldo zero: cinza. Abaixo de 20% do registrado: atenção. */
export function getSaldoTone(row: Pick<AtaItemSaldoRow, 'saldoEmpenho' | 'percentualSaldo'>): SaldoTone {
  if (row.saldoEmpenho === null) return 'unknown';
  if (row.saldoEmpenho <= 0) return 'empty';
  if (row.percentualSaldo !== null && row.percentualSaldo < 0.2) return 'low';
  return 'ok';
}

/** Empenhado pelo campus no item = (registrado − saldo para empenho) × valor unitário, a partir do saldo oficial da ARP. */
export function valorEmpenhadoDe(row: Pick<AtaItemSaldoRow, 'quantidadeRegistrada' | 'saldoEmpenho' | 'valorUnitario'>): number | null {
  if (row.quantidadeRegistrada === null || row.saldoEmpenho === null || row.valorUnitario === null) return null;
  return Math.max(row.quantidadeRegistrada - row.saldoEmpenho, 0) * row.valorUnitario;
}

export function formatQuantidade(value: number | null | undefined) {
  if (value === null || value === undefined) return '-';
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

export function formatMoeda(value: number | null | undefined) {
  if (value === null || value === undefined) return '-';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatDataCurta(value: string | null | undefined) {
  if (!value) return '-';
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

/** "há 3 horas", "há 2 dias" — para a faixa de status da sincronização. */
export function formatTempoDecorrido(iso: string | null | undefined, now = new Date()) {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const minutes = Math.max(0, Math.round((now.getTime() - then) / 60_000));
  if (minutes < 1) return 'agora há pouco';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `há ${hours} hora${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `há ${days} dias`;
}

export function papelDaUnidade(tipoUnidade: string | null | undefined) {
  const tipo = String(tipoUnidade ?? '').toUpperCase();
  if (tipo === 'GERENCIADORA') return 'Gerenciador';
  if (tipo === 'PARTICIPANTE') return 'Participante';
  if (tipo.includes('NAO') || tipo.includes('NÃO')) return 'Não participante';
  return tipo ? tipoUnidade! : '-';
}

export function buildItensSaldoExportRows(rows: AtaItemSaldoRow[], escopo: 'campus' | 'ifrn') {
  return rows.map((row) => {
    const base: Record<string, string | number> = {
      Ata: row.numeroAta,
      'Compra': row.numeroCompra && row.anoCompra ? `${row.numeroCompra}/${row.anoCompra}` : row.numeroCompra ?? '',
      'UASG gerenciadora': row.unidadeGerenciadoraCodigo,
      Gerenciadora: row.unidadeGerenciadoraNome ?? '',
      'Vigência final': formatDataCurta(row.dataVigenciaFinal),
      'Dias para vencer': row.diasParaVencer ?? '',
      Item: row.numeroItem,
      'Código CATMAT/CATSER': row.codigoItem ?? '',
      Descrição: row.descricaoItem ?? '',
      Fornecedor: row.fornecedorNome ?? '',
      'CNPJ fornecedor': row.fornecedorNi ?? '',
      'Valor unitário': row.valorUnitario ?? '',
    };
    if (escopo === 'campus') {
      return {
        ...base,
        Unidade: row.unidadeCodigo ?? '',
        Papel: papelDaUnidade(row.tipoUnidade),
        'Qtd. registrada': row.quantidadeRegistrada ?? '',
        'Saldo (qtd.)': row.saldoEmpenho ?? '',
        'Saldo (R$)': row.valorSaldo ?? '',
        'Empenhado (R$)': valorEmpenhadoDe(row) ?? '',
      };
    }
    return {
      ...base,
      'Qtd. homologada': row.quantidadeHomologada ?? '',
      'Máximo para adesão': row.maximoAdesao ?? '',
    };
  });
}

export function getItensSaldoExportFileName(escopo: 'campus' | 'ifrn', unidade: string | null, date = new Date()) {
  const stamp = date.toISOString().slice(0, 10);
  return escopo === 'campus' && unidade
    ? `atas-saldo-${unidade}-${stamp}.xlsx`
    : `atas-itens-ifrn-${stamp}.xlsx`;
}
