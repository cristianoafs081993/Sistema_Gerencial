import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { AlertCircle, FileCheck2, FileSignature, FileText, Loader2, ScrollText, X } from 'lucide-react';

import { GeradorPorPregao, type TipoDocumentoPregao } from '@/components/suap/GeradorPorPregao';
import { ListaVerificacaoPainel } from '@/components/suap/ListaVerificacaoPainel';
import { SuapDocumentGeneratorDialog } from '@/components/suap/SuapDocumentGeneratorDialog';
import { Button } from '@/components/ui/button';
import { ExtensionAuthOverlay, useAuth } from '@/contexts/AuthContext';
import { DataProvider } from '@/contexts/DataContext';
import type { DespachoCustomModelo, DespachoEditableTemplate, DespachoFinalidadeModelo, DespachoModelo } from '@/lib/despachoModelo';
import { authenticateExtensionAccessToken, setExtensionAccessToken } from '@/lib/extensionSupabase';
import { getIfrnCampus } from '@/lib/ifrnCampuses';
import {
  getSuapExtensionDispatchModelResult,
  getSuapExtensionDispatchThemeUpdate,
  getSuapExtensionProcessContext,
  SUAP_EXTENSION_DISPATCH_CLOSE_MESSAGE,
  SUAP_EXTENSION_DISPATCH_MODEL_SAVE_TYPE,
  SUAP_EXTENSION_DISPATCH_READY_MESSAGE,
  SUAP_EXTENSION_DISPATCH_RESIZE_TYPE,
  SUAP_EXTENSION_ORIGIN,
  type SuapExtensionDispatchModelResult,
  type SuapExtensionDispatchModelSavePayload,
  type SuapExtensionProcessContext,
  type SuapExtensionTheme,
} from '@/lib/suapExtensionDispatch';
import { applySuapThemeToDocument, parseSuapThemeModeFromSearch } from '@/lib/suapExtensionTheme';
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

function requestExtensionModelSave(payload: SuapExtensionDispatchModelSavePayload): Promise<SuapExtensionDispatchModelResult> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
    const onMessage = (event: MessageEvent) => {
      const result = getSuapExtensionDispatchModelResult(event, window.parent, payload.requestId);
      if (!result) return;
      cleanup();
      if (!result.ok) reject(new Error(result.error || 'Não foi possível salvar o modelo na extensão.'));
      else resolve(result);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('A extensão não respondeu ao salvar o modelo. Atualize a extensão para a versão 1.9.173 e recarregue o SUAP.'));
    }, 8000);
    window.addEventListener('message', onMessage);
    postMessageToSuapParent({
      source: 'siages',
      type: SUAP_EXTENSION_DISPATCH_MODEL_SAVE_TYPE,
      version: 1,
      payload,
    });
  });
}

