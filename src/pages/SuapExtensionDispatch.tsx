import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { AlertCircle, FileCheck2, FileSignature, FileText, Loader2, ScrollText, X } from 'lucide-react';

import { GeradorPorPregao, type TipoDocumentoPregao } from '@/components/suap/GeradorPorPregao';
import { ListaVerificacaoPainel } from '@/components/suap/ListaVerificacaoPainel';
import { SuapDocumentGeneratorDialog } from '@/components/suap/SuapDocumentGeneratorDialog';
import { Button } from '@/components/ui/button';
import { ExtensionAuthOverlay, useAuth } from '@/contexts/AuthContext';
import { DataProvider } from '@/contexts/DataContext';
import type { DespachoModelo } from '@/lib/despachoModelo';
import { authenticateExtensionAccessToken, setExtensionAccessToken } from '@/lib/extensionSupabase';
import { getIfrnCampus } from '@/lib/ifrnCampuses';
import {
  getSuapExtensionProcessContext,
  SUAP_EXTENSION_DISPATCH_CLOSE_MESSAGE,
  SUAP_EXTENSION_DISPATCH_READY_MESSAGE,
  SUAP_EXTENSION_ORIGIN,
  type SuapExtensionProcessContext,
} from '@/lib/suapExtensionDispatch';
import { createDispatchQueue, createStandaloneDispatchQueue, isAiAssistedDispatch, type DispatchQueueState } from '@/lib/suapDispatchGeneration';
import { suapProcessosService } from '@/services/suapProcessos';
import { fetchUserCampus, type UserCampus } from '@/services/userCampus';
import type { SuapProcesso } from '@/types';

type TipoDocumento = 'despacho' | 'lista' | TipoDocumentoPregao;

const DOCUMENTOS = [
  { tipo: 'despacho', titulo: 'Despacho de liquidação', texto: 'Com os dados do processo ou preenchimento manual', Icone: FileText },
  { tipo: 'ata', titulo: 'Ata de registro de preços', texto: 'Modelo da AGU, com os dados do pregão', Icone: ScrollText },
  { tipo: 'contrato', titulo: 'Minuta de contrato', texto: 'Modelos da AGU ou seus, com os dados do pregão', Icone: FileSignature },
  { tipo: 'lista', titulo: 'Lista de verificação (IA)', texto: 'Modelo da AGU: a IA localiza os documentos deste processo', Icone: FileCheck2 },
] as const;

type DispatchState = {
  processo: SuapProcesso | null;
  queue: DispatchQueueState;
};

type AuthState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'authenticated'; mode: 'web'; userId: string; campus: UserCampus }
  | { status: 'authenticated'; mode: 'extension'; user: User; userId: string; campus: UserCampus; client: SupabaseClient }
  | { status: 'unauthenticated'; message: string };

function postMessageToSuapParent(message: unknown) {
  try {
    window.parent.postMessage(message, SUAP_EXTENSION_ORIGIN);
  } catch {
    // Em testes ou acesso direto, a janela pai pode nao ser o SUAP.
  }
}

