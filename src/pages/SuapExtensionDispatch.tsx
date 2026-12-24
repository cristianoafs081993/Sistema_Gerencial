import { useEffect, useMemo, useState } from 'react';
import { FileCheck2, FileSignature, FileText, Loader2, ScrollText, X } from 'lucide-react';

import { GeradorPorPregao, type TipoDocumentoPregao } from '@/components/suap/GeradorPorPregao';
import { ListaVerificacaoPainel } from '@/components/suap/ListaVerificacaoPainel';
import { SuapDocumentGeneratorDialog } from '@/components/suap/SuapDocumentGeneratorDialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import type { DespachoModelo } from '@/lib/despachoModelo';
import {
  getSuapExtensionProcessContext,
  SUAP_EXTENSION_DISPATCH_CLOSE_MESSAGE,
  SUAP_EXTENSION_DISPATCH_READY_MESSAGE,
  SUAP_EXTENSION_ORIGIN,
  type SuapExtensionProcessContext,
} from '@/lib/suapExtensionDispatch';
import { createDispatchQueue, createStandaloneDispatchQueue, isAiAssistedDispatch, type DispatchQueueState } from '@/lib/suapDispatchGeneration';
import { suapProcessosService } from '@/services/suapProcessos';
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

function postMessageToSuapParent(message: unknown) {
  try {
    window.parent.postMessage(message, SUAP_EXTENSION_ORIGIN);
  } catch {
    // Em testes ou acesso direto, a janela pai pode nao ser o SUAP.
  }
}

export default function SuapExtensionDispatch() {
  const { user, userCampus } = useAuth();
  const userId = user?.id;
  const [context, setContext] = useState<SuapExtensionProcessContext | null>(null);
  const [dispatch, setDispatch] = useState<DispatchState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [escolha, setEscolha] = useState<TipoDocumento | 'escolher' | null>(null);
  // Campus vinculado à conta + textos personalizados no popup da extensão.
  const campusNome = userCampus?.nome;
  const despachoModelo = useMemo<DespachoModelo>(
    () => ({ ...(campusNome ? { campus: campusNome } : {}), ...context?.despachoModelo }),
    [campusNome, context?.despachoModelo],
  );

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
      setError(null);
      setContext(nextContext);
    };

    window.addEventListener('message', receiveContext);
    announceReady();
    readyInterval = setInterval(announceReady, 500);

    return () => {
      stopReadySignal();
      window.removeEventListener('message', receiveContext);
    };
  }, []);

  useEffect(() => {
    if (!context || !userId) return;

    let active = true;
    setDispatch(null);
    setError(null);

    void suapProcessosService.getBySuapId(context.suapId)
      .then((processo) => {
        if (!active) return;
        setDispatch({
          processo,
          queue: processo
            ? createDispatchQueue([processo])
            : createStandaloneDispatchQueue({ processo: context.processNumber || '' }),
        });
      })
      .catch(() => {
        if (active) setError('Não foi possível consultar este processo no espelho SUAP. Tente novamente.');
      });

    return () => {
      active = false;
    };
  }, [context, userId]);

  const fechar = () => postMessageToSuapParent(SUAP_EXTENSION_DISPATCH_CLOSE_MESSAGE);
  // Etapa de fluxo ou processo já extraído pela IA: é liquidação, então abre direto no despacho.
  const tipo = escolha ?? (context?.despachoAcao || (dispatch?.processo && isAiAssistedDispatch(dispatch.processo)) ? 'despacho' : 'escolher');

  if (context && (tipo === 'ata' || tipo === 'contrato')) {
    return (
      <GeradorPorPregao
        tipo={tipo}
        processo={context.processNumber || dispatch?.processo?.numProcesso || ''}
        uasgInicial={userCampus?.codigo}
        onVoltar={() => setEscolha('escolher')}
        onFechar={fechar}
      />
    );
  }
  if (context && tipo === 'lista') {
    return (
      <ListaVerificacaoPainel
        suapId={context.suapId}
        processo={context.processNumber || dispatch?.processo?.numProcesso || ''}
        campusNome={campusNome}
        onVoltar={() => setEscolha('escolher')}
        onFechar={fechar}
      />
    );
  }
  if (context && tipo === 'escolher' && (dispatch || error)) {
    return (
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
    );
  }
  if (error) return <EmbeddedStatus message={error} />;
  if (!dispatch) return <EmbeddedStatus message={context ? 'Preparando o documento...' : 'Aguardando o contexto do processo SUAP...'} />;

  return (
    <SuapDocumentGeneratorDialog
      open
      onOpenChange={(open) => {
        if (!open) fechar();
      }}
      processos={dispatch.processo ? [dispatch.processo] : []}
      queue={dispatch.queue}
      onQueueChange={(queue) => setDispatch((current) => current ? { ...current, queue } : current)}
      despachoModelo={despachoModelo}
      acao={context?.despachoAcao}
      onTrocarDocumento={context?.despachoAcao ? undefined : () => setEscolha('escolher')}
    />
  );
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