import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CloudDownload, KeyRound, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatFailedPlanUnit } from '@/lib/suapPlanBatch';
import { suapPlanSyncService, type SuapPlanSyncBatchStatus, type SuapPlanSyncFailedUnit, type SuapPlanSyncStatus, type SuapPlanSyncResult } from '@/services/suapPlanSyncService';

type Props = { onSynced: () => void; campusUasg?: string };

function statusLabel(status: SuapPlanSyncStatus['status'] | null) {
  if (status === 'running') return 'Sincronizando...';
  if (status === 'preview') return 'Conferência pendente';
  if (status === 'success') return 'Sincronizado';
  if (status === 'partial') return 'Sincronização parcial';
  if (status === 'failed') return 'Falha na sincronização';
  if (status === 'reauth_required') return 'Conecte-se ao SUAP';
  return 'Aguardando conexão';
}

function syncResultMessage(result: SuapPlanSyncResult) {
  if (result.status === 'running') {
    return `Sincronização em andamento: ${result.completedCount ?? 0}/${result.requestedCount ?? 44} unidades processadas.`;
  }
  if (result.status === 'preview') {
    return `${result.sourceCount ?? 0} atividades encontradas. ${result.inserted ?? 0} novas, ${result.updated ?? 0} atualizações e ${result.archived ?? 0} serão arquivadas.`;
  }
  if (result.status === 'success') return 'Dados do SUAP aplicados ao planejamento Campus.';
  if (result.status === 'partial') {
    const failed = result.failedCount ?? result.failedUnits?.length ?? result.units?.filter((unit) => unit.status === 'failed').length ?? 0;
    return `Sincronização concluída parcialmente. ${failed} unidade(s) falharam; os demais resultados foram preservados.`;
  }
  if (result.status === 'failed') return 'Nenhuma unidade foi sincronizada.';
  if (result.status === 'already_running') return 'Já existe uma sincronização em andamento.';
  return result.error ?? 'É necessário conectar-se ao SUAP.';
}