export default function SuapExtensionDispatch() {
  const { user, userCampus, isLoading: isAuthLoading } = useAuth();
  const webUserId = user?.id ?? null;
  const webCampusRef = useRef(userCampus);
  webCampusRef.current = userCampus;

  const [context, setContext] = useState<SuapExtensionProcessContext | null>(null);
  const [savedDespachoModelo, setSavedDespachoModelo] = useState<Omit<DespachoModelo, 'campus'> | undefined>(undefined);
  const [customModels, setCustomModels] = useState<DespachoCustomModelo[]>([]);
  const [suapTheme, setSuapTheme] = useState<SuapExtensionTheme | null>(() => {
    const initialMode = parseSuapThemeModeFromSearch(window.location.search);
    return initialMode ? { mode: initialMode } : null;
  });
  const [authState, setAuthState] = useState<AuthState>({ status: 'idle' });
  const [dispatch, setDispatch] = useState<DispatchState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [escolha, setEscolha] = useState<TipoDocumento | 'escolher' | null>(null);

  const effectiveCampus = authState.status === 'authenticated' ? authState.campus : userCampus;
  // Campus vinculado à conta + textos personalizados no popup da extensão ou editados nesta tela.
  const campusNome = effectiveCampus?.nome;
  const despachoModelo = useMemo<DespachoModelo>(
    () => ({ ...(campusNome ? { campus: campusNome } : {}), ...(savedDespachoModelo ?? context?.despachoModelo) }),
    [campusNome, context?.despachoModelo, savedDespachoModelo],
  );

  // Limpa o token efêmero em memória ao encerrar o iframe.
  useEffect(() => () => setExtensionAccessToken(null), []);

  // Harmoniza o iframe com o tema visual ativo no SUAP (claro, escuro ou alto contraste).
  useEffect(() => applySuapThemeToDocument(suapTheme), [suapTheme]);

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
      const themeUpdate = getSuapExtensionDispatchThemeUpdate(event, window.parent);
      if (themeUpdate) {
        setSuapTheme(themeUpdate);
        return;
      }
      const nextContext = getSuapExtensionProcessContext(event, window.parent);
      if (!nextContext) return;
      stopReadySignal();
      if (nextContext.suapTheme) setSuapTheme(nextContext.suapTheme);
      setSavedDespachoModelo(nextContext.despachoModelo);
      setCustomModels(nextContext.despachoCustomModelos ?? []);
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
  const nextRequestId = () => `mdl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const handleSaveBuiltInModel = async (finalidade: DespachoFinalidadeModelo, template: DespachoEditableTemplate) => {
    const result = await requestExtensionModelSave({ requestId: nextRequestId(), action: 'save-builtin', finalidade, template });
    setSavedDespachoModelo(result.despachoModelo);
    if (result.customModels) setCustomModels(result.customModels);
    return { ...(campusNome ? { campus: campusNome } : {}), ...result.despachoModelo };
  };

  const handleRestoreBuiltInModel = async (finalidade: DespachoFinalidadeModelo) => {
    const result = await requestExtensionModelSave({ requestId: nextRequestId(), action: 'restore-builtin', finalidade });
    setSavedDespachoModelo(result.despachoModelo);
    if (result.customModels) setCustomModels(result.customModels);
    return { ...(campusNome ? { campus: campusNome } : {}), ...result.despachoModelo };
  };

  const handleSaveCustomModel = async (model: Omit<DespachoCustomModelo, 'id'> & { id?: string }) => {
    const result = await requestExtensionModelSave({ requestId: nextRequestId(), action: 'save-custom', model });
    if (result.customModels) setCustomModels(result.customModels);
    if (!result.savedModel) throw new Error('A extensão não retornou o modelo salvo.');
    return result.savedModel;
  };

  const handleDeleteCustomModel = async (id: string) => {
    const result = await requestExtensionModelSave({ requestId: nextRequestId(), action: 'delete-custom', id });
    if (result.customModels) setCustomModels(result.customModels);
  };

  // Etapa de fluxo ou processo já extraído pela IA: é liquidação, então abre direto no despacho.
  const tipo = escolha ?? (context?.despachoAcao || (dispatch?.processo && isAiAssistedDispatch(dispatch.processo)) ? 'despacho' : 'escolher');
  const modalSize: 'compact' | 'full' =
    context &&
    authState.status === 'authenticated' &&
    (tipo === 'ata' || tipo === 'contrato' || tipo === 'lista' || (tipo === 'despacho' && Boolean(dispatch)))
      ? 'full'
      : 'compact';

  const compactRef = useRef<HTMLDivElement | null>(null);
  const [compactHeight, setCompactHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (modalSize !== 'compact') {
      setCompactHeight(undefined);
      return;
    }
    const el = compactRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.ceil(el.scrollHeight);
      if (next > 0) setCompactHeight(next);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [modalSize, context, authState.status, dispatch, error, tipo]);

  useEffect(() => {
    postMessageToSuapParent({
      source: 'siages',
      type: SUAP_EXTENSION_DISPATCH_RESIZE_TYPE,
      version: 1,
      payload: modalSize === 'compact' && compactHeight ? { size: modalSize, height: compactHeight } : { size: modalSize },
    });
  }, [compactHeight, modalSize]);

  if (!context) return <EmbeddedStatus message="Aguardando o contexto do processo SUAP..." />;
  if (authState.status === 'unauthenticated') return <UnauthenticatedStatus message={authState.message} onClose={fechar} />;
  if (authState.status !== 'authenticated') return <EmbeddedStatus message="Validando a sessão da extensão..." />;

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
        <main className="min-h-screen bg-surface-card text-text-primary font-ui">
          <div ref={compactRef} className="flex flex-col">
            <header className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h1 className="text-base font-semibold text-text-primary">Gerar documento</h1>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-text-primary" aria-label="Fechar" onClick={fechar}><X className="h-4 w-4" /></Button>
            </header>
            <div className="px-5 py-5">
              <div className="mx-auto grid w-full max-w-2xl gap-3 sm:grid-cols-2">
                {DOCUMENTOS.map(({ tipo: opcao, titulo, texto, Icone }) => (
                  <button
                    key={opcao}
                    type="button"
                    onClick={() => setEscolha(opcao)}
                    className="rounded-xl border border-border bg-background/50 p-4 text-left transition-colors hover:border-primary hover:bg-primary/10"
                  >
                    <Icone className="h-5 w-5 text-primary" aria-hidden="true" />
                    <span className="mt-2.5 block text-sm font-semibold text-text-primary">{titulo}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{texto}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </main>
      ) : error ? (
        <EmbeddedStatus message={error} />
      ) : !dispatch ? (
        <EmbeddedStatus message="Preparando o documento..." />
      ) : (
        <SuapDocumentGeneratorDialog
          open
          embedded
          onOpenChange={(open) => {
            if (!open) fechar();
          }}
          processos={dispatch.processo ? [dispatch.processo] : []}
          queue={dispatch.queue}
          onQueueChange={(queue) => setDispatch((current) => current ? { ...current, queue } : current)}
          despachoModelo={despachoModelo}
          customModels={customModels}
          onSaveBuiltInModel={handleSaveBuiltInModel}
          onRestoreBuiltInModel={handleRestoreBuiltInModel}
          onSaveCustomModel={handleSaveCustomModel}
          onDeleteCustomModel={handleDeleteCustomModel}
          acao={context.despachoAcao}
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
    <main className="flex h-screen items-center justify-center bg-surface-card p-6 font-ui text-text-primary">
      <div className="flex max-w-sm items-center gap-3 rounded-xl border border-border bg-background/60 px-5 py-4 text-sm text-text-primary shadow-sm">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
        <span>{message}</span>
      </div>
    </main>
  );
}

function UnauthenticatedStatus({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <main className="flex h-screen items-center justify-center bg-surface-card p-6 font-ui text-text-primary">
      <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-background/60 p-6 text-center shadow-sm">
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