export default function SuapExtensionDispatch() {
  const { user, userCampus, isLoading: isAuthLoading } = useAuth();
  const webUserId = user?.id ?? null;
  const webCampusRef = useRef(userCampus);
  webCampusRef.current = userCampus;

  const [context, setContext] = useState<SuapExtensionProcessContext | null>(null);
  const [authState, setAuthState] = useState<AuthState>({ status: 'idle' });
  const [dispatch, setDispatch] = useState<DispatchState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [escolha, setEscolha] = useState<TipoDocumento | 'escolher' | null>(null);

  const effectiveCampus = authState.status === 'authenticated' ? authState.campus : userCampus;
  // Campus vinculado à conta + textos personalizados no popup da extensão.
  const campusNome = effectiveCampus?.nome;
  const despachoModelo = useMemo<DespachoModelo>(
    () => ({ ...(campusNome ? { campus: campusNome } : {}), ...context?.despachoModelo }),
    [campusNome, context?.despachoModelo],
  );

  // Limpa o token efêmero em memória ao encerrar o iframe.
  useEffect(() => () => setExtensionAccessToken(null), []);

  useEffect(() => {
    let readyAttempts = 0;
    let readyInterval: ReturnType<typeof setInterval> | null = null;

    const stopReadySignal = () => {
      if (!readyInterval) return;
      clearInterval(readyInterval);
      readyInterval = null;
    };

    const announceReady = () => {
      readyAttempts += 1;
      postMessageToSuapParent(SUAP_EXTENSION_DISPATCH_READY_MESSAGE);
      if (readyAttempts >= 20) stopReadySignal();
    };

    const receiveContext = (event: MessageEvent) => {
      const nextContext = getSuapExtensionProcessContext(event, window.parent);
      if (!nextContext) return;
      stopReadySignal();
      setContext((current) => {
        if (current && current.suapId !== nextContext.suapId) setError(null);
        return nextContext;
      });
    };

    window.addEventListener('message', receiveContext);
    announceReady();
    readyInterval = setInterval(announceReady, 500);

    return () => {
      stopReadySignal();
      window.removeEventListener('message', receiveContext);
    };
  }, []);

  const hasContext = Boolean(context);
  const extensionToken = context?.extensionSession?.accessToken ?? null;
  const extensionCampusUasg = context?.extensionSession?.campusUasg ?? null;

  useEffect(() => {
    if (!hasContext) return;

    if (webUserId) {
      setExtensionAccessToken(null);
      setAuthState({ status: 'authenticated', mode: 'web', userId: webUserId, campus: webCampusRef.current });
      return;
    }

    if (extensionToken) {
      let active = true;
      setAuthState({ status: 'checking' });

      void authenticateExtensionAccessToken(extensionToken)
        .then(async ({ client, user: extUser }) => {
          if (!active) return;
          setExtensionAccessToken(extensionToken);
          const campus =
            getIfrnCampus(extensionCampusUasg) ??
            (await fetchUserCampus(extUser.id).catch(() => webCampusRef.current)) ??
            webCampusRef.current;
          if (!active) return;
          setAuthState({ status: 'authenticated', mode: 'extension', user: extUser, userId: extUser.id, campus, client });
        })
        .catch(() => {
          if (!active) return;
          setExtensionAccessToken(null);
          setAuthState({
            status: 'unauthenticated',
            message: 'A sessão da extensão expirou ou não pôde ser validada. Entre novamente no SIAGES pela extensão e tente de novo.',
          });
        });

      return () => {
        active = false;
      };
    }

    if (isAuthLoading) {
      setAuthState({ status: 'checking' });
      return;
    }

    setExtensionAccessToken(null);
    setAuthState({
      status: 'unauthenticated',
      message: 'Entre no SIAGES pela extensão (no painel do processo ou no ícone do SIAGES no navegador) para gerar documentos.',
    });
  }, [extensionCampusUasg, extensionToken, hasContext, isAuthLoading, webUserId]);

  const suapId = context?.suapId ?? null;
  const processNumber = context?.processNumber || '';
  const authenticatedUserId = authState.status === 'authenticated' ? authState.userId : null;
  const extensionClient = authState.status === 'authenticated' && authState.mode === 'extension' ? authState.client : null;

  useEffect(() => {
    if (!suapId || !authenticatedUserId) return;

    let active = true;
    setDispatch(null);
    setError(null);

    const request = extensionClient
      ? suapProcessosService.getBySuapId(suapId, extensionClient)
      : suapProcessosService.getBySuapId(suapId);

    void request
      .then((processo) => {
        if (!active) return;
        setDispatch({
          processo,
          queue: processo
            ? createDispatchQueue([processo])
            : createStandaloneDispatchQueue({ processo: processNumber }),
        });
      })
      .catch(() => {
        if (active) setError('Não foi possível consultar este processo no espelho SUAP. Tente novamente.');
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId, extensionClient, processNumber, suapId]);

  const fechar = () => postMessageToSuapParent(SUAP_EXTENSION_DISPATCH_CLOSE_MESSAGE);

  if (!context) return <EmbeddedStatus message="Aguardando o contexto do processo SUAP..." />;
  if (authState.status === 'unauthenticated') return <UnauthenticatedStatus message={authState.message} onClose={fechar} />;
  if (authState.status !== 'authenticated') return <EmbeddedStatus message="Validando a sessão da extensão..." />;

  // Etapa de fluxo ou processo já extraído pela IA: é liquidação, então abre direto no despacho.
  const tipo = escolha ?? (context.despachoAcao || (dispatch?.processo && isAiAssistedDispatch(dispatch.processo)) ? 'despacho' : 'escolher');

  const content = (
    <>
      {tipo === 'ata' || tipo === 'contrato' ? (
        <GeradorPorPregao
          tipo={tipo}
          processo={context.processNumber || dispatch?.processo?.numProcesso || ''}
          uasgInicial={effectiveCampus?.codigo}
          onVoltar={() => setEscolha('escolher')}
          onFechar={fechar}
        />
      ) : tipo === 'lista' ? (
        <ListaVerificacaoPainel
          suapId={context.suapId}
          processo={context.processNumber || dispatch?.processo?.numProcesso || ''}
          campusNome={campusNome}
          onVoltar={() => setEscolha('escolher')}
          onFechar={fechar}
        />
      ) : tipo === 'escolher' && (dispatch || error) ? (
        <main className="flex h-screen flex-col bg-surface-card font-ui">
          <header className="flex items-center justify-between border-b border-border px-5 py-4">
            <h1 className="text-lg font-semibold text-text-primary">Gerar documento</h1>
            <Button type="button" variant="ghost" size="icon" aria-label="Fechar" onClick={fechar}><X className="h-4 w-4" /></Button>
          </header>
          <div className="mx-auto grid w-full max-w-3xl gap-3 px-5 py-8 sm:grid-cols-2">
            {DOCUMENTOS.map(({ tipo: opcao, titulo, texto, Icone }) => (
              <button key={opcao} type="button" onClick={() => setEscolha(opcao)} className="rounded-lg border border-border p-4 text-left hover:border-primary hover:bg-primary/5">
                <Icone className="h-5 w-5 text-primary" aria-hidden="true" />
                <span className="mt-3 block text-sm font-semibold text-text-primary">{titulo}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{texto}</span>
              </button>
            ))}
          </div>
        </main>
      ) : error ? (
        <EmbeddedStatus message={error} />
      ) : !dispatch ? (
        <EmbeddedStatus message="Preparando o documento..." />
      ) : (
        <SuapDocumentGeneratorDialog
          open
          onOpenChange={(open) => {
            if (!open) fechar();
          }}
          processos={dispatch.processo ? [dispatch.processo] : []}
          queue={dispatch.queue}
          onQueueChange={(queue) => setDispatch((current) => current ? { ...current, queue } : current)}
          despachoModelo={despachoModelo}
          acao={context.despachoAcao}
          onTrocarDocumento={context.despachoAcao ? undefined : () => setEscolha('escolher')}
        />
      )}
    </>
  );

  return <DispatchRuntimeShell authState={authState}>{content}</DispatchRuntimeShell>;
}

function DispatchRuntimeShell({
  authState,
  children,
}: {
  authState: Extract<AuthState, { status: 'authenticated' }>;
  children: ReactNode;
}) {
  if (authState.mode === 'extension') {
    return (
      <ExtensionAuthOverlay user={authState.user} campus={authState.campus}>
        <DataProvider>{children}</DataProvider>
      </ExtensionAuthOverlay>
    );
  }
  return <DataProvider>{children}</DataProvider>;
}

function EmbeddedStatus({ message }: { message: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950/10 p-6 font-ui">
      <div className="flex max-w-sm items-center gap-3 rounded-xl bg-white px-5 py-4 text-sm text-slate-700 shadow-xl">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-emerald-600" />
        <span>{message}</span>
      </div>
    </main>
  );
}

function UnauthenticatedStatus({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-card p-6 font-ui">
      <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6 text-center shadow-lg">
        <AlertCircle className="mx-auto h-8 w-8 text-amber-500" aria-hidden="true" />
        <div className="space-y-1">
          <h1 className="text-base font-semibold text-text-primary">Sessão do SIAGES necessária</h1>
          <p className="text-sm text-muted-foreground">{message}</p>
        </div>
        <Button type="button" variant="outline" onClick={onClose}>Fechar</Button>
      </div>
    </main>
  );
}