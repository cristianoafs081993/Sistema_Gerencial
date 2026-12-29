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
export type AdesaoTone = 'ok' | 'low' | 'empty' | 'denied' | 'unknown';

/** Saldo zero: cinza. Abaixo de 20% do registrado: atenção. */
export function getSaldoTone(row: Pick<AtaItemSaldoRow, 'saldoEmpenho' | 'percentualSaldo'>): SaldoTone {
  if (row.saldoEmpenho === null) return 'unknown';
  if (row.saldoEmpenho <= 0) return 'empty';
  if (row.percentualSaldo !== null && row.percentualSaldo < 0.2) return 'low';
  return 'ok';
}

/** Classifica a disponibilidade de adesão (carona) de um item a partir dos dados oficiais do Compras.gov. */
export function getAdesaoTone(
  row: Pick<AtaItemSaldoRow, 'aceitaAdesao' | 'qtdLimiteAdesao' | 'saldoAdesoes'>,
): AdesaoTone {
  if (row.aceitaAdesao === false) return 'denied';
  if (row.aceitaAdesao === null && row.qtdLimiteAdesao === null && row.saldoAdesoes === null) return 'unknown';
  if (row.saldoAdesoes === null) return 'unknown';
  if (row.saldoAdesoes <= 0) return 'empty';
  if (row.qtdLimiteAdesao && row.qtdLimiteAdesao > 0 && row.saldoAdesoes / row.qtdLimiteAdesao < 0.2) return 'low';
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

const OBJETO_ATA_PREFIXOS: RegExp[] = [
  /^a\s+presente\s+ata(?:\s+de\s+registro\s+de\s+pre[cç]os)?\s+tem\s+(?:por|como)\s+objeto\s+(?:o\s+)?(?:registro\s+de\s+pre[cç]os\s+(?:para|visando)\s+(?:a\s+|o\s+)?)?(?:eventual\s+)?/i,
  /^o\s+presente\s+instrumento\s+tem\s+(?:por|como)\s+objeto\s+(?:o\s+)?(?:registro\s+de\s+pre[cç]os\s+(?:para|visando)\s+(?:a\s+|o\s+)?)?(?:eventual\s+)?/i,
  /^ata\s+de\s+registro\s+de\s+pre[cç]os\s+(?:para|visando)\s+(?:a\s+|o\s+)?(?:eventual\s+)?/i,
  /^registro\s+de\s+pre[cç]os\s+(?:para|visando)\s+(?:a\s+|o\s+)?(?:eventual\s+)?/i,
  /^eventual\s+/i,
];

/** Remove o preâmbulo burocrático comum nas atas do PNCP para facilitar a leitura na tabela. */
export function resumirObjetoAta(objeto: string | null | undefined): string {
  const original = String(objeto ?? '').replace(/\s+/g, ' ').trim();
  if (!original) return '-';

  let limpo = original;
  for (const regex of OBJETO_ATA_PREFIXOS) {
    const proximo = limpo.replace(regex, '').trim();
    if (proximo && proximo !== limpo) {
      limpo = proximo;
      break;
    }
  }
  limpo = limpo.replace(/^[:;\-–—,\s]+/, '').trim();
  if (!limpo) return original;
  return limpo.charAt(0).toUpperCase() + limpo.slice(1);
}

export type AtaAdesaoResumo = {
  itensSincronizados: number;
  itensAceitamAdesao: number;
  itensNaoAceitamAdesao: number;
  itensComSaldoAdesao: number;
  qtdLimiteAdesaoTotal: number;
  saldoAdesoesTotal: number;
  temAdesaoSincronizada: boolean;
};

/**
 * Agrega por ata os dados oficiais de adesão (carona) dos itens: aceitaAdesao, qtdLimiteAdesao e saldoAdesoes.
 * Deduplica por itemKey porque esses três campos representam o limite/saldo global do item na ata (repetido em cada unidade).
 */
export function agruparAdesaoPorAta(
  linhas: Array<Pick<AtaItemSaldoRow, 'ataKey' | 'aceitaAdesao' | 'qtdLimiteAdesao' | 'saldoAdesoes'> & { itemKey?: string }>,
): Record<string, AtaAdesaoResumo> {
  const mapa: Record<string, AtaAdesaoResumo> = {};
  const vistos = new Set<string>();
  for (const linha of linhas) {
    if (!linha.ataKey) continue;
    if (linha.itemKey) {
      const chave = `${linha.ataKey}::${linha.itemKey}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
    }
    const atual = mapa[linha.ataKey] ?? {
      itensSincronizados: 0,
      itensAceitamAdesao: 0,
      itensNaoAceitamAdesao: 0,
      itensComSaldoAdesao: 0,
      qtdLimiteAdesaoTotal: 0,
      saldoAdesoesTotal: 0,
      temAdesaoSincronizada: false,
    };
    const temDado = linha.aceitaAdesao !== null || linha.qtdLimiteAdesao !== null || linha.saldoAdesoes !== null;
    if (temDado) {
      atual.temAdesaoSincronizada = true;
      atual.itensSincronizados += 1;
      if (linha.aceitaAdesao === true) {
        atual.itensAceitamAdesao += 1;
        if ((linha.saldoAdesoes ?? 0) > 0) atual.itensComSaldoAdesao += 1;
        atual.qtdLimiteAdesaoTotal += Math.max(linha.qtdLimiteAdesao ?? 0, 0);
        atual.saldoAdesoesTotal += Math.max(linha.saldoAdesoes ?? 0, 0);
      } else if (linha.aceitaAdesao === false) {
        atual.itensNaoAceitamAdesao += 1;
      }
    }
    mapa[linha.ataKey] = atual;
  }
  return mapa;
}

export type AtaSaldoResumo = {
  itensRegistrados: number;
  itensComSaldo: number;
  valorSaldo: number;
  valorEmpenhado: number;
  temSaldoSincronizado: boolean;
};

/** Agrega por ata os saldos dos itens registrados por um campus. */
export function agruparSaldoPorAta(
  linhas: Array<Pick<AtaItemSaldoRow, 'ataKey' | 'quantidadeRegistrada' | 'saldoEmpenho' | 'valorSaldo' | 'valorUnitario'>>,
): Record<string, AtaSaldoResumo> {
  const mapa: Record<string, AtaSaldoResumo> = {};
  for (const linha of linhas) {
    if (!linha.ataKey || !(linha.quantidadeRegistrada && linha.quantidadeRegistrada > 0)) continue;
    const atual = mapa[linha.ataKey] ?? {
      itensRegistrados: 0,
      itensComSaldo: 0,
      valorSaldo: 0,
      valorEmpenhado: 0,
      temSaldoSincronizado: false,
    };
    atual.itensRegistrados += 1;
    if (linha.saldoEmpenho !== null) {
      atual.temSaldoSincronizado = true;
      if (linha.saldoEmpenho > 0) {
        atual.itensComSaldo += 1;
        atual.valorSaldo += linha.valorSaldo ?? 0;
      }
      const empenhado = valorEmpenhadoDe(linha);
      if (empenhado !== null) atual.valorEmpenhado += empenhado;
    }
    mapa[linha.ataKey] = atual;
  }
  return mapa;
}
