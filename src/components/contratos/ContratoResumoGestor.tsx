import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, ExternalLink, ShieldCheck, Users } from 'lucide-react';
import type { Empenho } from '@/types';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { MobileCardList, MobileDataCard } from '@/components/design-system/ResponsiveDataView';
import { cn, formatCurrency } from '@/lib/utils';
import { contractDaysRemaining, formatContractDate } from '@/utils/contractPresentation';
import { licitacoesPncpService } from '@/services/licitacoesPncp';
import type {
  ContratoApiFaturaRow,
  ContratoApiHistoricoRow,
  ContratoApiRecursoRow,
  ContratoApiRow,
} from '@/services/contratosApi';

export interface ContratoExecucaoRow {
  id: string;
  numero: string;
  valor: number;
  saldo: number;
  liquidado: number;
  pago?: number;
  fonte: string;
  tipo: string;
  local?: Empenho;
}

export interface ContratoExecucao {
  valorGlobal: number;
  empenhado: number;
  rows: ContratoExecucaoRow[];
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ANO_ATUAL = new Date().getFullYear();

const toNumber = (value: unknown) => {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = Number(String(value).trim().replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

const rawText = (raw: Record<string, unknown> | null | undefined, key: string) => {
  const value = String(raw?.[key] ?? '').trim();
  return value || null;
};

/** "** - FULANO DE TAL" → "Fulano De Tal" */
const nomePessoa = (value: string | null | undefined) => {
  const limpo = String(value ?? '').replace(/^[\s*-]+/, '').trim();
  if (!limpo) return null;
  return limpo
    .toLowerCase()
    .replace(/(^|\s)(\p{L})/gu, (_, espaco: string, letra: string) => espaco + letra.toUpperCase())
    .replace(/\s(Da|De|Do|Das|Dos|E)\s/g, (m) => m.toLowerCase());
};

const isFaturaPaga = (fatura: ContratoApiFaturaRow) => {
  const situacao = String(fatura.situacao ?? '').toLowerCase();
  return situacao === 'pago' || situacao === 'siafi apropriado';
};

const valorFatura = (fatura: ContratoApiFaturaRow) => toNumber(fatura.valor_liquido ?? fatura.valor_bruto);

/**
 * Meses a que a fatura se refere. O Comprasnet manda em raw_data.dados_referencia
 * (uma fatura pode cobrir mais de um mês); mes_referencia/ano_referencia costumam vir vazios.
 */
export const referenciasDaFatura = (fatura: ContratoApiFaturaRow) => {
  const dados = fatura.raw_data?.dados_referencia;
  if (Array.isArray(dados) && dados.length > 0) {
    return dados
      .map((ref) => {
        const r = (ref ?? {}) as Record<string, unknown>;
        return { ano: Number(r.anoref), mes: Number(r.mesref), valor: toNumber(r.valorref) };
      })
      .filter((ref) => ref.ano > 0 && ref.mes >= 1 && ref.mes <= 12);
  }
  const ano = Number(fatura.ano_referencia);
  const mes = Number(fatura.mes_referencia);
  return ano > 0 && mes >= 1 && mes <= 12 ? [{ ano, mes, valor: valorFatura(fatura) }] : [];
};

/** Dias desde o último passo registrado da fatura (ateste, protocolo ou emissão). */
export const diasParadaFatura = (fatura: ContratoApiFaturaRow) => {
  if (isFaturaPaga(fatura)) return null;
  const ref = fatura.data_ateste || fatura.data_protocolo || fatura.data_emissao;
  if (!ref) return null;
  const time = new Date(ref).getTime();
  if (Number.isNaN(time)) return null;
  return Math.max(0, Math.floor((Date.now() - time) / 86_400_000));
};

export const ordenarFaturasPendentesPrimeiro = (faturas: ContratoApiFaturaRow[]) =>
  [...faturas].sort((a, b) => {
    const pa = isFaturaPaga(a) ? 1 : 0;
    const pb = isFaturaPaga(b) ? 1 : 0;
    if (pa !== pb) return pa - pb;
    const da = new Date(a.data_emissao ?? 0).getTime();
    const db = new Date(b.data_emissao ?? 0).getTime();
    return pa === 0 ? da - db : db - da;
  });

export const somarExecucao = (rows: ContratoExecucaoRow[]) => {
  const pago = rows.reduce((sum, row) => sum + (row.pago ?? 0), 0);
  const aPagar = rows.reduce((sum, row) => sum + Math.max(0, row.liquidado - (row.pago ?? 0)), 0);
  const saldo = rows.reduce((sum, row) => sum + row.saldo, 0);
  const valor = rows.reduce((sum, row) => sum + row.valor, 0);
  return { pago, aPagar, saldo, valor };
};

/* ------------------------------------------------------------------ */
/* Execução (Resumo)                                                   */
/* ------------------------------------------------------------------ */

export function ContratoExecucaoResumo({
  execution,
  faturasPendentes,
  onVerFaturas,
}: {
  execution: ContratoExecucao;
  faturasPendentes: number;
  onVerFaturas: () => void;
}) {
  const { pago, aPagar, saldo } = somarExecucao(execution.rows);
  const total = pago + aPagar + saldo;
  const segmentos = [
    { key: 'pago', label: 'Pago', valor: pago, cor: 'bg-status-success' },
    { key: 'apagar', label: 'Liquidado a pagar', valor: aPagar, cor: 'bg-status-warning' },
    { key: 'saldo', label: 'Saldo a liquidar', valor: saldo, cor: 'bg-action-primary/60' },
  ];

  return (
    <section aria-label="Execução no campus" className="rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-bold text-foreground">Execução no campus</p>
        <p className="text-xs text-muted-foreground">
          <span className="whitespace-nowrap">Valor global <span className="font-data font-semibold text-foreground">{formatCurrency(execution.valorGlobal)}</span></span>
          {' · '}
          <span className="whitespace-nowrap">Empenhado <span className="font-data font-semibold text-foreground">{formatCurrency(execution.empenhado)}</span></span>
        </p>
      </div>

      {total > 0 ? (
        <div
          className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={segmentos.map((s) => `${s.label} ${formatCurrency(s.valor)}`).join(', ')}
        >
          {segmentos.map((s) =>
            s.valor > 0 ? <div key={s.key} className={s.cor} style={{ width: `${(s.valor / total) * 100}%` }} /> : null,
          )}
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Nenhum empenho vinculado ao campus.</p>
      )}

      <dl className="mt-3 grid gap-1.5 sm:grid-cols-3 sm:gap-2">
        {segmentos.map((s) => (
          <div key={s.key} className="flex min-w-0 items-center justify-between gap-2 sm:block">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn('h-2 w-2 shrink-0 rounded-full', s.cor)} aria-hidden="true" />
              <span>{s.label}</span>
            </dt>
            <dd className="whitespace-nowrap font-data text-sm font-semibold text-foreground sm:mt-0.5">{formatCurrency(s.valor)}</dd>
          </div>
        ))}
      </dl>

      {faturasPendentes > 0 ? (
        <button
          type="button"
          onClick={onVerFaturas}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-status-warning/40 bg-status-warning/10 px-2.5 py-1 text-xs font-semibold text-status-warning hover:bg-status-warning/20"
        >
          {faturasPendentes} {faturasPendentes === 1 ? 'fatura pendente' : 'faturas pendentes'}
          <span aria-hidden="true">›</span>
        </button>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Alertas (Fase 4)                                                    */
/* ------------------------------------------------------------------ */

type Alerta = { id: string; tom: 'perigo' | 'atencao'; texto: ReactNode };

const cronogramaPorMes = (recursos: ContratoApiRecursoRow[]) => {
  const map = new Map<string, number>();
  for (const r of recursos) {
    if (r.tipo_recurso !== 'cronograma') continue;
    const ano = Number(rawText(r.raw_data, 'anoref'));
    const mes = Number(rawText(r.raw_data, 'mesref'));
    if (!ano || !mes) continue;
    const key = `${ano}-${String(mes).padStart(2, '0')}`;
    map.set(key, (map.get(key) ?? 0) + toNumber(r.valor ?? r.raw_data?.valor));
  }
  return map;
};

/** Despesa mensal esperada: cronograma do ano; sem cronograma, média das faturas pagas nos últimos 6 meses. */
const despesaMensal = (recursos: ContratoApiRecursoRow[], faturas: ContratoApiFaturaRow[]) => {
  const cronograma = cronogramaPorMes(recursos);
  const doAno = Array.from(cronograma.entries()).filter(([key, v]) => key.startsWith(`${ANO_ATUAL}-`) && v > 0);
  if (doAno.length > 0) {
    return { valor: doAno.reduce((sum, [, v]) => sum + v, 0) / doAno.length, fonte: 'cronograma' as const };
  }
  const limite = Date.now() - 183 * 86_400_000;
  const pagas = faturas.filter((f) => isFaturaPaga(f) && f.data_pagamento && new Date(f.data_pagamento).getTime() >= limite);
  if (pagas.length === 0) return null;
  const meses = new Set(
    pagas.flatMap((f) => {
      const refs = referenciasDaFatura(f).map((ref) => `${ref.ano}-${ref.mes}`);
      return refs.length > 0 ? refs : [String(f.data_pagamento).slice(0, 7)];
    }),
  );
  return { valor: pagas.reduce((sum, f) => sum + valorFatura(f), 0) / Math.max(1, meses.size), fonte: 'faturas' as const };
};

export function ContratoAlertas({
  contrato,
  execution,
  recursos,
  faturas,
}: {
  contrato: ContratoApiRow | null;
  execution?: ContratoExecucao;
  recursos: ContratoApiRecursoRow[];
  faturas: ContratoApiFaturaRow[];
}) {
  const alertas: Alerta[] = [];
  const dias = contractDaysRemaining(contrato?.vigencia_fim);
  const vigente = dias !== null && dias >= 0 && contrato?.situacao_derivada !== false;
  if (!vigente) return null;

  // Prorrogação
  if (dias !== null && dias <= 120) {
    const prorrogavel = String(contrato?.prorrogavel ?? '').toLowerCase().startsWith('s');
    alertas.push({
      id: 'vigencia',
      tom: dias <= 60 ? 'perigo' : 'atencao',
      texto: (
        <>
          Vigência termina em <strong>{dias} dia(s)</strong> ({formatContractDate(contrato?.vigencia_fim)}).
          {prorrogavel ? ' O contrato é prorrogável: confira se a prorrogação já foi iniciada.' : ' Planeje a nova contratação.'}
        </>
      ),
    });
  }

  // Cobertura do saldo empenhado no ano
  if (execution) {
    const doAno = execution.rows.filter((row) => row.tipo !== 'RAP');
    const temEmpenhoNoAno = doAno.some((row) => row.numero.startsWith(String(ANO_ATUAL)));
    if (!temEmpenhoNoAno) {
      alertas.push({ id: 'sem-empenho', tom: 'perigo', texto: <>Contrato vigente <strong>sem empenho em {ANO_ATUAL}</strong>. Novas faturas ficam sem cobertura.</> });
    } else {
      const mensal = despesaMensal(recursos, faturas);
      const saldoAno = doAno.reduce((sum, row) => sum + row.saldo, 0);
      if (mensal && mensal.valor > 0) {
        const meses = Math.floor(saldoAno / mensal.valor);
        const hoje = new Date();
        const ultimoMesNecessario = Math.min(11, dias !== null ? new Date(Date.now() + dias * 86_400_000).getMonth() + (new Date(Date.now() + dias * 86_400_000).getFullYear() > ANO_ATUAL ? 12 : 0) : 11);
        const mesesNecessarios = Math.max(1, Math.min(11, ultimoMesNecessario) - hoje.getMonth() + 1);
        if (meses < mesesNecessarios) {
          const ate = meses > 0 ? MESES[(hoje.getMonth() + meses - 1) % 12] : null;
          alertas.push({
            id: 'cobertura',
            tom: meses === 0 ? 'perigo' : 'atencao',
            texto: (
              <>
                O saldo a liquidar de {ANO_ATUAL} ({formatCurrency(saldoAno)}) {ate ? <>cobre até <strong>{ate}</strong></> : <strong>não cobre um mês</strong>}
                {' '}de uma despesa de {formatCurrency(mensal.valor)}/mês{mensal.fonte === 'faturas' ? ' (média das faturas pagas)' : ''}. Avalie reforço de empenho.
              </>
            ),
          });
        }
      }
    }
  }

  // Garantia
  const garantias = recursos.filter((r) => r.tipo_recurso === 'garantias' && (r.vencimento || rawText(r.raw_data, 'vencimento')));
  if (garantias.length > 0) {
    const ultima = garantias
      .map((g) => g.vencimento || rawText(g.raw_data, 'vencimento'))
      .sort()
      .at(-1);
    const diasGarantia = contractDaysRemaining(ultima);
    if (diasGarantia !== null && diasGarantia < 0) {
      alertas.push({ id: 'garantia', tom: 'perigo', texto: <>Garantia <strong>vencida</strong> em {formatContractDate(ultima)}.</> });
    } else if (diasGarantia !== null && (diasGarantia <= 60 || (dias !== null && diasGarantia < dias))) {
      alertas.push({
        id: 'garantia',
        tom: 'atencao',
        texto: <>Garantia vence em {formatContractDate(ultima)}{dias !== null && diasGarantia < dias ? ', antes do fim do contrato' : ''}.</>,
      });
    }
  }

  if (alertas.length === 0) return null;
  return (
    <ul aria-label="Pontos de atenção" className="space-y-2">
      {alertas.map((a) => (
        <li
          key={a.id}
          className={cn(
            'flex gap-2 rounded-lg border px-3 py-2 text-sm',
            a.tom === 'perigo'
              ? 'border-status-error/30 bg-status-error/5 text-foreground'
              : 'border-status-warning/40 bg-status-warning/10 text-foreground',
          )}
        >
          <AlertTriangle className={cn('mt-0.5 h-4 w-4 shrink-0', a.tom === 'perigo' ? 'text-status-error' : 'text-status-warning')} aria-hidden="true" />
          <span>{a.texto}</span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Origem, gestão e garantia (Fase 3)                                  */
/* ------------------------------------------------------------------ */

function useLicitacaoDeOrigem(contrato: ContratoApiRow | null) {
  const [origem, setOrigem] = useState<{ numeroControlePncp: string; srp: boolean } | null>(null);
  const uasg = contrato?.unidade_compra;
  // Só pregões têm tela própria; dispensa e inexigibilidade podem repetir o número de um pregão.
  const numero = /preg/i.test(contrato?.modalidade ?? '') ? contrato?.licitacao_numero : null;
  useEffect(() => {
    let cancelado = false;
    setOrigem(null);
    if (!uasg || !numero) return;
    licitacoesPncpService
      .findLicitacaoDeOrigem(uasg, numero)
      .then((row) => {
        if (!cancelado) setOrigem(row);
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [uasg, numero]);
  return origem;
}

function Linha({ icon, rotulo, children }: { icon: ReactNode; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 shrink-0 text-action-primary">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase text-muted-foreground">{rotulo}</p>
        <div className="mt-0.5 text-sm text-foreground">{children}</div>
      </div>
    </div>
  );
}

export function ContratoGestaoResumo({ contrato, recursos }: { contrato: ContratoApiRow | null; recursos: ContratoApiRecursoRow[] }) {
  const origem = useLicitacaoDeOrigem(contrato);

  const responsaveis = recursos
    .filter((r) => r.tipo_recurso === 'responsaveis' && String(r.situacao ?? rawText(r.raw_data, 'situacao') ?? '').toLowerCase() === 'ativo')
    .map((r) => ({ funcao: rawText(r.raw_data, 'funcao_id') ?? 'Responsável', nome: nomePessoa(rawText(r.raw_data, 'usuario') ?? r.titulo) }))
    .filter((r): r is { funcao: string; nome: string } => Boolean(r.nome));
  const porFuncao = new Map<string, string[]>();
  for (const r of responsaveis) porFuncao.set(r.funcao, [...(porFuncao.get(r.funcao) ?? []), r.nome]);
  const funcoes = Array.from(porFuncao.entries()).sort(([a], [b]) => {
    const peso = (f: string) => (/substitut/i.test(f) ? 2 : /gestor/i.test(f) ? 0 : 1);
    return peso(a) - peso(b) || a.localeCompare(b);
  });

  const garantias = recursos
    .filter((r) => r.tipo_recurso === 'garantias')
    .map((r) => ({
      id: r.id,
      tipo: rawText(r.raw_data, 'tipo') ?? r.titulo ?? 'Garantia',
      valor: toNumber(r.valor ?? r.raw_data?.valor),
      vencimento: r.vencimento || rawText(r.raw_data, 'vencimento'),
    }));

  const licitacao = contrato?.licitacao_numero?.trim();
  const modalidade = contrato?.modalidade?.trim() || 'Licitação';

  return (
    <section aria-label="Gestão do contrato" className="grid gap-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:grid-cols-2">
      <Linha icon={<ExternalLink className="h-4 w-4" />} rotulo="Origem">
        {licitacao ? (
          origem ? (
            <Link to={`/licitacoes-pregoes?pncp=${encodeURIComponent(origem.numeroControlePncp)}`} className="font-medium text-action-primary hover:underline">
              {modalidade} {licitacao}
              {origem.srp ? ' (registro de preços)' : ''}
            </Link>
          ) : (
            <span>
              {modalidade} {licitacao}
              {contrato?.unidade_compra ? <span className="text-muted-foreground"> · UASG {contrato.unidade_compra}</span> : null}
            </span>
          )
        ) : (
          <span className="text-muted-foreground">Não informada</span>
        )}
      </Linha>

      <Linha icon={<ShieldCheck className="h-4 w-4" />} rotulo="Garantia">
        {garantias.length > 0 ? (
          <ul className="space-y-0.5">
            {garantias.map((g) => (
              <li key={g.id}>
                {g.tipo} {g.valor > 0 ? <span className="font-data">{formatCurrency(g.valor)}</span> : null}
                {g.vencimento ? <span className="text-muted-foreground"> · até {formatContractDate(g.vencimento)}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground">Sem garantia registrada</span>
        )}
      </Linha>

      <div className="sm:col-span-2">
        <Linha icon={<Users className="h-4 w-4" />} rotulo="Gestão e fiscalização">
          {funcoes.length > 0 ? (
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {funcoes.map(([funcao, nomes]) => (
                <div key={funcao} className="min-w-0">
                  <dt className="inline text-muted-foreground">{funcao}: </dt>
                  <dd className="inline">{nomes.join(', ')}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <span className="text-muted-foreground">Sem gestor ou fiscal ativo registrado</span>
          )}
        </Linha>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Termos (Fase 3)                                                     */
/* ------------------------------------------------------------------ */

const isProrrogacaoDePrazo = (row: ContratoApiHistoricoRow) =>
  /aditivo/i.test(row.tipo ?? '') &&
  (row.qualificacao_termo ?? []).some((q) => Number(q.codigo) === 2 || /vig[eê]ncia/i.test(String(q.descricao ?? '')));

export function ContratoTermosResumo({ contrato, historico }: { contrato: ContratoApiRow | null; historico: ContratoApiHistoricoRow[] }) {
  const assinatura = historico
    .filter((row) => /contrato/i.test(row.tipo ?? '') || row.tipo == null)
    .map((row) => row.data_assinatura || row.vigencia_inicio)
    .filter(Boolean)
    .sort()[0] ?? contrato?.vigencia_inicio ?? null;
  const prorrogacoes = historico.filter(isProrrogacaoDePrazo).length;
  const aditivos = historico.filter((row) => /aditivo/i.test(row.tipo ?? '')).length;
  const apostilamentos = historico.filter((row) => /apostil/i.test(row.tipo ?? '')).length;
  const anos = assinatura ? (Date.now() - new Date(assinatura).getTime()) / (365.25 * 86_400_000) : null;
  const prorrogavel = contrato?.prorrogavel ? String(contrato.prorrogavel) : null;

  const itens = [
    { rotulo: 'Desde', valor: assinatura ? `${formatContractDate(assinatura)}${anos !== null && anos >= 1 ? ` (${Math.floor(anos)} ano${Math.floor(anos) > 1 ? 's' : ''})` : ''}` : '-' },
    { rotulo: 'Vigência atual até', valor: formatContractDate(contrato?.vigencia_fim) },
    { rotulo: 'Prorrogações de prazo', valor: String(prorrogacoes) },
    { rotulo: 'Aditivos / apostilamentos', valor: `${aditivos} / ${apostilamentos}` },
  ];
  if (prorrogavel) itens.push({ rotulo: 'Prorrogável', valor: prorrogavel });

  return (
    <section aria-label="Resumo dos termos" className="rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="flex items-center gap-2 text-sm font-bold text-foreground">
        <CalendarClock className="h-4 w-4 text-action-primary" aria-hidden="true" />
        Linha do tempo
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {itens.map((item) => (
          <div key={item.rotulo} className="min-w-0">
            <dt className="text-[11px] text-muted-foreground">{item.rotulo}</dt>
            <dd className="mt-0.5 text-sm font-semibold text-foreground">{item.valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Previsto x faturado (Fase 4)                                        */
/* ------------------------------------------------------------------ */

export function ContratoCronogramaAno({ recursos, faturas }: { recursos: ContratoApiRecursoRow[]; faturas: ContratoApiFaturaRow[] }) {
  const cronograma = cronogramaPorMes(recursos);
  const faturado = new Map<string, number>();
  for (const f of faturas) {
    for (const ref of referenciasDaFatura(f)) {
      if (ref.ano !== ANO_ATUAL) continue;
      const key = `${ref.ano}-${String(ref.mes).padStart(2, '0')}`;
      faturado.set(key, (faturado.get(key) ?? 0) + ref.valor);
    }
  }
  const meses = Array.from({ length: 12 }, (_, i) => `${ANO_ATUAL}-${String(i + 1).padStart(2, '0')}`)
    .map((key, i) => ({ key, mes: MESES[i], previsto: cronograma.get(key) ?? 0, faturado: faturado.get(key) ?? 0, passado: i < new Date().getMonth() }))
    .filter((m) => m.previsto > 0 || m.faturado > 0);
  if (!meses.some((m) => m.previsto > 0)) return null;

  const max = Math.max(...meses.map((m) => Math.max(m.previsto, m.faturado)), 1);
  return (
    <section aria-label={`Previsto x faturado em ${ANO_ATUAL}`} className="rounded-xl border border-border bg-card p-4 shadow-xs">
      <p className="text-sm font-bold text-foreground">Previsto x faturado em {ANO_ATUAL}</p>
      <ul className="mt-3 space-y-1.5">
        {meses.map((m) => {
          const semFatura = m.passado && m.previsto > 0 && m.faturado === 0;
          return (
            <li key={m.key} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-2 text-xs">
              <span className="font-semibold uppercase text-muted-foreground">{m.mes}</span>
              <div className="relative h-2 rounded-full bg-muted" aria-hidden="true">
                <div className="absolute inset-y-0 left-0 rounded-full bg-muted-foreground/25" style={{ width: `${(m.previsto / max) * 100}%` }} />
                <div className="absolute inset-y-0 left-0 rounded-full bg-action-primary" style={{ width: `${(m.faturado / max) * 100}%` }} />
              </div>
              <span className={cn('whitespace-nowrap text-right font-data', semFatura ? 'text-status-warning' : 'text-foreground')}>
                {semFatura ? 'sem fatura' : formatCurrency(m.faturado)}
                <span className="text-muted-foreground"> / {formatCurrency(m.previsto)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-action-primary" />Faturado</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-muted-foreground/25" />Previsto no cronograma</span>
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Empenhos (Fase 3)                                                   */
/* ------------------------------------------------------------------ */

export function ContratoEmpenhosLista({
  execution,
  onOpenEmpenho,
}: {
  execution: ContratoExecucao;
  onOpenEmpenho?: (empenho: Empenho) => void;
}) {
  const [mostrarZerados, setMostrarZerados] = useState(false);
  // RAP sem inscrição, pagamento nem saldo só ocupa espaço: fica escondido atrás de um botão.
  const zerado = (row: ContratoExecucaoRow) => row.tipo === 'RAP' && row.valor === 0 && row.saldo === 0 && (row.pago ?? 0) === 0 && row.liquidado === 0;
  const zerados = execution.rows.filter(zerado);
  const visiveis = mostrarZerados ? execution.rows : execution.rows.filter((row) => !zerado(row));
  const grupos = [
    { titulo: `Exercício`, rows: visiveis.filter((row) => row.tipo !== 'RAP') },
    { titulo: 'Restos a pagar', rows: visiveis.filter((row) => row.tipo === 'RAP') },
  ].filter((g) => g.rows.length > 0);
  const botaoZerados = zerados.length > 0 ? (
    <button type="button" className="text-xs font-medium text-action-primary hover:underline" onClick={() => setMostrarZerados((v) => !v)}>
      {mostrarZerados ? 'Esconder' : 'Mostrar'} {zerados.length} {zerados.length === 1 ? 'empenho de RAP zerado' : 'empenhos de RAP zerados'}
    </button>
  ) : null;
  const totais = somarExecucao(execution.rows);

  const numeroEmpenho = (row: ContratoExecucaoRow) =>
    row.local && onOpenEmpenho ? (
      <button
        type="button"
        className="font-data text-primary hover:underline"
        onClick={(event) => {
          event.stopPropagation();
          onOpenEmpenho(row.local!);
        }}
      >
        {row.numero}
      </button>
    ) : (
      <span className="font-data">{row.numero}</span>
    );

  if (execution.rows.length === 0) {
    return (
      <DataTablePanel title="Empenhos do campus">
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhum empenho vinculado ao campus.</p>
      </DataTablePanel>
    );
  }

  return (
    <DataTablePanel
      title="Empenhos do campus"
      mobile={
        <div className="space-y-4">
          {grupos.map((g) => (
            <div key={g.titulo} className="space-y-2">
              <p className="text-[11px] font-bold uppercase text-muted-foreground">{g.titulo}</p>
              <MobileCardList>
                {g.rows.map((row) => (
                  <MobileDataCard
                    key={row.id}
                    title={numeroEmpenho(row)}
                    valueLabel="Saldo a liquidar"
                    value={formatCurrency(row.saldo)}
                    valueClassName={row.saldo > 0 ? 'text-status-warning' : 'text-muted-foreground'}
                    fields={[
                      { label: row.tipo === 'RAP' ? 'Inscrito' : 'Empenhado', value: formatCurrency(row.valor) },
                      { label: 'Pago', value: formatCurrency(row.pago ?? 0) },
                    ]}
                  />
                ))}
              </MobileCardList>
            </div>
          ))}
          {botaoZerados}
          <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-xs">
            <span className="font-semibold">Total</span>
            <span className="font-data">
              Pago {formatCurrency(totais.pago)} · Saldo <strong>{formatCurrency(totais.saldo)}</strong>
            </span>
          </div>
        </div>
      }
    >
      <Table aria-label="Empenhos do campus">
        <TableHeader>
          <TableRow>
            <TableHead>Empenho</TableHead>
            <TableHead className="text-right">Empenhado</TableHead>
            <TableHead className="text-right">Liquidado</TableHead>
            <TableHead className="text-right">Pago</TableHead>
            <TableHead className="text-right">Saldo a liquidar</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {grupos.map((g) => (
            <Fragment key={g.titulo}>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableCell colSpan={5} className="py-1.5 text-[11px] font-bold uppercase text-muted-foreground">{g.titulo}</TableCell>
              </TableRow>
              {g.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{numeroEmpenho(row)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-data">{formatCurrency(row.valor)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-data">{formatCurrency(row.liquidado)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-data">{formatCurrency(row.pago ?? 0)}</TableCell>
                  <TableCell className={cn('whitespace-nowrap text-right font-data font-semibold', row.saldo > 0 ? 'text-status-warning' : 'text-muted-foreground')}>
                    {formatCurrency(row.saldo)}
                  </TableCell>
                </TableRow>
              ))}
            </Fragment>
          ))}
          <TableRow className="border-t-2 font-semibold hover:bg-transparent">
            <TableCell>Total</TableCell>
            <TableCell className="whitespace-nowrap text-right font-data">{formatCurrency(totais.valor)}</TableCell>
            <TableCell className="whitespace-nowrap text-right font-data">{formatCurrency(execution.rows.reduce((s, r) => s + r.liquidado, 0))}</TableCell>
            <TableCell className="whitespace-nowrap text-right font-data">{formatCurrency(totais.pago)}</TableCell>
            <TableCell className="whitespace-nowrap text-right font-data">{formatCurrency(totais.saldo)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      {botaoZerados ? <div className="px-4 py-2">{botaoZerados}</div> : null}
    </DataTablePanel>
  );
}

export function SeloDiasParada({ fatura }: { fatura: ContratoApiFaturaRow }) {
  const dias = diasParadaFatura(fatura);
  if (dias === null) return null;
  return (
    <Badge variant="outline" className={cn('h-5 rounded-full text-[10px] font-bold', dias > 30 ? 'border-status-error/30 bg-status-error/10 text-status-error' : 'border-border text-muted-foreground')}>
      parada há {dias} dia(s)
    </Badge>
  );
}
