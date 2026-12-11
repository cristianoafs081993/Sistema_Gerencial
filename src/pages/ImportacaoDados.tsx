import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowDownRight,
  Banknote,
  Building2,
  Calendar,
  Coins,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  Loader2,
  Receipt,
  ShieldAlert,
  Upload,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';

import { HeaderSubtitle } from '@/components/HeaderParts';
import { JsonImportDialog } from '@/components/JsonImportDialog';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { PFImportDialog } from '@/components/modals/PFImportDialog';
import { ObservabilityCenter } from '@/components/observabilidade/ObservabilityCenter';
import { SuapPlanSyncCard } from '@/components/suap/SuapPlanSyncCard';
import { SuapRdSyncCard } from '@/components/suap/SuapRdSyncCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useData } from '@/contexts/DataContext';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { dataQueryKeys } from '@/contexts/dataQueryKeys';
import { DEFAULT_IFRN_CAMPUS_UASG, isIfrnCampusUasg } from '@/lib/ifrnCampuses';
import { parseSiafiCsv, syncSiafiDataToDb } from '@/lib/siafi-parser';
import { creditosDisponiveisDetalhesService, parseCreditoDisponivelFile } from '@/services/creditosDisponiveisDetalhes';
import {
  dataImportLogsService,
  type DatasetStatus,
} from '@/services/dataImportLogsService';
import { descentralizacoesService } from '@/services/descentralizacoes';
import { descentralizacoesContaSaldosService } from '@/services/descentralizacoesContaSaldos';
import { parseEnergiaCampusWorkbook, saveEnergiaCampusImport } from '@/services/energiaCampusService';
import { parseFinanceiroCsv, saveFinanceiroRows } from '@/services/financeiroImportService';
import { parseLCCsv, saveLCRows } from '@/services/lcImportService';
import { parseRapHistoricoAnualFile, rapHistoricoAnualService } from '@/services/rapHistoricoAnual';
import { parseRetencoesEfdReinfCsv, saveRetencoesEfdReinfRows } from '@/services/retencoesEfdReinfImportService';
import { retencoesService } from '@/services/retencoes';
import { transparenciaService } from '@/services/transparencia';
import type { Descentralizacao } from '@/types';
import { normalizeContaDescentralizacaoImportRows } from '@/utils/descentralizacoesContaSaldos';
import {
  createDescentralizacaoImportIdentity,
  extractFavorecidoUg,
  isAnulacaoDescentralizacao,
  normalizeDescentralizacaoImportValue,
  summarizeNotaCredito,
} from '@/utils/descentralizacoesImport';

const PI_DIMENSAO_MAP: Record<string, string> = {
  AD: 'AD - Administração',
  AE: 'AE - Atividades Estudantis',
  CI: 'CI - Comunicação Institucional',
  EN: 'EN - Ensino',
  EX: 'EX - Extensão',
  GE: 'GE - Gestão Estratégica e Desenvolvimento Institucional',
  GO: 'GO - Governança',
  GP: 'GP - Gestão de Pessoas',
  IE: 'IE - Infraestrutura',
  IN: 'IN - Internacionalização',
  IT: 'IT - Inovação Tecnológica',
  PE: 'PE - Pesquisa',
  TI: 'TI - Tecnologia da Informação',
};

const deriveDimensaoFromPI = (pi?: string): string => {
  if (!pi) return 'AD - Administração';
  const cleanPI = pi.trim().toUpperCase();
  const match = cleanPI.match(/([A-Z]{2})[A-Z0-9]?$/);
  if (match && PI_DIMENSAO_MAP[match[1]]) {
    return PI_DIMENSAO_MAP[match[1]];
  }
  for (const [sufixo, dimensao] of Object.entries(PI_DIMENSAO_MAP)) {
    if (cleanPI.includes(sufixo)) return dimensao;
  }
  return 'AD - Administração';
};

const parseValorBR = (valStr: string): number => {
  if (!valStr) return 0;
  let clean = String(valStr).trim().replace(/[R$\s]/g, '');
  if (clean.includes(',') && clean.includes('.')) {
    clean = clean.replace(/\./g, '').replace(',', '.');
  } else if (clean.includes(',')) {
    clean = clean.replace(',', '.');
  }
  const n = parseFloat(clean);
  return isNaN(n) ? 0 : n;
};

const parseDateBR = (dateStr?: string): Date | undefined => {
  if (!dateStr) return undefined;
  const clean = dateStr.trim();
  const ddmmyyyy = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  const iso = new Date(clean);
  return isNaN(iso.getTime()) ? undefined : iso;
};

// Linhas por requisicao ao gravar descentralizacoes (limite confortavel para o PostgREST).
const DESCENTRALIZACAO_INSERT_BATCH_SIZE = 200;

