import { RecordDetailsPage } from '@/components/records/RecordDetailsPage';
import { validarChaveNfe } from '@/utils/nfeChave';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { contractDaysRemaining, contractDeadlineLabel, formatContractDate } from '@/utils/contractPresentation';
import type { Empenho } from '@/types';
import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarClock,
  ChevronDown,
  CircleDollarSign,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  History,
  Loader2,
  Package,
  Receipt,
  ReceiptText,
  RefreshCw,
} from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { cn, formatCurrency } from '@/lib/utils';
import { DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';
import { getValorTotalFromHistorico } from '@/utils/contratosApiHistorico';
import type {
  ContratoApiDetails,
  ContratoApiComprasDocumentoRow,
  ContratoApiFaturaEmpenhoRow,
  ContratoApiFaturaItemRow,
  ContratoApiFaturaRow,
  ContratoApiHistoricoRow,
  ContratoApiItemRow,
  ContratoApiRecursoRow,
  ContratoApiRow,
  ContratoApiSyncRun,
} from '@/services/contratosApi';
import {
  formatPncpSyncError,
  sincronizarContratoPncp,
  buildPncpContratoWebUrl,
  type PncpDocumentoContrato,
  type PncpContratoRef,
  type PncpSyncResult,
} from '@/services/pncpContratos';
import {
  type PncpInstrumentoCobranca,
} from '@/services/pncpInstrumentosCobranca';
import { ContratoNfeRastreabilidade } from '@/components/contratos/ContratoNfeRastreabilidade';
import {
  ContratoAlertas,
  ContratoCronogramaAno,
  ContratoEmpenhosLista,
  ContratoExecucaoResumo,
  ContratoGestaoResumo,
  ContratoTermosResumo,
  SeloDiasParada,
  ordenarFaturasPendentesPrimeiro,
  type ContratoExecucao,
} from '@/components/contratos/ContratoResumoGestor';

interface ContratoApiDetailsSheetProps {
  presentation?: 'dialog' | 'page';
  error?: string | null;
  onRetry?: () => void;
  execution?: ContratoExecucao;
  onOpenEmpenho?: (empenho: Empenho) => void;
  onPncpSynced?: (contratoApiId: string, patch: Partial<ContratoApiRow>) => void;
  campusUasg?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contrato: ContratoApiRow | null;
  details: ContratoApiDetails | null;
  lastSyncRun: ContratoApiSyncRun | null;
  loading?: boolean;
}

function buildPncpSyncPatch(result: PncpSyncResult): Partial<ContratoApiRow> {
  const now = new Date().toISOString();
  const patch: Partial<ContratoApiRow> = {
    pncp_sync_error: result.errors.length ? result.errors.join('; ') : null,
  };
  if (result.ref) {
    patch.pncp_control_number = result.ref.numeroControlePNCP ?? null;
    patch.pncp_ano = result.ref.ano;
    patch.pncp_sequencial = Number(result.ref.sequencial) || null;
    patch.pncp_has_record = true;
  } else if (result.ref === null && result.errors.length === 0) {
    patch.pncp_has_record = false;
    patch.pncp_documentos_checked_at = now;
    patch.pncp_instrumentos_checked_at = now;
  }
  if (result.documentos !== undefined) {
    patch.pncp_documentos_checked_at = now;
    patch.pncp_documentos_count = result.documentos.length;
  }
  if (result.instrumentos !== undefined) {
    patch.pncp_instrumentos_checked_at = now;
    patch.pncp_instrumentos_count = result.instrumentos.length;
  }
  return patch;
}

const normalizeStatus = (value: string | null | undefined) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const EXECUTED_ITEM_STATUSES = new Set(['pago', 'siafi apropriado']);
const REITORIA_UG = '158155';
const DISPLAY_UNIDADE_CODIGO = DEFAULT_IFRN_CAMPUS_UASG;

const isFaturaExecutada = (fatura?: ContratoApiFaturaRow) =>
  EXECUTED_ITEM_STATUSES.has(normalizeStatus(fatura?.situacao));

const getFaturaContratanteCodigo = (fatura: ContratoApiFaturaRow) => {
  const rawData = (fatura.raw_data && typeof fatura.raw_data === 'object' ? fatura.raw_data : {}) as Record<string, unknown>;
  const value = rawData.contratante ?? rawData.contratante_codigo ?? rawData.unidade_contrato;
  const match = String(value ?? '').match(/\b\d{6}\b/);
  return match?.[0] ?? null;
};

const isFaturaVisibleForDisplayUnidade = (fatura: ContratoApiFaturaRow, campusUasg = DISPLAY_UNIDADE_CODIGO) => {
  const codigoContratante = getFaturaContratanteCodigo(fatura);
  return !codigoContratante || codigoContratante === campusUasg;
};

const formatDate = (value: string | null | undefined) => {
  if (!value) return '-';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('pt-BR').format(date);
};

function DocumentosComprasTable({ documentos }: { documentos: ContratoApiComprasDocumentoRow[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border/70">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Documento</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Origem</TableHead>
            <TableHead className="text-right">Ação</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {documentos.map((doc) => (
            <TableRow key={doc.id}>
              <TableCell>
                <div className="font-medium text-foreground max-w-md truncate" title={doc.descricao ?? undefined}>
                  {doc.descricao || `Arquivo ${doc.api_arquivo_id}`}
                </div>
                {doc.processo ? <div className="text-xs text-muted-foreground">Processo {doc.processo}</div> : null}
              </TableCell>
              <TableCell><Badge variant="secondary" className="text-[10px] font-normal">{doc.tipo || 'Documento'}</Badge></TableCell>
              <TableCell className="text-xs text-muted-foreground">{doc.origem || 'Compras.gov.br'}</TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs text-action-primary border-action-primary/30 hover:bg-action-primary/10" onClick={() => window.open(doc.url, '_blank', 'noopener,noreferrer')} title="Abrir arquivo oficial">
                  <Download className="h-3.5 w-3.5" /><span>Abrir arquivo</span>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const normalizeDateValue = (value: unknown) => {
  if (!value) return null;
  const normalized = String(value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : null;
};

const parseApiCurrency = (value: unknown) => {
  if (typeof value === 'number') return value;
  if (value == null) return 0;
  const cleaned = String(value)
    .trim()
    .replace(/[^\d,.-]/g, '');
  if (!cleaned) return 0;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.')) || 0;
  }
  return Number(cleaned) || 0;
};

const toCents = (value: number) => Math.round(value * 100);

interface ContratoApiItemHistoricoEntry {
  tipo: string;
  dataTermo: string | null;
  quantidade: number | null;
  valorUnitario: number | null;
  valorTotal: number | null;
}

const getItemContratadoTotal = (item: ContratoApiItemRow) => {
  const historico = item.historico_item ?? [];
  const historicoTotalCents = historico.reduce(
    (sum, row) => sum + toCents(parseApiCurrency(row?.valor_total)),
    0,
  );

  if (historicoTotalCents > 0) return historicoTotalCents / 100;
  return Number(item.valor_total) || 0;
};

const getItemContratadoQuantidade = (item: ContratoApiItemRow) => {
  const historico = item.historico_item ?? [];
  const quantidadeHistorico = historico.reduce(
    (sum, row) => sum + parseApiCurrency(row?.quantidade),
    0,
  );

  if (quantidadeHistorico > 0) return quantidadeHistorico;
  return Number(item.quantidade) || 0;
};

const getItemDescription = (item: ContratoApiItemRow) =>
  [item.catmatseritem_id, item.descricao_complementar].filter(Boolean).join(' - ') || `Item ${item.api_item_id}`;

const formatNumber = (value: number | null | undefined) => {
  if (value == null) return '-';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 5,
  }).format(value);
};

const getItemHistoricoEntries = (item: ContratoApiItemRow): ContratoApiItemHistoricoEntry[] =>
  (item.historico_item ?? []).map((row) => ({
    tipo: String(row?.tipo_historico ?? row?.tipo ?? '').trim() || 'Histórico',
    dataTermo: normalizeDateValue(row?.data_termo),
    quantidade: row?.quantidade == null ? null : parseApiCurrency(row.quantidade),
    valorUnitario: row?.valor_unitario == null ? null : parseApiCurrency(row.valor_unitario),
    valorTotal: row?.valor_total == null ? null : parseApiCurrency(row.valor_total),
  }));

const getHistoricoTipoLabel = (historico: ContratoApiHistoricoRow) =>
  normalizeStatus(historico.tipo) === 'contrato' ? 'Assinatura' : historico.tipo || 'Histórico';

const getQualificacaoLabel = (historico: ContratoApiHistoricoRow) => {
  const qualificacoes = historico.qualificacao_termo ?? [];
  const labels = qualificacoes
    .map((item) => item?.descricao)
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  return labels.join(', ');
};

function buildFaturaEmpenhosMap(faturaEmpenhos: ContratoApiFaturaEmpenhoRow[]) {
  return faturaEmpenhos.reduce((map, row) => {
    const current = map.get(row.contrato_api_fatura_id) ?? [];
    current.push(row);
    map.set(row.contrato_api_fatura_id, current);
    return map;
  }, new Map<string, ContratoApiFaturaEmpenhoRow[]>());
}

function buildFaturaItensMap(faturaItens: ContratoApiFaturaItemRow[]) {
  return faturaItens.reduce((map, row) => {
    const current = map.get(row.contrato_api_fatura_id) ?? [];
    current.push(row);
    map.set(row.contrato_api_fatura_id, current);
    return map;
  }, new Map<string, ContratoApiFaturaItemRow[]>());
}

function SummaryMetric({
  icon,
  label,
  value,
  helper,
  fullValue = false,
}: {
  icon: JSX.Element;
  label: string;
  value: string | number;
  helper?: string;
  fullValue?: boolean;
}) {
  return (
    <div className="rounded-md border border-border/70 bg-card p-3 shadow-sm">
      <div className={fullValue ? "space-y-2" : "flex items-start gap-3"}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-action-primary/10 text-action-primary">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
          <p className={fullValue ? "mt-1 font-data text-lg font-semibold text-foreground" : "mt-1 truncate text-sm font-bold text-foreground"}>{value}</p>
          {helper ? <p className="mt-1 text-xs text-muted-foreground">{helper}</p> : null}
        </div>
      </div>
    </div>
  );
}

function TabCount({ value }: { value: number }) {
  return <span className="ml-1.5 rounded-full bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">{value}</span>;
}

function AccordionSectionTitle({
  icon,
  title,
  description,
  count,
}: {
  icon: JSX.Element;
  title: string;
  description: string;
  count: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 text-left">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-action-primary">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-foreground">{title}</span>
        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{description}</span>
      </span>
      <Badge variant="secondary" className="ml-auto mr-3 shrink-0 rounded-md">
        {count}
      </Badge>
    </div>
  );
}

function FaturaField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-xs font-medium text-foreground">{children}</dd>
    </div>
  );
}

const normalizarChave = (value: string | null | undefined) => String(value ?? '').replace(/\D/g, '');

const rawText = (raw: Record<string, unknown> | null | undefined, key: string) => {
  const value = String(raw?.[key] ?? '').trim();
  return value || null;
};

function FaturaLine({
  fatura,
  faturaItem,
  empenhos,
  children,
  nfe,
}: {
  fatura: ContratoApiFaturaRow;
  faturaItem?: ContratoApiFaturaItemRow;
  empenhos: ContratoApiFaturaEmpenhoRow[];
  children?: ReactNode;
  nfe?: PncpInstrumentoCobranca;
}) {
  const [expanded, setExpanded] = useState(false);
  const chaveValidacao = validarChaveNfe(fatura.chave_nfe, {
    fornecedorCnpj: rawText(fatura.raw_data, 'fornecedor_ic'),
    numeroDocumento: fatura.numero_instrumento_cobranca,
  });
  const executada = isFaturaExecutada(fatura);
  const docSiafi = rawText(fatura.raw_data, 'sfadrao_id');
  const dataLiquidacao = rawText(fatura.raw_data, 'data_liquidacao');
  const empenhoNumeros = Array.from(new Set(empenhos.map((item) => item.numero_empenho).filter(Boolean)));
  const referencia = fatura.mes_referencia && fatura.ano_referencia
    ? `${String(fatura.mes_referencia).padStart(2, '0')}/${fatura.ano_referencia}`
    : null;
  const chave = fatura.chave_nfe?.trim();
  const ajustes = [
    Number(fatura.glosa) > 0 ? `Glosa ${formatCurrency(Number(fatura.glosa))}` : '',
    Number(fatura.juros) > 0 ? `Juros ${formatCurrency(Number(fatura.juros))}` : '',
    Number(fatura.multa) > 0 ? `Multa ${formatCurrency(Number(fatura.multa))}` : '',
    fatura.repactuacao ? `Repactuação: ${fatura.repactuacao}` : '',
  ].filter(Boolean);

  return (
    <div className="rounded-lg border border-border/70 bg-card px-4 py-3">
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={`${expanded ? 'Recolher' : 'Expandir'} fatura ${fatura.numero_instrumento_cobranca || fatura.api_fatura_id}`}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full flex-wrap items-start justify-between gap-3 text-left"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')} />
            <span className="text-sm font-bold text-foreground">Fatura <span className="font-mono">{fatura.numero_instrumento_cobranca || '-'}</span></span>
            <Badge variant="outline" className={cn('h-5 rounded-full text-[10px] font-bold', executada ? 'border-status-success/30 bg-status-success/10 text-status-success' : 'border-status-warning/40 bg-status-warning/10 text-status-warning')}>
              {fatura.situacao || 'Sem situação'}
            </Badge>
            <SeloDiasParada fatura={fatura} />
            {chaveValidacao && chaveValidacao.estado !== 'nao-nfe' ? (
              <Badge variant="outline" className={cn('h-5 rounded-full text-[10px] font-bold', chaveValidacao.estado === 'valida' ? 'border-status-success/30 bg-status-success/10 text-status-success' : 'border-status-warning/40 bg-status-warning/10 text-status-warning')}>
                {chaveValidacao.estado === 'valida' ? 'NF-e válida' : 'NF-e com pendência'}
              </Badge>
            ) : null}
          </div>
          {referencia ? <p className="mt-0.5 text-xs text-muted-foreground">Referência {referencia}</p> : null}
        </div>
        <div className="text-right">
          <p className="text-base font-extrabold text-foreground">
            {formatCurrency(faturaItem?.valor_total_faturado ?? fatura.valor_liquido ?? fatura.valor_bruto ?? 0)}
          </p>
          <p className="text-[11px] text-muted-foreground">{faturaItem ? 'Valor do item' : 'Valor líquido'}</p>
        </div>
      </button>

      {faturaItem ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {`Qtd. ${formatNumber(faturaItem.quantidade_faturado)} | Unitário ${formatCurrency(faturaItem.valor_unitario_faturado ?? 0)}`}
        </p>
      ) : null}

      {expanded ? (
      <>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border/60 pt-3 sm:grid-cols-3 lg:grid-cols-4">
        {!faturaItem && fatura.valor_bruto != null ? <FaturaField label="Valor bruto">{formatCurrency(Number(fatura.valor_bruto))}</FaturaField> : null}
        <FaturaField label="Emissão">{formatDate(fatura.data_emissao)}</FaturaField>
        {fatura.data_vencimento ? <FaturaField label="Vencimento">{formatDate(fatura.data_vencimento)}</FaturaField> : null}
        {fatura.data_ateste ? <FaturaField label="Ateste">{formatDate(fatura.data_ateste)}</FaturaField> : null}
        {dataLiquidacao ? <FaturaField label="Liquidação">{formatDate(dataLiquidacao)}</FaturaField> : null}
        {fatura.data_pagamento ? <FaturaField label="Pagamento">{formatDate(fatura.data_pagamento)}</FaturaField> : null}
        {empenhoNumeros.length > 0 ? <FaturaField label="Empenho"><span className="font-mono">{empenhoNumeros.join(', ')}</span></FaturaField> : null}
        {docSiafi ? <FaturaField label="Doc. SIAFI"><span className="font-mono">{docSiafi}</span></FaturaField> : null}
        {fatura.processo?.trim() ? <FaturaField label="Processo"><span className="font-mono">{fatura.processo.trim()}</span></FaturaField> : null}
      </dl>

      {ajustes.length > 0 ? <p className="mt-2 text-xs text-status-warning">{ajustes.join(' | ')}</p> : null}
      {chave ? (
        <div className="mt-3 rounded-md bg-muted/40 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">{chaveValidacao?.estado === 'nao-nfe' ? 'Código da nota' : 'Chave da NF-e'}</p>
            {chaveValidacao && chaveValidacao.estado !== 'nao-nfe' ? (
              <Badge variant="outline" className={cn('h-5 rounded-full text-[10px] font-bold', chaveValidacao.estado === 'valida' ? 'border-status-success/30 bg-status-success/10 text-status-success' : 'border-status-warning/40 bg-status-warning/10 text-status-warning')}>
                {chaveValidacao.estado === 'valida' ? 'Chave válida' : chaveValidacao.estado === 'incompleta' ? 'Incompleta' : 'Inconsistente'}
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 select-all break-all font-mono text-xs text-foreground">{chave}</p>
          {chaveValidacao?.motivo && chaveValidacao.estado !== 'nao-nfe' ? <p className="mt-1 text-[11px] text-status-warning">{chaveValidacao.motivo}</p> : null}
        </div>
      ) : null}
      {nfe?.notaFiscal ? (
        <div className="mt-3 rounded-md border border-border/60 px-3 py-2 text-xs">
          <p className="text-[11px] font-semibold uppercase text-muted-foreground">NF-e no PNCP</p>
          <p className="mt-0.5 text-foreground">
            {nfe.notaFiscal.valorNotaFiscal ? <span className="font-data">{formatCurrency(Number(nfe.notaFiscal.valorNotaFiscal))}</span> : null}
            {nfe.notaFiscal.tipoEventoMaisRecente ? <> · {nfe.notaFiscal.tipoEventoMaisRecente}</> : null}
            {nfe.notaFiscal.dataTipoEventoMaisRecente ? <> em {formatDate(nfe.notaFiscal.dataTipoEventoMaisRecente)}</> : null}
          </p>
        </div>
      ) : null}
      {children ? <div className="mt-3 border-t border-border/60 pt-3">{children}</div> : null}
      </>
      ) : null}
    </div>
  );
}

const RECURSO_LABELS: Partial<Record<ContratoApiRecursoRow['tipo_recurso'], string>> = {
  garantias: 'Garantias',
  responsaveis: 'Responsáveis',
  prepostos: 'Prepostos',
  ocorrencias: 'Ocorrências',
  despesas_acessorias: 'Despesas acessórias',
  terceirizados: 'Terceirizados',
};

function getRecursoDetails(recurso: ContratoApiRecursoRow) {
  const raw = recurso.raw_data ?? {};
  return [
    raw.email ? String(raw.email) : null,
    raw.celular ? String(raw.celular) : raw.telefonefixo ? String(raw.telefonefixo) : null,
    raw.recorrencia_id ? `Recorrência: ${String(raw.recorrencia_id)}` : null,
    raw.unidade ? `Unidade: ${String(raw.unidade)}` : null,
    raw.jornada ? `Jornada: ${String(raw.jornada)}h` : null,
    raw.notificapreposto ? `Notifica preposto: ${String(raw.notificapreposto)}` : null,
  ].filter(Boolean).join(' | ');
}

const RECURSOS_FISCALIZACAO: ContratoApiRecursoRow['tipo_recurso'][] = ['responsaveis', 'prepostos', 'garantias'];
const RECURSOS_COMPLEMENTARES: ContratoApiRecursoRow['tipo_recurso'][] = ['ocorrencias', 'despesas_acessorias', 'terceirizados'];

function ContratoGestaoRecursos({ recursos, tipos }: { recursos: ContratoApiRecursoRow[]; tipos: ContratoApiRecursoRow['tipo_recurso'][] }) {
  const grouped = Object.entries(RECURSO_LABELS).filter(([tipo]) => tipos.includes(tipo as ContratoApiRecursoRow['tipo_recurso'])).map(([tipo, label]) => ({
    tipo: tipo as ContratoApiRecursoRow['tipo_recurso'],
    label,
    rows: recursos.filter((row) => row.tipo_recurso === tipo),
  })).filter((group) => group.rows.length > 0);

  if (grouped.length === 0) {
    return <div className="rounded-md border border-dashed border-border/70 p-6 text-center text-sm text-muted-foreground">Nenhum registro sincronizado para este contrato.</div>;
  }

  return <div className="space-y-4">{grouped.map((group) => (
    <div key={group.tipo} className="space-y-2">
      <div className="flex items-center gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{group.label}</p>
        <Badge variant="secondary" className="text-[10px]">{group.rows.length}</Badge>
      </div>
      <div className="overflow-x-auto rounded-md border border-border/70">
        <Table>
          <TableHeader><TableRow><TableHead>Registro</TableHead><TableHead>Período</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
          <TableBody>{group.rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <p className="font-medium">{row.titulo || `${group.label} ${row.api_registro_id}`}</p>
                {row.descricao ? <p className="mt-1 max-w-xl text-xs text-muted-foreground">{row.descricao}</p> : null}
                {getRecursoDetails(row) ? <p className="mt-1 text-xs text-muted-foreground">{getRecursoDetails(row)}</p> : null}
              </TableCell>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                {row.vencimento ? `Vence ${formatDate(row.vencimento)}` : row.data_inicio || row.data_fim ? `${formatDate(row.data_inicio)} a ${formatDate(row.data_fim)}` : '-'}
              </TableCell>
              <TableCell>{row.situacao ? <Badge variant="outline" className="text-[10px]">{row.situacao}</Badge> : '-'}</TableCell>
              <TableCell className="whitespace-nowrap text-right">{row.valor == null ? '-' : formatCurrency(Number(row.valor))}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </div>
    </div>
  ))}</div>;
}

export function ContratoApiDetailsSheet({
  open,
  onOpenChange,
  contrato,
  details,
  lastSyncRun,
  loading = false,
  presentation = 'dialog',
  error, onRetry, execution, onOpenEmpenho, onPncpSynced, campusUasg = DISPLAY_UNIDADE_CODIGO,
}: ContratoApiDetailsSheetProps) {
  const [detailTab, setDetailTab] = useState('resumo');
  const pageMode = presentation === 'page';
  const tabbedMode = pageMode || Boolean(execution);
  const Header = pageMode ? 'div' : DialogHeader;
  const Title = pageMode ? 'h1' : DialogTitle;
  const Description = pageMode ? 'p' : DialogDescription;
  useEffect(() => { if (open) setDetailTab('resumo'); }, [open, contrato?.id]);
  const rawFaturas = details?.faturas ?? [];
  const empenhoLinkedFaturaIds = new Set(
    (details?.faturaEmpenhos ?? []).map((fe) => fe.contrato_api_fatura_id)
  );
  const faturas = rawFaturas.filter(
    (fatura) => isFaturaVisibleForDisplayUnidade(fatura, campusUasg) || empenhoLinkedFaturaIds.has(fatura.id)
  );
  const visibleFaturaIds = new Set(faturas.map((fatura) => fatura.id));
  const faturaItens = (details?.faturaItens ?? []).filter((item) => visibleFaturaIds.has(item.contrato_api_fatura_id));
  const faturaEmpenhos = (details?.faturaEmpenhos ?? []).filter((item) => visibleFaturaIds.has(item.contrato_api_fatura_id));
  const historico = details?.historico ?? [];
  const recursos = details?.recursos ?? [];
  const itemById = new Map((details?.itens ?? []).map((item) => [item.id, item]));
  const faturaById = new Map(faturas.map((fatura) => [fatura.id, fatura]));
  const empenhosByFatura = buildFaturaEmpenhosMap(faturaEmpenhos);
  const itensByFatura = buildFaturaItensMap(faturaItens);
  const itemLinkedFaturaIds = new Set(faturaItens.map((item) => item.contrato_api_fatura_id));
  const faturasSemItem = faturas.filter((fatura) => !itemLinkedFaturaIds.has(fatura.id));

  const itemSummaries = (details?.itens ?? []).map((item) => {
    const links = faturaItens.filter((link) => link.contrato_api_item_id === item.id);
    const valorExecutado = links.reduce((sum, link) => {
      const fatura = faturaById.get(link.contrato_api_fatura_id);
      return isFaturaExecutada(fatura) ? sum + (Number(link.valor_total_faturado) || 0) : sum;
    }, 0);
    const quantidadeExecutada = links.reduce((sum, link) => {
      const fatura = faturaById.get(link.contrato_api_fatura_id);
      return isFaturaExecutada(fatura) ? sum + (Number(link.quantidade_faturado) || 0) : sum;
    }, 0);
    return {
      item,
      links,
      valorContratado: getItemContratadoTotal(item),
      quantidadeContratada: getItemContratadoQuantidade(item),
      valorExecutado,
      quantidadeExecutada,
    };
  });

  const unknownItemLinks = faturaItens.filter((link) => !link.contrato_api_item_id || !itemById.has(link.contrato_api_item_id));
  const hasUnlinkedFaturas = faturasSemItem.length > 0 || unknownItemLinks.length > 0;
  const hasReitoriaOrigin =
    contrato?.unidade_origem_codigo === REITORIA_UG ||
    historico.some((row) => row.codigo_unidade_origem === REITORIA_UG);
  const valorHistorico = getValorTotalFromHistorico(historico);
  const valorAcumulado = Number(contrato?.valor_acumulado) || 0;
  const valorTotalApi = valorHistorico || valorAcumulado;
  const executionPercent = execution && execution.valorGlobal > 0
    ? Math.min(100, Math.max(0, Math.round((execution.empenhado / execution.valorGlobal) * 100)))
    : 0;
  const daysRemaining = contractDaysRemaining(contrato?.vigencia_fim);
  const vigenciaBadge = contrato?.situacao_derivada === false || (daysRemaining !== null && daysRemaining < 0)
    ? { label: 'Encerrado', className: 'border-border bg-muted text-muted-foreground' }
    : daysRemaining !== null && daysRemaining <= 90
      ? { label: 'A vencer', className: 'border-status-warning/40 bg-status-warning/10 text-status-warning' }
      : { label: 'Vigente', className: 'border-status-success/30 bg-status-success/10 text-status-success' };
  const valorTotalLabel = valorHistorico > 0 ? 'Valor total histórico' : 'Valor acumulado';
  const valorExecutadoItens = itemSummaries.reduce((sum, item) => sum + item.valorExecutado, 0);
  const faturasExecutadas = faturas.filter(isFaturaExecutada).length;
  const lastSyncLabel = lastSyncRun?.finished_at
    ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(lastSyncRun.finished_at))
    : '-';

  const [pncpDocs, setPncpDocs] = useState<PncpDocumentoContrato[]>([]);
  const [pncpRef, setPncpRef] = useState<PncpContratoRef | null>(null);
  const [pncpInstrumentos, setPncpInstrumentos] = useState<PncpInstrumentoCobranca[]>([]);
  const [isLoadingPncpDocs, setIsLoadingPncpDocs] = useState(false);
  const [isLoadingPncpInstrumentos, setIsLoadingPncpInstrumentos] = useState(false);
  const [pncpError, setPncpError] = useState<string | null>(null);

  const pncpRequest = useRef(0);
  const onPncpSyncedRef = useRef(onPncpSynced);
  onPncpSyncedRef.current = onPncpSynced;
  const contratoId = contrato?.id;
  const cachedDocuments = details?.documentos;
  const comprasDocuments = details?.documentosCompras ?? [];
  const cachedInstruments = details?.instrumentosCobranca;
  const detailsLoaded = Boolean(details);
  const fetchPncpDocs = useCallback(async (_forceLive = true) => {
    if (!contratoId) return;
    const request = ++pncpRequest.current;
    setIsLoadingPncpDocs(true);
    setIsLoadingPncpInstrumentos(true);
    setPncpError(null);
    try {
      const result = await sincronizarContratoPncp(contratoId);
      if (request !== pncpRequest.current) return;
      if (result.ref !== undefined) setPncpRef(result.ref);
      // Missing resource means failure: preserve the previous data on screen.
      if (result.documentos !== undefined) setPncpDocs(result.documentos);
      if (result.instrumentos !== undefined) setPncpInstrumentos(result.instrumentos);
      if (result.errors.length) setPncpError(result.errors.join('; '));
      onPncpSyncedRef.current?.(contratoId, buildPncpSyncPatch(result));
    } catch (error) {
      if (request === pncpRequest.current) {
        const message = error instanceof Error ? error.message : 'Não foi possível sincronizar com o PNCP.';
        setPncpError(message);
        onPncpSyncedRef.current?.(contratoId, { pncp_sync_error: message });
      }
    } finally {
      if (request === pncpRequest.current) {
        setIsLoadingPncpDocs(false);
        setIsLoadingPncpInstrumentos(false);
      }
    }
  }, [contratoId]);

  useEffect(() => {
    ++pncpRequest.current;
    setPncpDocs([]);
    setPncpInstrumentos([]);
    setPncpRef(null);
    setPncpError(null);
    setIsLoadingPncpDocs(false);
    setIsLoadingPncpInstrumentos(false);
    if (!open || !contrato || !detailsLoaded) return;
    const dbDocs = cachedDocuments || [];
    const dbInsts = cachedInstruments || [];
    setPncpDocs(
      dbDocs.map((d) => ({
        sequencialDocumento: d.sequencial_documento,
        titulo: d.titulo,
        tipoDocumentoId: d.tipo_documento_id,
        tipoDocumentoNome: d.tipo_documento_nome,
        url: d.url,
        uri: d.uri ?? undefined,
        dataPublicacaoPncp: d.data_publicacao_pncp,
        tamanho: d.tamanho,
      }))
    );
    setPncpInstrumentos(
      dbInsts.map((inst) => ({
        sequencialInstrumentoCobranca: inst.sequencial_instrumento_cobranca,
        tipoNome: inst.tipo_nome,
        tipoDescricao: inst.tipo_descricao,
        numeroInstrumentoCobranca: inst.numero_instrumento_cobranca,
        dataEmissaoDocumento: inst.data_emissao ?? '',
        chaveNFe: inst.chave_nfe,
        dataConsultaNFe: inst.data_consulta_nfe,
        statusResponseNFe: inst.status_response_nfe,
        notaFiscal: inst.chave_nfe
          ? {
              chaveNotaFiscal: inst.chave_nfe,
              valorNotaFiscal: inst.valor_nota_fiscal ?? 0,
              serie: inst.serie ?? undefined,
              tipoEventoMaisRecente: inst.tipo_evento_mais_recente ?? undefined,
              dataTipoEventoMaisRecente: inst.data_tipo_evento_mais_recente ?? undefined,
              nomeFornecedor: inst.nome_fornecedor ?? undefined,
              cnpjFornecedor: inst.cnpj_fornecedor ?? undefined,
              municipioFornecedor: inst.municipio_fornecedor ?? undefined,
            }
          : null,
        itens: (inst.itens as PncpInstrumentoCobranca['itens']) || [],
        eventos: (inst.eventos as PncpInstrumentoCobranca['eventos']) || [],
        raw: (inst.raw_data as Record<string, unknown>) || {},
      }))
    );
    if (contrato.pncp_control_number && contrato.pncp_sequencial && contrato.pncp_ano) {
      setPncpRef({
        cnpj: contrato.pncp_control_number.split('-')[0],
        ano: contrato.pncp_ano, sequencial: String(contrato.pncp_sequencial),
        numeroControlePNCP: contrato.pncp_control_number, hasPncpRecord: true,
      });
    }
    setPncpError(contrato.pncp_sync_error || null);
    const fresh = (date?: string | null) => Boolean(date && Date.now() - new Date(date).getTime() < 86400000);
    // Negative cache expires as well. An old false flag must not block new queries forever.
    if (!fresh(contrato.pncp_documentos_checked_at) || !fresh(contrato.pncp_instrumentos_checked_at)) {
      void fetchPncpDocs();
    }
    // This ref is a request generation counter, not a DOM ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { ++pncpRequest.current; };
  }, [open, contrato, cachedDocuments, cachedInstruments, detailsLoaded, fetchPncpDocs]);

  // NF-e do PNCP casadas com as faturas pela chave; as que sobram aparecem no bloco próprio.
  const nfeByChave = new Map<string, PncpInstrumentoCobranca>();
  for (const inst of pncpInstrumentos) {
    const chave = normalizarChave(inst.chaveNFe || inst.notaFiscal?.chaveNotaFiscal);
    if (chave) nfeByChave.set(chave, inst);
  }
  const chavesDasFaturas = new Set(faturas.map((f) => normalizarChave(f.chave_nfe)).filter(Boolean));
  const nfeSemFatura = tabbedMode
    ? pncpInstrumentos.filter((inst) => !chavesDasFaturas.has(normalizarChave(inst.chaveNFe || inst.notaFiscal?.chaveNotaFiscal)))
    : pncpInstrumentos;

  const content = (<>
        <Header className={cn('border-b border-border px-6 py-4 bg-card shrink-0', pageMode && 'flex flex-wrap items-center gap-x-3 gap-y-1')}>
          <Title className={pageMode ? 'contents' : 'flex flex-wrap items-center gap-2'}>
            {pageMode ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                autoFocus
                aria-label="Voltar aos contratos"
                title="Voltar aos contratos"
                onClick={() => onOpenChange(false)}
                className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 text-primary hover:bg-primary/20"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileText className="h-5 w-5" />
              </span>
            )}
            <span className="text-lg font-bold text-foreground">Contrato {contrato?.numero ?? '-'}</span>
            {tabbedMode ? (
              <Badge variant="outline" className={cn('rounded-full text-xs font-bold', vigenciaBadge.className)}>{vigenciaBadge.label}</Badge>
            ) : null}
            {hasReitoriaOrigin ? <Badge variant="secondary" className="rounded-md" title={`Contrato com origem na Reitoria. Valores globais podem representar o contrato central; as faturas mostradas são da UG ${campusUasg}.`}>Origem Reitoria</Badge> : null}
            {tabbedMode && hasUnlinkedFaturas ? <Badge variant="outline" className="rounded-md text-muted-foreground" title="Há faturas sem item vinculado na API. Elas não entram na execução por item.">Faturas sem item</Badge> : null}
            {pncpRef ? (
              <a
                href={buildPncpContratoWebUrl(pncpRef)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-action-primary bg-action-primary/10 hover:bg-action-primary/20 px-2.5 py-1 rounded-md transition-colors border border-action-primary/20 ml-auto order-2"
                title={`Abrir página do contrato ${pncpRef.numeroControlePNCP || ''} no Portal Nacional de Contratações Públicas (PNCP)`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Portal PNCP</span>
              </a>
            ) : null}
          </Title>
          <Description className={cn('text-xs text-muted-foreground', pageMode ? 'order-1 min-w-0 border-l border-border pl-3' : 'mt-1')}>
            {contrato?.fornecedor_nome || 'Fornecedor não informado'} | Vigência {(tabbedMode ? formatContractDate : formatDate)(contrato?.vigencia_inicio)} a {(tabbedMode ? formatContractDate : formatDate)(contrato?.vigencia_fim)}
          </Description>
        </Header>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5 scrollbar-thin">
          {loading ? (
            <div className="py-16 text-center text-sm font-medium text-muted-foreground flex flex-col items-center gap-2">
              <span className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              Carregando itens, faturas e histórico do contrato...
            </div>
          ) : tabbedMode && error ? (
            <div role="alert" className="rounded-lg border border-destructive/30 p-6 space-y-3"><p>{error}</p><Button variant="outline" onClick={onRetry}>Tentar novamente</Button></div>
          ) : !details ? (
            <div className="py-16 text-center text-sm font-medium text-muted-foreground">Nenhum detalhe da API carregado.</div>
          ) : (
            <>
              {pncpError ? (
                <div
                  role="alert"
                  className="flex flex-col gap-3 rounded-md border border-status-warning/40 bg-status-warning/10 p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" aria-hidden="true" />
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-foreground">
                        <strong>Consulta no PNCP (documentos e NF-e) incompleta.</strong>{' '}
                        {formatPncpSyncError(pncpError)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Os dados do Comprasnet e os arquivos já salvos foram preservados.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 shrink-0 self-start gap-1.5 bg-background text-xs sm:self-center"
                    onClick={() => void fetchPncpDocs(true)}
                    disabled={isLoadingPncpDocs || isLoadingPncpInstrumentos}
                  >
                    <RefreshCw
                      className={cn(
                        'h-3.5 w-3.5',
                        (isLoadingPncpDocs || isLoadingPncpInstrumentos) && 'animate-spin',
                      )}
                      aria-hidden="true"
                    />
                    <span>Tentar novamente no PNCP</span>
                  </Button>
                </div>
              ) : null}
              <Tabs value={detailTab} onValueChange={setDetailTab} className="space-y-5">
            {tabbedMode && <TabsList aria-label="Detalhes do contrato" className="h-auto w-full flex-wrap justify-start gap-1">
              <TabsTrigger value="resumo">Resumo</TabsTrigger>
              <TabsTrigger value="empenhos">Empenhos{execution ? <TabCount value={execution.rows.length} /> : null}</TabsTrigger>
              <TabsTrigger value="faturas">Faturas<TabCount value={faturas.length} /></TabsTrigger>
              <TabsTrigger value="termos">Termos<TabCount value={historico.length} /></TabsTrigger>
              <TabsTrigger value="documentos">Documentos</TabsTrigger>
            </TabsList>}
            {(!tabbedMode || detailTab === 'resumo') && <div className="space-y-5">
              <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
                <div className="flex flex-col gap-4">

                <div>
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">Objeto</p>
                  <p className="mt-1 text-sm font-medium leading-6 text-foreground">
                    {contrato?.objeto || 'Objeto não informado'}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 text-xs text-muted-foreground sm:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-action-primary" />
                    <span>{contrato?.unidade_nome || contrato?.unidade_codigo || 'Unidade não informada'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-action-primary" />
                    <span>Processo {contrato?.processo || '-'}</span>
                  </div>
                </div>
              </div>
            </div>

            {tabbedMode ? (
              <>
                <ContratoAlertas contrato={contrato} execution={execution} recursos={recursos} faturas={faturas} />
                {execution ? (
                  <ContratoExecucaoResumo
                    execution={execution}
                    faturasPendentes={faturas.length - faturasExecutadas}
                    onVerFaturas={() => setDetailTab('faturas')}
                  />
                ) : null}
                <ContratoGestaoResumo contrato={contrato} recursos={recursos} />
              </>
            ) : (
            <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryMetric fullValue={tabbedMode}
                icon={<CircleDollarSign className="h-4 w-4" />}
                label={tabbedMode ? 'Valor global do contrato' : valorTotalLabel}
                value={formatCurrency(tabbedMode && execution && execution.valorGlobal > 0 ? execution.valorGlobal : valorTotalApi)}
              />
              <SummaryMetric fullValue={tabbedMode}
                icon={<Package className="h-4 w-4" />}
                label={tabbedMode ? 'Empenhado campus' : 'Itens'}
                value={tabbedMode && execution ? formatCurrency(execution.empenhado) : details.itens.length}
                helper={tabbedMode ? 'Empenhos vinculados à unidade' : `${formatCurrency(valorExecutadoItens)} executado`}
              />
              <SummaryMetric fullValue={tabbedMode}
                icon={<ReceiptText className="h-4 w-4" />}
                label={tabbedMode ? 'A liquidar campus / saldo RAP' : 'Faturas'}
                value={tabbedMode && execution ? formatCurrency(execution.rows.reduce((sum, row) => sum + row.saldo, 0)) : faturas.length}
                helper={tabbedMode ? 'Saldos atuais dos empenhos vinculados' : `${faturasExecutadas} executadas`}
              />
              <SummaryMetric fullValue={tabbedMode}
                icon={<CalendarClock className="h-4 w-4" />}
                label={tabbedMode ? 'Faturas pendentes' : 'Sincronização Comprasnet'}
                value={tabbedMode ? faturas.length - faturasExecutadas : lastSyncLabel}
              />
            </div>

            {hasUnlinkedFaturas ? (
              <div className="flex gap-2 rounded-md border border-status-warning/40 bg-status-warning/10 p-3 text-sm text-status-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Há faturas sem vínculo de item na API. Elas aparecem separadas e não entram na execução oficial por item.</span>
              </div>
            ) : null}

            {hasReitoriaOrigin ? (
              <div className="flex gap-2 rounded-md border border-border/70 bg-muted/40 p-3 text-sm text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Contrato com origem na Reitoria. Valores globais do histórico podem representar o contrato central; a tela exibe somente faturas da UG {campusUasg} quando a API informa o contratante.</span>
              </div>
            ) : null}

            </>
            )}
            </div>}
            <TabsContent value={detailTab} forceMount className="space-y-4">
            {tabbedMode && detailTab === 'empenhos' && execution && <ContratoEmpenhosLista execution={execution} onOpenEmpenho={onOpenEmpenho} />}
            {tabbedMode && detailTab === 'termos' && <ContratoTermosResumo contrato={contrato} historico={historico} />}
            {tabbedMode && detailTab === 'faturas' && <ContratoCronogramaAno recursos={recursos} faturas={faturas} />}
            <Accordion defaultValue={tabbedMode ? ['historico', 'faturas', 'gestao-contratual', 'documentos'] : undefined} key={contrato?.id ?? 'sem-contrato'} type="multiple" className="space-y-3">
              <AccordionItem hidden={tabbedMode && detailTab !== 'termos'} value="historico" className="rounded-md border border-border/70 bg-card px-4 shadow-sm">
                <AccordionTrigger className="gap-3 py-4 hover:no-underline">
                  <AccordionSectionTitle
                    icon={<History className="h-4 w-4" />}
                    title="Histórico do contrato"
                    description="Assinatura, aditivos, apostilamentos e demais termos conforme a API."
                    count={`${historico.length} registros`}
                  />
                </AccordionTrigger>
                <AccordionContent className="pb-4 pt-0">
                  <div className="overflow-x-auto rounded-md border border-border/70">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Termo</TableHead>
                          <TableHead>UG</TableHead>
                          <TableHead className="text-right">Valor do termo</TableHead>
                          <TableHead className="text-right">Novo valor</TableHead>
                          <TableHead className="text-right">Retroativo</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {historico.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={5} className="h-20 text-center text-sm text-muted-foreground">
                              Nenhum histórico sincronizado.
                            </TableCell>
                          </TableRow>
                        ) : (
                          historico.map((row) => (
                            <TableRow key={row.id}>
                              <TableCell>
                                <div className="min-w-[13rem]">
                                  <p className="font-medium">{getHistoricoTipoLabel(row)} {row.numero ? `- ${row.numero}` : ''}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {formatDate(row.data_assinatura)}
                                    {getQualificacaoLabel(row) ? ` | ${getQualificacaoLabel(row)}` : ''}
                                  </p>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="text-xs">
                                  <p>{row.ug || '-'}</p>
                                  {row.codigo_unidade_origem ? (
                                    <p className="text-muted-foreground">Origem {row.codigo_unidade_origem}</p>
                                  ) : null}
                                </div>
                              </TableCell>
                              <TableCell className="text-right">{formatCurrency(row.valor_inicial ?? 0)}</TableCell>
                              <TableCell className="text-right">{formatCurrency(row.novo_valor_global ?? 0)}</TableCell>
                              <TableCell className="text-right">{formatCurrency(row.retroativo_valor ?? 0)}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem hidden={tabbedMode && detailTab !== 'documentos'} value="gestao-fiscalizacao" className="rounded-md border border-border/70 bg-card px-4 shadow-sm">
                <AccordionTrigger className="gap-3 py-4 hover:no-underline">
                  <AccordionSectionTitle
                    icon={<CalendarClock className="h-4 w-4" />}
                    title="Gestão e fiscalização"
                    description="Gestores, fiscais, prepostos e garantias do contrato."
                    count={`${recursos.filter((r) => RECURSOS_FISCALIZACAO.includes(r.tipo_recurso)).length} registros`}
                  />
                </AccordionTrigger>
                <AccordionContent className="pb-4 pt-0">
                  <ContratoGestaoRecursos recursos={recursos} tipos={RECURSOS_FISCALIZACAO} />
                </AccordionContent>
              </AccordionItem>

              <AccordionItem hidden={tabbedMode && detailTab !== 'resumo'} value="itens" className="rounded-md border border-border/70 bg-card px-4 shadow-sm">
                <AccordionTrigger className="gap-3 py-4 hover:no-underline">
                  <AccordionSectionTitle
                    icon={<Package className="h-4 w-4" />}
                    title="Itens"
                    description="Execução soma faturas Pago ou Siafi Apropriado com item vinculado."
                    count={`${itemSummaries.length} itens`}
                  />
                </AccordionTrigger>
                <AccordionContent className="pb-4 pt-0">
                  <div className="overflow-x-auto rounded-md border border-border/70">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Item</TableHead>
                          <TableHead className="text-right">Contratado</TableHead>
                          <TableHead className="text-right">Executado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {itemSummaries.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={3} className="h-20 text-center text-sm text-muted-foreground">
                              Nenhum item sincronizado.
                            </TableCell>
                          </TableRow>
                        ) : (
                          itemSummaries.map(({ item, valorContratado, quantidadeContratada, valorExecutado, quantidadeExecutada }) => {
                            const historicoItem = getItemHistoricoEntries(item);
                            return (
                              <TableRow key={item.id}>
                                <TableCell>
                                  <div className="max-w-[34rem]">
                                    <p className="font-medium">{getItemDescription(item)}</p>
                                    <p className="text-xs text-muted-foreground">
                                      Item {item.numero_item_compra || item.api_item_id} | Qtd. {item.quantidade ?? 0}
                                    </p>
                                    {historicoItem.length > 0 ? (
                                      <div className="mt-3 border-l-2 border-border/60 pl-3">
                                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                          Histórico do item
                                        </p>
                                        <div className="mt-2 space-y-2">
                                          {historicoItem.map((entry, index) => (
                                            <div key={`${item.id}-historico-${index}`} className="text-xs">
                                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                <span className="font-medium text-foreground">{entry.tipo}</span>
                                                <span className="text-muted-foreground">{formatDate(entry.dataTermo)}</span>
                                              </div>
                                              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                                                <span>Qtd. {formatNumber(entry.quantidade)}</span>
                                                <span>Unitário {formatCurrency(entry.valorUnitario ?? 0)}</span>
                                                <span>Total {formatCurrency(entry.valorTotal ?? 0)}</span>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    ) : null}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  <p className="font-medium">{formatCurrency(valorContratado)}</p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Qtd. contratada {formatNumber(quantidadeContratada)}
                                  </p>
                                </TableCell>
                                <TableCell className="text-right">
                                  <p className="font-semibold text-status-success">{formatCurrency(valorExecutado)}</p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Qtd. executada {formatNumber(quantidadeExecutada)}
                                  </p>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem hidden={tabbedMode && detailTab !== 'faturas'} value="faturas" className="rounded-md border border-border/70 bg-card px-4 shadow-sm">
                <AccordionTrigger className="gap-3 py-4 hover:no-underline">
                  <AccordionSectionTitle
                    icon={<ReceiptText className="h-4 w-4" />}
                    title="Faturas associadas"
                    description="Consulte as faturas organizadas por item ou por documento."
                    count={`${faturas.length} faturas`}
                  />
                </AccordionTrigger>
                <AccordionContent className="pb-4 pt-0">
                  <Tabs defaultValue="fatura">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs font-semibold text-muted-foreground">Agrupar faturas por</p>
                      <TabsList aria-label="Agrupar faturas por">
                        <TabsTrigger value="fatura">Fatura</TabsTrigger>
                        <TabsTrigger value="item">Item</TabsTrigger>
                      </TabsList>
                    </div>



                    <TabsContent value="item" className="space-y-4">
                      {itemSummaries
                        .filter(({ links }) => links.length > 0)
                        .map(({ item, links }) => (
                          <div key={item.id} className="space-y-2 rounded-md border border-border/70 bg-muted/20 p-3">
                            <p className="text-xs font-bold uppercase text-muted-foreground">{getItemDescription(item)}</p>
                            {links.map((link) => {
                              const fatura = faturaById.get(link.contrato_api_fatura_id);
                              if (!fatura) return null;
                              return (
                                <FaturaLine
                                  key={link.id}
                                  fatura={fatura}
                                  faturaItem={link}
                                  empenhos={empenhosByFatura.get(fatura.id) ?? []}
                                nfe={nfeByChave.get(normalizarChave(fatura.chave_nfe))}
                                />
                              );
                            })}
                          </div>
                        ))}

                      {hasUnlinkedFaturas ? (
                        <div className="space-y-2 rounded-md border border-border/70 bg-muted/20 p-3">
                          <p className="text-xs font-bold uppercase text-muted-foreground">Sem item vinculado</p>
                          {unknownItemLinks.map((link) => {
                            const fatura = faturaById.get(link.contrato_api_fatura_id);
                            if (!fatura) return null;
                            return (
                              <FaturaLine
                                key={link.id}
                                fatura={fatura}
                                faturaItem={link}
                                empenhos={empenhosByFatura.get(fatura.id) ?? []}
                                nfe={nfeByChave.get(normalizarChave(fatura.chave_nfe))}
                              />
                            );
                          })}
                          {faturasSemItem.map((fatura) => (
                            <FaturaLine
                              key={fatura.id}
                              fatura={fatura}
                              empenhos={empenhosByFatura.get(fatura.id) ?? []}
                                nfe={nfeByChave.get(normalizarChave(fatura.chave_nfe))}
                            />
                          ))}
                        </div>
                      ) : null}
                    </TabsContent>

                    <TabsContent value="fatura" className="space-y-3">
                      {ordenarFaturasPendentesPrimeiro(faturas).map((fatura) => {
                        const links = itensByFatura.get(fatura.id) ?? [];
                        return (
                            <FaturaLine
                              key={fatura.id}
                              fatura={fatura}
                              empenhos={empenhosByFatura.get(fatura.id) ?? []}
                                nfe={nfeByChave.get(normalizarChave(fatura.chave_nfe))}
                            >
                            {links.length > 0 ? (
                              <div className="space-y-2">
                                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Itens vinculados</p>
                                {links.map((link) => {
                                  const item = link.contrato_api_item_id
                                    ? itemById.get(link.contrato_api_item_id)
                                    : undefined;
                                  return (
                                    <div key={link.id} className="flex flex-wrap justify-between gap-2 text-xs">
                                      <span className="max-w-[28rem] text-foreground">
                                        {item ? getItemDescription(item) : 'Item não identificado na API'}
                                      </span>
                                      <span className="text-muted-foreground">
                                        Qtd. {formatNumber(link.quantidade_faturado)} | {formatCurrency(link.valor_total_faturado ?? 0)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground">
                                Sem item vinculado na API.
                              </p>
                            )}
                            </FaturaLine>
                        );
                      })}
                    </TabsContent>

                    {faturas.length === 0 ? (
                      <div className="mt-4 rounded-md border border-dashed border-border/70 py-8 text-center text-sm text-muted-foreground">
                        Nenhuma fatura sincronizada.
                      </div>
                    ) : null}
                  </Tabs>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem hidden={tabbedMode && detailTab !== 'documentos'} value="gestao-contratual" className="rounded-md border border-border/70 bg-card px-4 shadow-sm">
                <AccordionTrigger className="gap-3 py-4 hover:no-underline">
                  <AccordionSectionTitle
                    icon={<CalendarClock className="h-4 w-4" />}
                    title="Ocorrências e despesas"
                    description="Ocorrências, despesas acessórias e terceirizados."
                    count={`${recursos.filter((r) => RECURSOS_COMPLEMENTARES.includes(r.tipo_recurso)).length} registros`}
                  />
                </AccordionTrigger>
                <AccordionContent className="pb-4 pt-0">
                  <ContratoGestaoRecursos recursos={recursos} tipos={RECURSOS_COMPLEMENTARES} />
                </AccordionContent>
              </AccordionItem>

              <AccordionItem hidden={tabbedMode && detailTab !== 'documentos'} value="documentos" className="rounded-md border border-border/70 bg-card px-4 shadow-sm">
                <AccordionTrigger className="gap-3 py-4 hover:no-underline">
                  <AccordionSectionTitle
                    icon={<FileDown className="h-4 w-4" />}
                    title="Documentos e Anexos Oficiais"
                    description="Arquivos do PNCP e do Compras.gov.br, com a fonte identificada."
                    count={
                      isLoadingPncpDocs
                        ? 'Carregando...'
                        : pncpDocs.length + comprasDocuments.length > 0
                          ? `${pncpDocs.length + comprasDocuments.length} ${(pncpDocs.length + comprasDocuments.length) === 1 ? 'documento' : 'documentos'}`
                          : pncpRef?.hasPncpRecord
                            ? 'Publicado (sem PDF)'
                            : pncpError ? 'Falha na consulta' : 'Sem registro sincronizado'
                    }
                  />
                </AccordionTrigger>
                <AccordionContent className="pb-4 pt-0 space-y-3">
                  {comprasDocuments.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-[10px]">Compras.gov.br</Badge>
                        <span>{comprasDocuments.length} {comprasDocuments.length === 1 ? 'arquivo encontrado' : 'arquivos encontrados'}</span>
                      </div>
                      <DocumentosComprasTable documentos={comprasDocuments} />
                    </div>
                  ) : null}
                  {isLoadingPncpDocs ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                      <span>Consultando base de contratos e arquivos do PNCP...</span>
                    </div>
                  ) : pncpDocs.length > 0 ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                          <Badge variant="outline" className="mr-2 text-[10px]">PNCP</Badge>
                          {pncpDocs.length} {pncpDocs.length === 1 ? 'arquivo oficial encontrado' : 'arquivos oficiais encontrados'}
                          {pncpRef?.numeroControlePNCP ? ` (${pncpRef.numeroControlePNCP})` : ''}
                        </span>
                        <div className="flex items-center gap-3">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                            onClick={() => fetchPncpDocs(true)}
                            disabled={isLoadingPncpDocs}
                            title="Consultar PNCP novamente e atualizar banco"
                          >
                            <RefreshCw className={cn("h-3 w-3", isLoadingPncpDocs && "animate-spin")} />
                            <span>Atualizar</span>
                          </Button>
                          {pncpRef ? (
                            <a
                              href={buildPncpContratoWebUrl(pncpRef)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-action-primary hover:underline"
                            >
                              <span>Ver contrato no Portal PNCP</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-md border border-border/70">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Documento</TableHead>
                              <TableHead>Tipo</TableHead>
                              <TableHead>Publicação</TableHead>
                              <TableHead className="text-right">Ação</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {pncpDocs.map((doc) => (
                              <TableRow key={`${doc.sequencialDocumento}-${doc.url}`}>
                                <TableCell>
                                  <div className="font-medium text-foreground max-w-md truncate" title={doc.titulo}>
                                    {doc.titulo || `Documento ${doc.sequencialDocumento}`}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Badge variant="secondary" className="text-[10px] font-normal">
                                    {doc.tipoDocumentoNome || 'Documento'}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">
                                  {formatDate(doc.dataPublicacaoPncp)}
                                </TableCell>
                                <TableCell className="text-right">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1.5 text-xs text-action-primary border-action-primary/30 hover:bg-action-primary/10"
                                    onClick={() => window.open(doc.url, '_blank', 'noopener,noreferrer')}
                                    title="Abrir ou baixar arquivo PDF"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                    <span>Abrir PDF</span>
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  ) : pncpRef?.hasPncpRecord ? (
                    <div className="rounded-md border border-border/70 bg-muted/20 p-5 text-center space-y-3">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <span>Contrato publicado no PNCP</span>
                        <Badge variant="secondary" className="text-[10px] font-mono">
                          ID: {pncpRef.numeroControlePNCP}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground max-w-xl mx-auto">
                        O registro deste contrato está publicado no PNCP para a UG {pncpRef.unidadeCodigo || 'do campus'}, porém não há arquivos PDF sincronizados para esta contratação.
                      </p>
                      <div className="flex items-center justify-center gap-3 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-xs"
                          onClick={() => fetchPncpDocs(true)}
                          disabled={isLoadingPncpDocs}
                        >
                          <RefreshCw className={cn("h-3 w-3", isLoadingPncpDocs && "animate-spin")} />
                          <span>Reconsultar PNCP</span>
                        </Button>
                        <a
                          href={buildPncpContratoWebUrl(pncpRef)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-action-primary hover:underline"
                        >
                          <span>Acessar no Portal PNCP</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ) : comprasDocuments.length > 0 ? null : (
                    <div className="rounded-md border border-dashed border-border/70 p-6 text-center space-y-3">
                      <p className="text-sm font-medium text-foreground">
                        Nenhum documento do PNCP sincronizado no banco de dados.
                      </p>
                      <p className="text-xs text-muted-foreground max-w-lg mx-auto">
                        A ausência de arquivos sincronizados não confirma ausência de publicação no PNCP. Use a consulta para verificar.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs text-action-primary border-action-primary/30"
                        onClick={() => fetchPncpDocs(true)}
                        disabled={isLoadingPncpDocs}
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", isLoadingPncpDocs && "animate-spin")} />
                        <span>Consultar no PNCP agora</span>
                      </Button>
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem hidden={tabbedMode && (detailTab !== 'faturas' || (nfeSemFatura.length === 0 && !isLoadingPncpInstrumentos))} value="nfe-rastreabilidade" className="border border-border/80 rounded-xl px-4 py-1 bg-card shadow-xs">
                <AccordionTrigger className="hover:no-underline py-3">
                  <div className="flex items-center gap-2 text-left">
                    <Receipt className="h-4 w-4 text-action-primary shrink-0" />
                    <span className="font-semibold text-sm text-foreground">
                      {tabbedMode ? 'NF-e sem fatura no Comprasnet' : 'Notas Fiscais e Instrumentos de Cobrança (NF-e)'}
                    </span>
                    {nfeSemFatura.length > 0 ? (
                      <Badge variant="secondary" className="text-xs font-semibold">
                        {nfeSemFatura.length} {nfeSemFatura.length === 1 ? 'NF-e identificada' : 'NF-e\'s identificadas'}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] text-muted-foreground border-dashed">
                        Protótipo SEFAZ + PNCP
                      </Badge>
                    )}
                  </div>
                </AccordionTrigger>
                <AccordionContent className="pt-2 pb-4">
                  <ContratoNfeRastreabilidade
                    instrumentos={nfeSemFatura}
                    faturasApi={faturas}
                    isLoading={isLoadingPncpInstrumentos}
                    onRefresh={() => fetchPncpDocs(true)}
                  />
                </AccordionContent>
              </AccordionItem>
            </Accordion>
            </TabsContent>
            </Tabs>
            </>
        )}
        </div>
    </>);
  if (pageMode) return open ? <RecordDetailsPage backLabel="Voltar aos contratos" backInHeader onBack={() => onOpenChange(false)}>{content}</RecordDetailsPage> : null;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="flex h-[min(90vh,880px)] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 bg-background sm:rounded-2xl border border-border shadow-2xl">{content}</DialogContent></Dialog>;

}