export function SuapPlanSyncCard({ onSynced, campusUasg = '158366' }: Props) {
  const [status, setStatus] = useState<SuapPlanSyncStatus | null>(null);
  const [batch, setBatch] = useState<SuapPlanSyncBatchStatus | null>(null);
  const [failedUnits, setFailedUnits] = useState<SuapPlanSyncFailedUnit[]>([]);
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [authMode, setAuthMode] = useState<'credentials' | 'cookie'>('credentials');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [showConnection, setShowConnection] = useState(false);
  // A página pai recria `onSynced` a cada renderização. Guardar a versão mais
  // recente numa ref evita que a sincronização automática seja refeita a cada
  // redesenho (o que gerava dezenas de chamadas com a sessão SUAP expirada).
  const onSyncedRef = useRef(onSynced);
  const autoSyncedCampusRef = useRef<string | null>(null);
  useEffect(() => {
    onSyncedRef.current = onSynced;
  }, [onSynced]);

  const refreshStatus = useCallback(async () => {
    try {
      const response = await suapPlanSyncService.status();
      setStatus(response.run);
      setBatch(response.batch);
      setFailedUnits(response.batch?.failedUnits ?? []);
      if (response.run?.status === 'success') setMessage('Última execução concluída com sucesso.');
    } catch {
      // A consulta de status não deve impedir a tabela de abrir.
    }
  }, []);

  const runSync = useCallback(async () => {
    setIsBusy(true);
    setStatus((previous) => previous ? { ...previous, status: 'running' } : null);
    try {
      const result = await suapPlanSyncService.sync(undefined, campusUasg);
      setMessage(syncResultMessage(result));
      if (result.status === 'preview') {
        setStatus((previous) => previous ? { ...previous, status: 'preview', id: result.runId ?? previous.id } : null);
      } else if (result.status === 'success') {
        setStatus((previous) => previous ? { ...previous, status: 'success' } : null);
        onSyncedRef.current();
      } else if (result.status === 'reauth_required') {
        setShowConnection(true);
      }
      await refreshStatus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha na sincronização.');
      setShowConnection(true);
    } finally {
      setIsBusy(false);
    }
  }, [campusUasg, refreshStatus]);

  const runSyncAll = useCallback(async () => {
    setIsBusy(true);
    setBatch((previous) => previous ? { ...previous, status: 'running' } : null);
    try {
      let result = await suapPlanSyncService.syncAll();
      while (result.status === 'running' && result.batchId) {
        setMessage(syncResultMessage(result));
        await new Promise((resolve) => setTimeout(resolve, 100));
        result = await suapPlanSyncService.syncAll(undefined, result.batchId);
      }
      setFailedUnits(result.failedUnits ?? []);
      setMessage(syncResultMessage(result));
      await refreshStatus();
      if (result.status === 'success') onSyncedRef.current();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha na sincronização de todas as unidades.');
    } finally {
      setIsBusy(false);
    }
  }, [refreshStatus]);

  const runRetryFailed = useCallback(async () => {
    if (!batch?.id) return;
    setIsBusy(true);
    try {
      let remaining: string[] | undefined = failedUnits.map((unit) => unit.suapUnitCode).filter(Boolean);
      if (!remaining.length) remaining = undefined;
      let result = await suapPlanSyncService.retryFailed(batch.id, remaining);
      while (Array.isArray(result.remainingRetryUnits) && result.remainingRetryUnits.length > 0) {
        setMessage(`Refazendo unidades com falha (${result.remainingRetryUnits.length} restante(s))...`);
        await new Promise((resolve) => setTimeout(resolve, 100));
        result = await suapPlanSyncService.retryFailed(batch.id, result.remainingRetryUnits);
      }
      setFailedUnits(result.failedUnits ?? []);
      setMessage(syncResultMessage(result));
      await refreshStatus();
      if (result.status === 'success') onSyncedRef.current();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao refazer as unidades com erro.');
    } finally {
      setIsBusy(false);
    }
  }, [batch?.id, failedUnits, refreshStatus]);

  useEffect(() => {
    const receiveExtensionRequest = (event: MessageEvent) => {
      const payload = event.data?.payload;
      if (event.origin !== window.location.origin || event.source !== window ||
          event.data?.source !== 'siages-suap-extension' ||
          event.data?.type !== 'siages:suap-plan-sync-request' ||
          ![1, 2].includes(event.data?.version) || payload?.planId !== 8) return;
      void (payload?.scope === 'all' ? runSyncAll() : runSync());
    };
    window.addEventListener('message', receiveExtensionRequest);
    return () => window.removeEventListener('message', receiveExtensionRequest);
  }, [runSync, runSyncAll]);

  useEffect(() => {
    // Sincroniza sozinho uma única vez ao abrir (ou ao trocar de campus).
    if (autoSyncedCampusRef.current === campusUasg) return;
    autoSyncedCampusRef.current = campusUasg;
    void refreshStatus().then(() => runSync());
  }, [campusUasg, refreshStatus, runSync]);

  const connect = async () => {
    if (!username.trim() || !password) return;
    setIsBusy(true);
    try {
      if (authMode === 'credentials') {
        await suapPlanSyncService.connect(username.trim(), password);
        setPassword('');
      } else {
        await suapPlanSyncService.connectCookie(sessionId.trim());
        setSessionId('');
      }
      setShowConnection(false);
      setMessage('Conexão SUAP validada. Iniciando conferência...');
      await runSync();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível conectar ao SUAP.');
    } finally {
      setIsBusy(false);
    }
  };

  const applyPreview = async () => {
    if (!status?.id) return;
    setIsBusy(true);
    try {
      const result = await suapPlanSyncService.apply(status.id);
      setMessage(syncResultMessage(result));
      setStatus((previous) => previous ? { ...previous, status: 'success' } : null);
      onSynced();
      await refreshStatus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível aplicar a conferência.');
    } finally {
      setIsBusy(false);
    }
  };

  const applyBatchPreview = async () => {
    if (!batch?.id) return;
    setIsBusy(true);
    try {
      const result = await suapPlanSyncService.applyBatch(batch.id);
      setMessage(syncResultMessage(result));
      setBatch((previous) => previous ? { ...previous, status: result.status === 'partial' ? 'partial' : 'success' } : null);
      onSynced();
      await refreshStatus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível aplicar a conferência em lote.');
    } finally {
      setIsBusy(false);
    }
  };

  const isPreview = status?.status === 'preview';
  const isBatchPreview = batch?.status === 'preview' || (batch?.status === 'partial' && (batch.preview_count ?? 0) > 0);
  const failedCount = batch?.failed_count ?? failedUnits.length;
  const hasFailedUnits = Boolean(batch?.id && (failedCount > 0 || failedUnits.length > 0));
  const needsConnection = showConnection || status?.status === 'reauth_required' || (!status && Boolean(message));

  return (
    <Card className="border-border-default/60 bg-surface-card shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          <CloudDownload className="h-4 w-4 text-primary" />
          <CardTitle className="text-sm font-bold">Sincronização SUAP — Campus</CardTitle>
        </div>
        <Badge variant="outline" className="gap-1 text-[10px] uppercase tracking-wide">
          {status?.status === 'running' ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
          {statusLabel(status?.status ?? null)}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-3 pt-0 text-xs text-muted-foreground">
        <p>{message || 'Os dados atuais permanecem visíveis enquanto o Plano 8 é consultado em segundo plano.'}</p>

        {hasFailedUnits ? (
          <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                {failedCount === 1
                  ? '1 unidade falhou no último lote:'
                  : `${failedCount} unidades falharam no último lote:`}
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => void runRetryFailed()} disabled={isBusy}>
                <RefreshCw className={`mr-1 h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                {failedCount === 1 ? 'Refazer 1 unidade que falhou' : `Refazer ${failedCount} unidades que falharam`}
              </Button>
            </div>
            {failedUnits.length > 0 ? (
              <ul className="list-disc space-y-1 pl-4 text-[11px]">
                {failedUnits.map((unit) => (
                  <li key={unit.suapUnitCode}>{formatFailedPlanUnit(unit)}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {isPreview || isBatchPreview ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span className="flex-1">Revise a conferência antes de aplicar o espelho do SUAP.</span>
            <Button type="button" size="sm" onClick={() => void (isBatchPreview ? applyBatchPreview() : applyPreview())} disabled={isBusy}>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Aplicar conferência
            </Button>
          </div>
        ) : null}

        {needsConnection ? (
          <div className="space-y-2 rounded-md border border-border-default/60 bg-background p-3">
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={authMode === 'credentials' ? 'secondary' : 'ghost'} onClick={() => setAuthMode('credentials')}>Matrícula e senha</Button>
              <Button type="button" size="sm" variant={authMode === 'cookie' ? 'secondary' : 'ghost'} onClick={() => setAuthMode('cookie')}>Cookie sessionid</Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              {authMode === 'credentials' ? <>
                <Input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Matrícula SUAP" autoComplete="username" />
                <Input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Senha SUAP" type="password" autoComplete="current-password" />
              </> : <Input className="sm:col-span-2" value={sessionId} onChange={(event) => setSessionId(event.target.value)} placeholder="Valor do cookie sessionid" autoComplete="off" />}
              <Button type="button" onClick={() => void connect()} disabled={isBusy || (authMode === 'credentials' ? !username.trim() || !password : !sessionId.trim())}>
                <KeyRound className="mr-1 h-3.5 w-3.5" /> Conectar
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void runSync()} disabled={isBusy}>
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} /> Sincronizar agora
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => void runSyncAll()} disabled={isBusy}>
            <CloudDownload className={`mr-1 h-3.5 w-3.5 ${isBusy ? 'animate-pulse' : ''}`} /> Sincronizar todas as unidades
          </Button>
          {!needsConnection && status?.status !== 'success' ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowConnection(true)}>
              Conectar ao SUAP
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}