export default function ImportacaoDados() {
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const userCampus = auth?.userCampus;
  const isSuperAdmin = auth?.isSuperAdmin ?? false;
  const campusUasg = userCampus?.codigo ?? DEFAULT_IFRN_CAMPUS_UASG;
  const {
    descentralizacoes,
    updateDescentralizacao,
    addAtividade,
    refreshData,
  } = useData();

  // Estados de Aba
  const [activeTab, setActiveTab] = useState<string>('envio');

  // Datasets Status para badges
  const [datasetsStatus, setDatasetsStatus] = useState<DatasetStatus[]>([]);

  const loadDatasetsStatus = useCallback(async () => {
    try {
      const data = await dataImportLogsService.fetchDatasetStatusMatrix();
      setDatasetsStatus(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadDatasetsStatus();
  }, [loadDatasetsStatus]);

  // Helper para badge de última atualização no card
  const getDatasetBadge = (key: string) => {
    const ds = datasetsStatus.find((d) => d.key === key);
    if (!ds || !ds.lastUpdatedAt) {
      return (
        <Badge variant="outline" className="text-[10px] text-text-muted border-border-subtle">
          Sem dados
        </Badge>
      );
    }
    const dateStr = new Date(ds.lastUpdatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    const isErr = ds.lastStatus === 'failed';
    return (
      <Badge
        variant="outline"
        className={`text-[10px] ${
          isErr
            ? 'border-destructive/40 bg-destructive/10 text-destructive'
            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        }`}
        title={`Última atualização: ${new Date(ds.lastUpdatedAt).toLocaleString('pt-BR')}${ds.lastSourceName ? ` (${ds.lastSourceName})` : ''}`}
      >
        {isErr ? 'Erro' : 'Atualizado'}: {dateStr}
      </Badge>
    );
  };

  // Estados de Dialogs
  const [isDescPrincipalOpen, setIsDescPrincipalOpen] = useState(false);
  const [isDescDevolucoesOpen, setIsDescDevolucoesOpen] = useState(false);
  const [isDescContaOpen, setIsDescContaOpen] = useState(false);
  const [isAtividadesOpen, setIsAtividadesOpen] = useState(false);
  const [isPFOpen, setIsPFOpen] = useState(false);
  const [isDocHabeisOpen, setIsDocHabeisOpen] = useState(false);
  const [isLiquidacoesOpen, setIsLiquidacoesOpen] = useState(false);
  const [isOrdensBancariasOpen, setIsOrdensBancariasOpen] = useState(false);
  const [isSituacoesOpen, setIsSituacoesOpen] = useState(false);

  // File Inputs Refs
  const creditoInputRef = useRef<HTMLInputElement>(null);
  const empenhosInputRef = useRef<HTMLInputElement>(null);
  const rapSaldoInputRef = useRef<HTMLInputElement>(null);
  const rapHistoricoInputRef = useRef<HTMLInputElement>(null);
  const financeiroInputRef = useRef<HTMLInputElement>(null);
  const lcInputRef = useRef<HTMLInputElement>(null);
  const reinfInputRef = useRef<HTMLInputElement>(null);
  const energiaInputRef = useRef<HTMLInputElement>(null);

  // Loading States
  const [loadingPipeline, setLoadingPipeline] = useState<string | null>(null);

  // ----------------------------------------------------
  // Handlers de Importação: Descentralizações
  // ----------------------------------------------------
  const handleDescPrincipalImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'descentralizacoes',
      pipelineName: 'Descentralizações de Crédito (CSV Principal)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    let importCount = 0;
    let updateCount = 0;
    let skipCount = 0;

    try {
      const findValue = (row: Record<string, string>, patterns: RegExp[], fallbacks: string[] = []) => {
        for (const key of fallbacks) {
          if (row[key] != null && String(row[key]).trim() !== '') return row[key];
        }
        const keys = Object.keys(row);
        for (const k of keys) {
          if (patterns.some((p) => p.test(k))) {
            const v = row[k];
            if (v != null && String(v).trim() !== '') return v;
          }
        }
        return '';
      };

      const buildImportKey = (d: Pick<Descentralizacao, 'dataEmissao' | 'planoInterno' | 'origemRecurso' | 'naturezaDespesa' | 'valor'>) => {
        const dateStr = d.dataEmissao ? d.dataEmissao.toISOString().split('T')[0] : '';
        return `${dateStr}|${(d.planoInterno || '').trim().toUpperCase()}|${(d.origemRecurso || '').trim()}|${(d.naturezaDespesa || '').trim()}|${d.valor}`;
      };

      // Estado de deduplicação por campus: as chaves existentes nunca são misturadas entre campi
      // (a mesma NC/PI/PTRES/valor se repete em vários campi).
      type CampusImportState = {
        existingImportKeys: Set<string>;
        legacyRowsByBaseKey: Map<string, Descentralizacao>;
        importedRowKeys: Set<string>;
      };
      const buildCampusState = (existentes: Descentralizacao[]): CampusImportState => {
        const existingImportKeys = new Set(
          existentes.map((d) => {
            const baseKey = buildImportKey(d);
            return d.notaCredito ? `${baseKey}|${d.notaCredito.trim()}` : baseKey;
          }),
        );
        const legacyRowsByBaseKey = new Map<string, Descentralizacao>();
        for (const d of existentes) {
          if (d.notaCredito) continue;
          const baseKey = buildImportKey(d);
          if (!legacyRowsByBaseKey.has(baseKey)) {
            legacyRowsByBaseKey.set(baseKey, d);
          }
        }
        return { existingImportKeys, legacyRowsByBaseKey, importedRowKeys: new Set<string>() };
      };
      const campusStates = new Map<string, CampusImportState>();
      campusStates.set(campusUasg, buildCampusState(descentralizacoes));
      const getCampusState = async (campus: string) => {
        const cached = campusStates.get(campus);
        if (cached) return cached;
        const state = buildCampusState(await descentralizacoesService.getAll(campus));
        campusStates.set(campus, state);
        return state;
      };

      // Com a coluna "NC Item - Favorecido" cada linha pertence ao campus favorecido da NC;
      // sem ela (formato antigo) tudo vai para o campus da sessão.
      const hasFavorecidoColumn = data.some((row) => Object.keys(row).some((key) => /favorecido/i.test(key)));
      let foraDoIfrnCount = 0;
      let semPermissaoCount = 0;
      const importedPorCampus = new Map<string, number>();
      const pendingInserts = new Map<string, Array<Omit<Descentralizacao, 'id' | 'createdAt' | 'updatedAt'>>>();

      const buildPairKey = (info: {
        notaCredito: string;
        favorecido: string;
        dateKey: string;
        descricao: string;
        planoInterno: string;
        origemRecurso: string;
        valorBruto: number;
      }) =>
        [
          info.notaCredito,
          info.favorecido,
          info.dateKey,
          info.descricao.trim().toUpperCase(),
          info.planoInterno,
          info.origemRecurso,
          Math.abs(info.valorBruto),
        ].join('|');

      const importRows = data.map((row) => {
        const notaCredito = summarizeNotaCredito(
          findValue(row, [/^nc$/i, /notacredito/i, /notadecredito/i], ['nc', 'notacredito', 'notadecredito']),
        );
        const favorecido = extractFavorecidoUg(findValue(row, [/favorecido/i], ['ncitemfavorecido', 'favorecido']));
        const operacaoTipo = findValue(
          row,
          [/operacaotip/i, /opera.*tip/i, /tipooperacao/i, /operacao/i],
          ['ncoperacaotipo', 'ncoperaotip', 'operacaotipo', 'operaotip', 'tipooperacao'],
        );
        const celulaTipo = findValue(row, [/celulatipo/i], ['nccelulatipo', 'celulatipo']);
        const planoInterno = findValue(row, [/planointern/i, /plano/i], ['nccelulaplanointerno', 'planointerno', 'plano_interno', 'plano']);
        const origemRecurso = findValue(row, [/ptres/i, /origemrecurso/i, /origem/i], ['nccelulaptres', 'origemrecurso', 'origem_recurso', 'ptres']);
        const naturezaDespesa = findValue(row, [/naturezadesp/i, /natureza/i], ['nccelulanaturezadespesa', 'naturezadespesa', 'natureza_despesa', 'natureza']);
        const valorStr = findValue(row, [/valor/i], ['nccelulavalor', 'valor']);
        const dataEmissaoStr = findValue(row, [/diaemiss/i, /dataemiss/i, /data/i], ['ncdiaemissao', 'dataemissao', 'data_emissao']);
        const descricao = findValue(row, [/descr/i], ['ncdescricao', 'descricao', 'ncdrescricao']);
        const dataEmissao = parseDateBR(dataEmissaoStr);
        const dateKey = dataEmissao ? dataEmissao.toISOString().split('T')[0] : '';

        const piNorm = planoInterno.trim().toUpperCase();
        const orNorm = origemRecurso.trim();
        const ndNorm = naturezaDespesa.trim();
        const valorBruto = parseValorBR(valorStr || '0');

        const info = {
          row,
          notaCredito,
          favorecido,
          operacaoTipo,
          celulaTipo,
          planoInterno: piNorm,
          origemRecurso: orNorm,
          naturezaDespesa: ndNorm,
          valorBruto,
          dataEmissao,
          dateKey,
          descricao,
        };

        return {
          ...info,
          pairKey: buildPairKey(info),
          fullKey: `${buildPairKey(info)}|${ndNorm}`,
        };
      });

      const destinationPairKeys = new Set(
        importRows
          .filter(
            (row) =>
              !row.celulaTipo.trim() &&
              !isAnulacaoDescentralizacao(row.operacaoTipo) &&
              row.naturezaDespesa === '339000',
          )
          .map((row) => row.pairKey),
      );
      const inferredOrigemKeys = new Set(
        importRows
          .filter(
            (row) =>
              !row.celulaTipo.trim() &&
              !isAnulacaoDescentralizacao(row.operacaoTipo) &&
              row.naturezaDespesa !== '339000' &&
              destinationPairKeys.has(row.pairKey),
          )
          .map((row) => row.fullKey),
      );

      for (const row of importRows) {
        const {
          notaCredito,
          favorecido,
          operacaoTipo,
          celulaTipo,
          planoInterno: piNorm,
          origemRecurso: orNorm,
          naturezaDespesa: ndNorm,
          valorBruto,
          dataEmissao,
          dateKey,
          descricao,
        } = row;

        const { shouldImport, valor } = normalizeDescentralizacaoImportValue({
          cellType: celulaTipo,
          operationType: operacaoTipo,
          description: descricao,
          rawValue: valorBruto,
          inferredOrigem: inferredOrigemKeys.has(row.fullKey),
        });

        if (!shouldImport) {
          skipCount++;
          continue;
        }

        const targetCampus = hasFavorecidoColumn ? favorecido : campusUasg;
        if (!targetCampus || !isIfrnCampusUasg(targetCampus)) {
          foraDoIfrnCount++;
          continue;
        }
        if (!isSuperAdmin && targetCampus !== campusUasg) {
          semPermissaoCount++;
          continue;
        }

        const state = await getCampusState(targetCampus);
        const { existingImportKeys, legacyRowsByBaseKey, importedRowKeys } = state;

        const { baseKey, rowKey } = createDescentralizacaoImportIdentity({
          dateKey,
          planoInterno: piNorm,
          origemRecurso: orNorm,
          naturezaDespesa: ndNorm,
          valor,
          notaCredito,
        });
        if (existingImportKeys.has(rowKey) || importedRowKeys.has(rowKey)) {
          skipCount++;
          continue;
        }

        const dimensao = deriveDimensaoFromPI(piNorm);

        const descentralizacao: Omit<Descentralizacao, 'id' | 'createdAt' | 'updatedAt'> = {
          dimensao,
          notaCredito: notaCredito || undefined,
          operacaoTipo: operacaoTipo.trim() || undefined,
          origemRecurso: orNorm,
          naturezaDespesa: ndNorm,
          planoInterno: piNorm,
          descricao: descricao.trim(),
          valor,
        };

        if (dataEmissao) {
          descentralizacao.dataEmissao = dataEmissao;
        }

        const legacyMatch = notaCredito ? legacyRowsByBaseKey.get(baseKey) : undefined;
        if (legacyMatch && valor !== 0) {
          await updateDescentralizacao(legacyMatch.id, descentralizacao);
          legacyRowsByBaseKey.delete(baseKey);
          existingImportKeys.add(rowKey);
          importedRowKeys.add(rowKey);
          updateCount++;
          continue;
        }

        // Sem checar a chave sem NC aqui: NCs diferentes com a mesma data/PI/PTRES/natureza/valor no mesmo
        // campus sao lancamentos distintos. Sem NC, rowKey ja e a propria chave base e foi checada acima.
        if (valor !== 0) {
          // As chaves entram no estado agora (a deduplicacao dentro do arquivo continua linha a linha);
          // a gravacao em si e feita em lote depois do loop, por campus.
          const fila = pendingInserts.get(targetCampus) ?? [];
          fila.push(descentralizacao);
          pendingInserts.set(targetCampus, fila);
          existingImportKeys.add(rowKey);
          importedRowKeys.add(rowKey);
        }
      }

      const isDuplicateKeyError = (err: unknown) => (err as { code?: string } | null)?.code === '23505';
      for (const [campus, fila] of pendingInserts) {
        for (let start = 0; start < fila.length; start += DESCENTRALIZACAO_INSERT_BATCH_SIZE) {
          const lote = fila.slice(start, start + DESCENTRALIZACAO_INSERT_BATCH_SIZE);
          try {
            await descentralizacoesService.createMany(lote, campus);
            importCount += lote.length;
            importedPorCampus.set(campus, (importedPorCampus.get(campus) ?? 0) + lote.length);
          } catch (batchError) {
            // O lote e atomico. Se a chave unica barrou alguma linha (estado desatualizado ou outra
            // importacao em paralelo), refaz o lote linha a linha: so as duplicadas ficam de fora.
            if (!isDuplicateKeyError(batchError)) throw batchError;
            for (const item of lote) {
              try {
                await descentralizacoesService.create(item, campus);
                importCount++;
                importedPorCampus.set(campus, (importedPorCampus.get(campus) ?? 0) + 1);
              } catch (rowError) {
                if (!isDuplicateKeyError(rowError)) throw rowError;
                skipCount++;
              }
            }
          }
        }
      }

      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: importCount,
        rowsUpdated: updateCount,
        rowsSkipped: skipCount + foraDoIfrnCount + semPermissaoCount,
      });
      void loadDatasetsStatus();

      const summaryParts = [
        importCount > 0
          ? `${importCount} nova(s) importada(s)${importedPorCampus.size > 1 ? ` em ${importedPorCampus.size} campi` : ''}`
          : '',
        updateCount > 0 ? `${updateCount} legado(s) reconciliado(s)` : '',
        skipCount > 0 ? `${skipCount} já existente(s) ou fora de escopo ignorada(s)` : '',
        foraDoIfrnCount > 0 ? `${foraDoIfrnCount} de favorecido fora dos campi do IFRN ignorada(s)` : '',
        semPermissaoCount > 0 ? `${semPermissaoCount} de outros campi ignorada(s) (só o superadmin grava em outros campi)` : '',
      ].filter(Boolean);

      if (importCount > 0 || updateCount > 0) {
        toast.success(`${summaryParts.join(', ')}.`);
      } else {
        toast.info(`Nenhum registro novo encontrado. ${skipCount} já existente(s) ignorada(s).`);
      }
    } catch (error) {
      // O Supabase lança objetos simples (PostgrestError), nao Error: sem isso o motivo real se perdia.
      const detail = error instanceof Error
        ? error.message
        : typeof (error as { message?: unknown } | null)?.message === 'string'
          ? (error as { message: string }).message
          : '';
      const msg = detail ? `Falha ao processar descentralizações: ${detail}` : 'Falha ao processar descentralizações.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  const handleDescDevolucoesImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'descentralizacoes_devolucoes',
      pipelineName: 'Devoluções de Descentralização (CSV)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    let importCount = 0;
    let skipCount = 0;

    try {
      const existingKeys = new Set(
        descentralizacoes.map((d) => {
          const dateStr = d.dataEmissao ? d.dataEmissao.toISOString().split('T')[0] : '';
          return `${dateStr}|${(d.origemRecurso || '').trim()}|${(d.naturezaDespesa || '').trim()}|${(d.planoInterno || '').trim().toUpperCase()}|${d.valor}`;
        }),
      );

      const findValue = (row: Record<string, string>, patterns: RegExp[], fallbacks: string[] = []) => {
        for (const key of fallbacks) {
          if (row[key] != null && String(row[key]).trim() !== '') return row[key];
        }
        const keys = Object.keys(row);
        for (const k of keys) {
          if (patterns.some((p) => p.test(k))) {
            const v = row[k];
            if (v != null && String(v).trim() !== '') return v;
          }
        }
        return '';
      };

      for (const row of data) {
        const diaEmissaoStr = findValue(row, [/diaemiss/i, /ncdiaemiss/i], ['ncdiaemissao', 'ncdiaemisso', 'dataemissao', 'data']);
        const descricao = findValue(row, [/descr/i, /ncdescr/i], ['ncdescricao', 'descricao']);
        const ptres = findValue(row, [/ptres/i], ['nccelulaptres', 'ptres', 'origemrecurso']);
        const naturezaDespesa = findValue(row, [/naturezadesp/i, /natureza/i], ['nccelulanaturezadespesa', 'naturezadespesa', 'natureza']);
        const planoInterno = findValue(row, [/planointern/i, /plano/i], ['nccelulaplanointerno', 'planointerno', 'plano']);
        const valorStr = findValue(row, [/valor/i], ['nccelulavalor', 'valor']);

        if (!diaEmissaoStr || !ptres || !naturezaDespesa || !planoInterno || valorStr === undefined || valorStr === null) {
          skipCount++;
          continue;
        }

        const dataEmissao = parseDateBR(diaEmissaoStr);
        if (!dataEmissao) {
          skipCount++;
          continue;
        }

        const parsedValor = parseValorBR(String(valorStr));
        if (!parsedValor || isNaN(parsedValor)) {
          skipCount++;
          continue;
        }

        const piNorm = String(planoInterno).trim().toUpperCase();
        const ptresNorm = String(ptres).trim();
        const ndNorm = String(naturezaDespesa).trim();
        const descricaoNorm = String(descricao || '').trim() || 'DEVOLUCAO';
        const dateKey = dataEmissao.toISOString().split('T')[0];
        const valorNeg = -Math.abs(parsedValor);

        const key = `${dateKey}|${ptresNorm}|${ndNorm}|${piNorm}|${valorNeg}`;
        if (existingKeys.has(key)) {
          skipCount++;
          continue;
        }

        const dimensao = deriveDimensaoFromPI(piNorm);

        const result = await descentralizacoesService.processDevolucao({
          dataEmissao: dateKey,
          descricao: descricaoNorm,
          ptres: ptresNorm,
          naturezaDespesa: ndNorm,
          planoInterno: piNorm,
          valor: parsedValor,
          dimensao,
        });

        if (result) {
          importCount++;
          existingKeys.add(key);
        } else {
          skipCount++;
        }
      }

      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: importCount,
        rowsSkipped: skipCount,
      });
      void loadDatasetsStatus();
      toast.success(`${importCount} devolução(ões) processada(s), ${skipCount} linha(s) ignorada(s).`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Falha ao processar devoluções.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  const handleDescContaImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'descentralizacoes_conta_saldos',
      pipelineName: 'Conta Contábil de Descentralizações (CSV)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    try {
      const rows = normalizeContaDescentralizacaoImportRows(data);
      const temUg = rows.some((row) => row.campusUasg);
      let gravadas = 0;
      let foraDoIfrn = 0;
      let semPermissao = 0;
      let campiGravados = 1;

      if (!temUg) {
        // Formato antigo (sem "UG Executora"): o arquivo é de um campus só, o da sessão.
        await descentralizacoesContaSaldosService.upsertBatch(rows, campusUasg);
        gravadas = rows.length;
      } else {
        // Relatório com todos os campi: cada linha vai para a sua UG executora e o retrato de cada campus
        // do arquivo é substituído (PTRES que sumiram do relatório saem da tabela).
        const porCampus = new Map<string, typeof rows>();
        for (const row of rows) {
          const campus = row.campusUasg as string;
          if (!isIfrnCampusUasg(campus)) {
            foraDoIfrn++;
            continue;
          }
          if (!isSuperAdmin && campus !== campusUasg) {
            semPermissao++;
            continue;
          }
          const lista = porCampus.get(campus) ?? [];
          lista.push(row);
          porCampus.set(campus, lista);
        }
        for (const [campus, campusRows] of porCampus) {
          await descentralizacoesContaSaldosService.replaceForCampus(campusRows, campus);
          gravadas += campusRows.length;
        }
        if (porCampus.size === 0) {
          throw new Error('Nenhuma linha do arquivo pertence a um campus que você pode atualizar.');
        }
        campiGravados = porCampus.size;
      }

      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: gravadas,
        rowsSkipped: foraDoIfrn + semPermissao,
      });
      void loadDatasetsStatus();
      const partes = [
        `${gravadas} saldo(s) de conta contábil atualizado(s)${campiGravados > 1 ? ` em ${campiGravados} campi` : ''}`,
        foraDoIfrn > 0 ? `${foraDoIfrn} de UG fora dos campi do IFRN ignorada(s)` : '',
        semPermissao > 0 ? `${semPermissao} de outros campi ignorada(s) (só o superadmin grava em outros campi)` : '',
      ].filter(Boolean);
      toast.success(`${partes.join(', ')}.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar conta contábil.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  // ----------------------------------------------------
  // Handlers de Importação: Crédito Disponível
  // ----------------------------------------------------
  const handleCreditoDisponivelUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('credito-disponivel');
    const toastId = toast.loading('Processando relatório de crédito disponível...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'creditos_disponiveis',
      pipelineName: 'Crédito Disponível (CSV)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const rows = await parseCreditoDisponivelFile(file);
      await creditosDisponiveisDetalhesService.importReport(rows, file.name, campusUasg);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['creditos-disponiveis-detalhes'] }),
        queryClient.invalidateQueries({ queryKey: dataQueryKeys.creditosDisponiveis }),
      ]);
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: rows.length,
        rowsWritten: rows.length,
      });
      void loadDatasetsStatus();
      toast.success(`${rows.length} linha(s) importada(s) de crédito disponível.`, { id: toastId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Não foi possível importar o crédito disponível.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (creditoInputRef.current) creditoInputRef.current.value = '';
    }
  };

  // ----------------------------------------------------
  // Handlers de Importação: Empenhos & RAP SIAFI
  // ----------------------------------------------------
  const handleEmpenhosUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('empenhos-siafi');
    const toastId = toast.loading('Processando arquivo SIAFI de empenhos...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'empenhos_siafi',
      pipelineName: 'Empenhos SIAFI (CSV)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const parsedRows = await parseSiafiCsv(file);
      if (!parsedRows.length) {
        const msg = 'Nenhum dado válido encontrado no CSV.';
        await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
        toast.error(msg, { id: toastId });
        return;
      }
      const syncResult = await syncSiafiDataToDb(parsedRows, undefined, {
        campusUasg,
        todasAsUgs: isSuperAdmin,
      });
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: parsedRows.length,
        rowsWritten: syncResult.criados,
        rowsUpdated: syncResult.atualizados,
        rowsSkipped: syncResult.erros + syncResult.ignoradas.total,
      });
      void loadDatasetsStatus();
      const ignoradasMsg = syncResult.ignoradas.total
        ? ` ${syncResult.ignoradas.total} linha(s) de outras UGs ignorada(s) (sem permissão ou UG não cadastrada).`
        : '';
      toast.success(
        `SIAFI processado: ${syncResult.atualizados} atualizado(s), ${syncResult.criados} criado(s), ${syncResult.erros} erro(s).${ignoradasMsg}`,
        { id: toastId },
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao processar empenhos SIAFI.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (empenhosInputRef.current) empenhosInputRef.current.value = '';
    }
  };

  const handleRapSaldoUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('rap-saldo');
    const toastId = toast.loading('Processando saldo de Restos a Pagar...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'rap_saldo',
      pipelineName: 'Saldo RAP SIAFI (CSV)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const parsedRows = await parseSiafiCsv(file);
      if (!parsedRows.length) {
        const msg = 'Nenhum dado válido encontrado no CSV de Saldo RAP.';
        await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
        toast.error(msg, { id: toastId });
        return;
      }
      const syncResult = await syncSiafiDataToDb(parsedRows, undefined, {
        campusUasg,
        todasAsUgs: isSuperAdmin,
      });
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: parsedRows.length,
        rowsWritten: syncResult.criados,
        rowsUpdated: syncResult.atualizados,
      });
      void loadDatasetsStatus();
      toast.success(
        `Saldo RAP processado: ${syncResult.atualizados} atualizado(s), ${syncResult.criados} criado(s).`,
        { id: toastId },
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar saldo RAP.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (rapSaldoInputRef.current) rapSaldoInputRef.current.value = '';
    }
  };

  // ----------------------------------------------------
  // Handler de Importação: Histórico Anual RAP
  // ----------------------------------------------------
  const handleRapHistoricoUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('rap-historico');
    const toastId = toast.loading('Processando histórico anual de RAP...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'rap_historico',
      pipelineName: 'Histórico Anual de RAP (CSV)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const rows = await parseRapHistoricoAnualFile(file);
      await rapHistoricoAnualService.importReport(rows, file.name, campusUasg);
      await queryClient.invalidateQueries({ queryKey: ['rap-historico-anual'] });
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: rows.length,
        rowsWritten: rows.length,
      });
      void loadDatasetsStatus();
      toast.success(`${rows.length} registro(s) histórico(s) de RAP importado(s).`, { id: toastId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar histórico RAP.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (rapHistoricoInputRef.current) rapHistoricoInputRef.current.value = '';
    }
  };

  // ----------------------------------------------------
  // Handler de Importação: Atividades do Planejamento
  // ----------------------------------------------------
  const handleAtividadesImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'atividades_planejamento',
      pipelineName: 'Atividades do Planejamento (JSON/CSV)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    let importCount = 0;
    try {
      for (const row of data) {
        try {
          await addAtividade({
            codigo: row.codigo || row.cod || `ATV-${Date.now()}-${importCount}`,
            descricao: row.descricao || row.nome || 'Atividade importada',
            dimensao: row.dimensao || 'AD - Administração',
            naturezaDespesa: row.naturezadespesa || row.natureza || '339039',
            planoInterno: row.planointerno || row.pi || '',
            origemRecurso: row.origemrecurso || row.origem || '',
            valorPlanejado: parseValorBR(row.valorplanejado || row.valor || '0'),
            valorEmpenhado: 0,
            situacao: 'planejada',
          });
          importCount++;
        } catch (e) {
          console.error('Erro ao importar atividade individual:', e);
        }
      }
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: importCount,
      });
      void loadDatasetsStatus();
      toast.success(`${importCount} atividade(s) importada(s) com sucesso.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar atividades.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  // ----------------------------------------------------
  // Handlers de Importação: Financeiro & LC
  // ----------------------------------------------------
  const handleFinanceiroUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('financeiro');
    const toastId = toast.loading('Importando dados financeiros...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'financeiro_fontes',
      pipelineName: 'Financeiro por Fontes (CSV/XLSX)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const parsed = await parseFinanceiroCsv(file);
      await saveFinanceiroRows(parsed, file.name);
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: parsed.length,
        rowsWritten: parsed.length,
      });
      void loadDatasetsStatus();
      toast.success(`Financeiro importado: ${parsed.length} linha(s) processada(s).`, { id: toastId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar financeiro.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (financeiroInputRef.current) financeiroInputRef.current.value = '';
    }
  };

  const handleLcUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('lc');
    const toastId = toast.loading('Importando Lista de Credores (LC)...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'lc_credores',
      pipelineName: 'Lista de Credores (LC)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const parsed = await parseLCCsv(file);
      await saveLCRows(parsed, file.name);
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: parsed.length,
        rowsWritten: parsed.length,
      });
      void loadDatasetsStatus();
      toast.success(`LC importada: ${parsed.length} credor(es) processado(s).`, { id: toastId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar LC.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (lcInputRef.current) lcInputRef.current.value = '';
    }
  };

  const handleReinfUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('reinf');
    const toastId = toast.loading('Importando base FD-Reinf...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'retencoes_efd_reinf',
      pipelineName: 'Retenções EFD-Reinf (CSV)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const parsed = await parseRetencoesEfdReinfCsv(file);
      await saveRetencoesEfdReinfRows(parsed, file.name);
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: parsed.length,
        rowsWritten: parsed.length,
      });
      void loadDatasetsStatus();
      toast.success(`FD-Reinf importado: ${parsed.length} registro(s) processado(s).`, { id: toastId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar FD-Reinf.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (reinfInputRef.current) reinfInputRef.current.value = '';
    }
  };

  // ----------------------------------------------------
  // Handlers de Importação: Liquidações e Pagamentos
  // ----------------------------------------------------
  const handleDocHabeisImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'documentos_habeis',
      pipelineName: 'Documentos Hábeis (CSV)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    try {
      const count = await transparenciaService.importDocumentosHabeis(data);
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: count,
      });
      void loadDatasetsStatus();
      toast.success(`${count} documento(s) hábil(eis) importado(s) com sucesso.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar documentos hábeis.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  const handleLiquidacoesImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'liquidacoes_sof',
      pipelineName: 'Fonte SOF / Liquidações (CSV)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    try {
      const count = await transparenciaService.importLiquidacoes(data);
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: count,
      });
      void loadDatasetsStatus();
      toast.success(`${count} liquidação(ões) vinculada(s) à Fonte SOF.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar liquidações.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  const handleOrdensBancariasImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'ordens_bancarias',
      pipelineName: 'Ordens Bancárias / Pagos (CSV)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    try {
      const count = await transparenciaService.importOrdensBancarias(data);
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: count,
      });
      void loadDatasetsStatus();
      toast.success(`${count} ordem(ns) bancária(s) processada(s).`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar ordens bancárias.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  const handleSituacoesImport = async (data: Record<string, string>[]) => {
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'situacoes_retencoes',
      pipelineName: 'Situações e Regras de Retenção (CSV)',
      sourceType: 'manual_upload',
      sourceName: 'Upload manual no navegador',
      metadata: { totalRows: data.length },
    });

    try {
      const count = await retencoesService.importSituacoesDocumentosHabeis(data);
      await refreshData();
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: data.length,
        rowsWritten: count,
      });
      void loadDatasetsStatus();
      toast.success(`${count} situação(ões) e regra(s) de retenção importada(s).`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar situações.';
      await dataImportLogsService.recordImportRunFailure(runId, {
        errorMessage: msg,
        rowsDetected: data.length,
      });
      toast.error(msg);
    }
  };

  // ----------------------------------------------------
  // Handlers de Importação: Energia Campus
  // ----------------------------------------------------
  const handleEnergiaUpload = async (file?: File) => {
    if (!file) return;
    setLoadingPipeline('energia');
    const toastId = toast.loading('Importando dados de energia...');
    const runId = await dataImportLogsService.recordImportRunStart({
      pipeline: 'energia_campus',
      pipelineName: 'Consumo de Energia Campus (XLSX)',
      sourceType: 'manual_upload',
      sourceName: file.name,
    });

    try {
      const parsed = await parseEnergiaCampusWorkbook(file);
      await saveEnergiaCampusImport(parsed, file.name);
      await queryClient.invalidateQueries({ queryKey: ['energia-campus'] });
      await dataImportLogsService.recordImportRunSuccess(runId, {
        rowsDetected: parsed.consumo.length,
        rowsWritten: parsed.consumo.length,
      });
      void loadDatasetsStatus();
      toast.success(`Energia importada com sucesso: ${file.name}`, { id: toastId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao importar dados de energia.';
      await dataImportLogsService.recordImportRunFailure(runId, { errorMessage: msg });
      toast.error(msg, { id: toastId });
    } finally {
      setLoadingPipeline(null);
      if (energiaInputRef.current) energiaInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <HeaderSubtitle>
        <span>Administração / Central de Importação e Observabilidade</span>
      </HeaderSubtitle>

      {/* Hidden File Inputs */}
      <input ref={creditoInputRef} type="file" accept=".csv" className="hidden" onChange={(e) => void handleCreditoDisponivelUpload(e.target.files?.[0])} />
      <input ref={empenhosInputRef} type="file" accept=".csv" className="hidden" onChange={(e) => void handleEmpenhosUpload(e.target.files?.[0])} />
      <input ref={rapSaldoInputRef} type="file" accept=".csv" className="hidden" onChange={(e) => void handleRapSaldoUpload(e.target.files?.[0])} />
      <input ref={rapHistoricoInputRef} type="file" accept=".csv" className="hidden" onChange={(e) => void handleRapHistoricoUpload(e.target.files?.[0])} />
      <input ref={financeiroInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => void handleFinanceiroUpload(e.target.files?.[0])} />
      <input ref={lcInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => void handleLcUpload(e.target.files?.[0])} />
      <input ref={reinfInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => void handleReinfUpload(e.target.files?.[0])} />
      <input ref={energiaInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => void handleEnergiaUpload(e.target.files?.[0])} />

      {/* Tabs Navigation: Envio de Arquivos vs. Central de Observabilidade */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-surface-subtle border border-border-default h-11 p-1">
          <TabsTrigger value="envio" className="gap-2 px-5 py-2 text-xs font-semibold">
            <Upload className="h-4 w-4" />
            Envio de Arquivos (Uploads)
          </TabsTrigger>
          <TabsTrigger value="observabilidade" className="gap-2 px-5 py-2 text-xs font-semibold">
            <Activity className="h-4 w-4 text-primary" />
            Central de Observabilidade & Logs
          </TabsTrigger>
        </TabsList>

        {/* ========================================================================= */}
        {/* ABA 1: ENVIO DE ARQUIVOS (HUB DE UPLOADS) */}
        {/* ========================================================================= */}
        <TabsContent value="envio" className="space-y-8 mt-0">
          {/* SEÇÃO 1: ORÇAMENTÁRIO */}
          <SectionPanel
            title="Módulo Orçamentário"
          >
            <div className="space-y-4">
              <SuapPlanSyncCard
                campusUasg={campusUasg}
                onSynced={() => {
                  void refreshData();
                  void loadDatasetsStatus();
                }}
              />

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div className="md:col-span-2 lg:col-span-3"><SuapRdSyncCard campusUasg={campusUasg} onSynced={() => { void refreshData(); }} /></div>
                {/* Card: Descentralizações */}
                <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                  <CardHeader className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <ArrowDownRight className="h-4 w-4 text-primary" />
                        <CardTitle className="text-base">Descentralizações de Crédito</CardTitle>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">CSV</Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Importação principal de Notas de Crédito (NC), histórico e reconciliação automática por dimensão e PI.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs text-text-secondary">
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-text-muted">Status da Base:</span>
                      {getDatasetBadge('descentralizacoes')}
                    </div>
                    <div className="flex items-center gap-1.5 text-text-muted">
                      <Info className="h-3.5 w-3.5" />
                      <span>Colunas: NC, Tipo, Operação, Data, PTRES, PI, ND, Valor</span>
                    </div>
                  </CardContent>
                  <CardFooter className="flex flex-col gap-2 pt-2">
                    <Button
                      type="button"
                      className="w-full gap-2"
                      onClick={() => setIsDescPrincipalOpen(true)}
                    >
                      <Upload className="h-4 w-4" />
                      Importar Descentralizações (CSV)
                    </Button>
                    <div className="grid w-full grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-xs"
                        onClick={() => setIsDescDevolucoesOpen(true)}
                      >
                        Devoluções
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-xs"
                        onClick={() => setIsDescContaOpen(true)}
                      >
                        Conta Contábil
                      </Button>
                    </div>
                  </CardFooter>
                </Card>

                {/* Card: Crédito Disponível */}
                <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                  <CardHeader className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Coins className="h-4 w-4 text-emerald-600" />
                        <CardTitle className="text-base">Crédito Disponível</CardTitle>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">CSV</Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Snapshot detalhado de saldos disponíveis por PTRES, Plano Interno e descrição.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs text-text-secondary">
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-text-muted">Status da Base:</span>
                      {getDatasetBadge('creditos_disponiveis')}
                    </div>
                    <div className="flex items-center gap-1.5 text-text-muted">
                      <Info className="h-3.5 w-3.5" />
                      <span>Atualiza a visão detalhada e o agregado por PTRES</span>
                    </div>
                  </CardContent>
                  <CardFooter className="pt-2">
                    <Button
                      type="button"
                      className="w-full gap-2"
                      disabled={loadingPipeline === 'credito-disponivel'}
                      onClick={() => creditoInputRef.current?.click()}
                    >
                      {loadingPipeline === 'credito-disponivel' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      {loadingPipeline === 'credito-disponivel' ? 'Processando...' : 'Importar Crédito Disponível (CSV)'}
                    </Button>
                  </CardFooter>
                </Card>

                {/* Card: Empenhos SIAFI */}
                <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                  <CardHeader className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Receipt className="h-4 w-4 text-amber-600" />
                        <CardTitle className="text-base">Empenhos SIAFI</CardTitle>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">CSV</Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Relatórios SIAFI do exercício atual e saldos oficiais de Restos a Pagar (RAP).
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs text-text-secondary">
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-text-muted">Status da Base:</span>
                      {getDatasetBadge('empenhos_siafi')}
                    </div>
                    <div className="flex items-center gap-1.5 text-text-muted">
                      <Info className="h-3.5 w-3.5" />
                      <span>Suporta codificação UTF-8, UTF-16 e Latin-1</span>
                    </div>
                  </CardContent>
                  <CardFooter className="flex flex-col gap-2 pt-2">
                    <Button
                      type="button"
                      className="w-full gap-2"
                      disabled={loadingPipeline === 'empenhos-siafi'}
                      onClick={() => empenhosInputRef.current?.click()}
                    >
                      {loadingPipeline === 'empenhos-siafi' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      {loadingPipeline === 'empenhos-siafi' ? 'Processando...' : 'Importar Empenhos SIAFI (CSV)'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-2 text-xs"
                      disabled={loadingPipeline === 'rap-saldo'}
                      onClick={() => rapSaldoInputRef.current?.click()}
                    >
                      <History className="h-3.5 w-3.5 text-amber-600" />
                      Importar Saldo RAP (CSV)
                    </Button>
                  </CardFooter>
                </Card>

                {/* Card: Histórico Anual RAP */}
                <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                  <CardHeader className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-purple-600" />
                        <CardTitle className="text-base">Histórico Anual de RAP</CardTitle>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">CSV</Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Base histórica agregada anual de restos a pagar por UG Executora e item de informação.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs text-text-secondary">
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-text-muted">Status da Base:</span>
                      {getDatasetBadge('rap_historico')}
                    </div>
                    <div className="flex items-center gap-1.5 text-text-muted">
                      <Info className="h-3.5 w-3.5" />
                      <span>Alimenta a evolução anual da aba RAP do Dashboard</span>
                    </div>
                  </CardContent>
                  <CardFooter className="pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full gap-2"
                      disabled={loadingPipeline === 'rap-historico'}
                      onClick={() => rapHistoricoInputRef.current?.click()}
                    >
                      {loadingPipeline === 'rap-historico' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      Importar Histórico RAP (CSV)
                    </Button>
                  </CardFooter>
                </Card>

                {/* Card: Planejamento / Atividades */}
                <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                  <CardHeader className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-blue-600" />
                        <CardTitle className="text-base">Atividades do Planejamento</CardTitle>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">JSON / CSV</Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Importação em lote de atividades orçamentárias planejadas, vinculando código, PI e valor.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs text-text-secondary">
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-text-muted">Status da Base:</span>
                      {getDatasetBadge('atividades_planejamento')}
                    </div>
                    <div className="flex items-center gap-1.5 text-text-muted">
                      <Info className="h-3.5 w-3.5" />
                      <span>Valores planejados por dimensão e componente</span>
                    </div>
                  </CardContent>
                  <CardFooter className="pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full gap-2"
                      onClick={() => setIsAtividadesOpen(true)}
                    >
                      <Upload className="h-4 w-4" />
                      Importar Atividades (JSON/CSV)
                    </Button>
                  </CardFooter>
                </Card>
              </div>
            </div>
          </SectionPanel>

          {/* SEÇÃO 2: FINANCEIRO */}
          <SectionPanel
            title="Módulo Financeiro"
          >
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {/* Card: Financeiro */}
              <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Banknote className="h-4 w-4 text-emerald-600" />
                      <CardTitle className="text-base">Financeiro (Fontes)</CardTitle>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">CSV / XLSX</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Consolidação dos saldos por fonte de recursos e vinculação orçamentária.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-text-secondary">
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-text-muted">Status da Base:</span>
                    {getDatasetBadge('financeiro_fontes')}
                  </div>
                  <div className="flex items-center gap-1.5 text-text-muted">
                    <Info className="h-3.5 w-3.5" />
                    <span>Alimenta a visão de fontes e disponibilidades</span>
                  </div>
                </CardContent>
                <CardFooter className="pt-2">
                  <Button
                    type="button"
                    className="w-full gap-2"
                    disabled={loadingPipeline === 'financeiro'}
                    onClick={() => financeiroInputRef.current?.click()}
                  >
                    {loadingPipeline === 'financeiro' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Importar Financeiro (CSV/XLSX)
                  </Button>
                </CardFooter>
              </Card>

              {/* Card: LC */}
              <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-blue-600" />
                      <CardTitle className="text-base">Lista de Credores (LC)</CardTitle>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">CSV / XLSX</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Cronologia e cadastro de credores, ordens de pagamento e vinculações bancárias.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-text-secondary">
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-text-muted">Status da Base:</span>
                    {getDatasetBadge('lc_credores')}
                  </div>
                  <div className="flex items-center gap-1.5 text-text-muted">
                    <Info className="h-3.5 w-3.5" />
                    <span>Atualiza a ordem cronológica de exigibilidades</span>
                  </div>
                </CardContent>
                <CardFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full gap-2"
                    disabled={loadingPipeline === 'lc'}
                    onClick={() => lcInputRef.current?.click()}
                  >
                    {loadingPipeline === 'lc' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Importar Lista de Credores
                  </Button>
                </CardFooter>
              </Card>

              {/* Card: Retenções EFD-Reinf */}
              <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-rose-600" />
                      <CardTitle className="text-base">Retenções EFD-Reinf</CardTitle>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">CSV</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Auditoria de notas fiscais, retenções tributárias federais e cruzamento com UG pagadora.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-text-secondary">
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-text-muted">Status da Base:</span>
                    {getDatasetBadge('retencoes_efd_reinf')}
                  </div>
                  <div className="flex items-center gap-1.5 text-text-muted">
                    <Info className="h-3.5 w-3.5" />
                    <span>Identifica pendências de prazo e alíquotas retidas</span>
                  </div>
                </CardContent>
                <CardFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full gap-2"
                    disabled={loadingPipeline === 'reinf'}
                    onClick={() => reinfInputRef.current?.click()}
                  >
                    {loadingPipeline === 'reinf' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Importar Base FD-Reinf (CSV)
                  </Button>
                </CardFooter>
              </Card>

              {/* Card: Rastreabilidade de PFs */}
              <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-indigo-600" />
                      <CardTitle className="text-base">Rastreabilidade de PFs</CardTitle>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">XLSX</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Importação combinada de planilhas correlacionadas de Solicitação e Liberação de Recursos (PFs).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-text-secondary">
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-text-muted">Status da Base:</span>
                    {getDatasetBadge('pfs_rastreabilidade')}
                  </div>
                  <div className="flex items-center gap-1.5 text-text-muted">
                    <Info className="h-3.5 w-3.5" />
                    <span>Cruza aprovações, fontes e saldos liberados</span>
                  </div>
                </CardContent>
                <CardFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full gap-2"
                    onClick={() => setIsPFOpen(true)}
                  >
                    <Upload className="h-4 w-4" />
                    Importar Planilhas de PFs (XLSX)
                  </Button>
                </CardFooter>
              </Card>

              {/* Card: Liquidações & Transparência */}
              <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Receipt className="h-4 w-4 text-teal-600" />
                      <CardTitle className="text-base">Liquidações e Pagamentos</CardTitle>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">JSON / CSV</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Documentos Hábeis (DH), vínculo com Fonte SOF, Ordens Bancárias e Situações/Retenções.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-text-secondary">
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-text-muted">Status da Base:</span>
                    {getDatasetBadge('documentos_habeis')}
                  </div>
                  <div className="flex items-center gap-1.5 text-text-muted">
                    <Info className="h-3.5 w-3.5" />
                    <span>Submódulos individuais para atualização do Portal da Transparência</span>
                  </div>
                </CardContent>
                <CardFooter className="grid grid-cols-2 gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => setIsDocHabeisOpen(true)}
                  >
                    Doc. Hábeis
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => setIsLiquidacoesOpen(true)}
                  >
                    Fonte SOF
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => setIsOrdensBancariasOpen(true)}
                  >
                    Ordens Bancárias
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => setIsSituacoesOpen(true)}
                  >
                    Situações
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </SectionPanel>

          {/* SEÇÃO 3: CONTRATOS & GESTÃO */}
          <SectionPanel
            title="Contratos e Gestão Operacional"
          >
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {/* Card: Energia Campus */}
              <Card className="flex flex-col justify-between border-border-default shadow-sm transition-all hover:border-primary/40">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Zap className="h-4 w-4 text-amber-500" />
                      <CardTitle className="text-base">Energia Campus</CardTitle>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">XLSX</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Importação da planilha oficial `Levantamento de Consumo - COSERN.xlsx` (COSERN, Mercatto, Solar).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-text-secondary">
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-text-muted">Status da Base:</span>
                    {getDatasetBadge('energia_campus')}
                  </div>
                  <div className="flex items-center gap-1.5 text-text-muted">
                    <Info className="h-3.5 w-3.5" />
                    <span>Consome abas de Consumo, Previsão, UFVs e Execução</span>
                  </div>
                </CardContent>
                <CardFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full gap-2"
                    disabled={loadingPipeline === 'energia'}
                    onClick={() => energiaInputRef.current?.click()}
                  >
                    {loadingPipeline === 'energia' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Importar Consumo de Energia (XLSX)
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </SectionPanel>
        </TabsContent>

        {/* ========================================================================= */}
        {/* ABA 2: CENTRAL DE OBSERVABILIDADE & LOGS */}
        {/* ========================================================================= */}
        <TabsContent value="observabilidade" className="mt-0">
          <ObservabilityCenter />
        </TabsContent>
      </Tabs>

      {/* ========================================================================= */}
      {/* DIALOGS INTEGRADOS */}
      {/* ========================================================================= */}
      <JsonImportDialog
        open={isDescPrincipalOpen}
        onOpenChange={setIsDescPrincipalOpen}
        onImport={handleDescPrincipalImport}
        title="Importar Descentralizações (CSV Principal)"
        expectedFields={[
          'NC',
          'NC Célula - Tipo',
          'NC - Operacao (Tipo)',
          'NC Item - Favorecido',
          'NC - Dia Emissão',
          'NC - Descrição',
          'NC Célula - PTRES',
          'NC Célula - Natureza Despesa',
          'NC Célula - Plano Interno',
          'NC Célula - Valor',
        ]}
        acceptCsv={true}
      />

      <JsonImportDialog
        open={isDescDevolucoesOpen}
        onOpenChange={setIsDescDevolucoesOpen}
        onImport={handleDescDevolucoesImport}
        title="Importar Devoluções de Descentralização"
        expectedFields={[
          'NC - Dia Emissão',
          'NC - Descrição',
          'NC Célula - PTRES',
          'NC Célula - Natureza Despesa',
          'NC Célula - Plano Interno',
          'NC Célula - Valor',
        ]}
        acceptCsv={true}
      />

      <JsonImportDialog
        open={isDescContaOpen}
        onOpenChange={setIsDescContaOpen}
        onImport={handleDescContaImport}
        title="Importar Conta Contábil de Descentralizações"
        expectedFields={['PTRES', 'Métrica', 'Valor']}
        acceptCsv={true}
      />

      <JsonImportDialog
        open={isAtividadesOpen}
        onOpenChange={setIsAtividadesOpen}
        onImport={handleAtividadesImport}
        title="Importar Atividades do Planejamento"
        expectedFields={['codigo', 'descricao', 'dimensao', 'naturezaDespesa', 'planoInterno', 'valorPlanejado']}
        acceptCsv={true}
      />

      <PFImportDialog
        isOpen={isPFOpen}
        onClose={() => setIsPFOpen(false)}
        onImportSuccess={() => {
          void refreshData();
          void loadDatasetsStatus();
        }}
      />

      <JsonImportDialog
        open={isDocHabeisOpen}
        onOpenChange={setIsDocHabeisOpen}
        onImport={handleDocHabeisImport}
        title="Importar Documentos Hábeis"
        expectedFields={['documento_habil', 'dh_processo', 'dh_estado', 'dh_valor_doc_origem']}
        recommendedFilename="8 - Documentos Hábeis.csv"
        acceptCsv={true}
      />

      <JsonImportDialog
        open={isLiquidacoesOpen}
        onOpenChange={setIsLiquidacoesOpen}
        onImport={handleLiquidacoesImport}
        title="Importar Fonte SOF / Liquidações"
        expectedFields={['documento_origem', 'ne_ccor', 'fonte_sof']}
        recommendedFilename="9 - Liquidações.csv"
        acceptCsv={true}
      />

      <JsonImportDialog
        open={isOrdensBancariasOpen}
        onOpenChange={setIsOrdensBancariasOpen}
        onImport={handleOrdensBancariasImport}
        title="Importar Ordens Bancárias / Pagos"
        expectedFields={['documento', 'documento_origem', 'despesas_pagas', 'restos_a_pagar_pagos']}
        recommendedFilename="12 - Ordens Bancárias (5).csv"
        acceptCsv={true}
      />

      <JsonImportDialog
        open={isSituacoesOpen}
        onOpenChange={setIsSituacoesOpen}
        onImport={handleSituacoesImport}
        title="Importar Situações (Despesas/Retenções)"
        expectedFields={['documento_habil', 'dh_situacao', 'dh_valor_doc_origem']}
        recommendedFilename="21 -Retenções por NP.csv"
        acceptCsv={true}
        csvSeparator="\t"
      />
    </div>
  );
}
