import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { LoadingState } from '@/components/design-system/LoadingState';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { SugestaoCard } from '@/components/sugestoes/SugestaoCard';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import {
  atualizarSugestao,
  contarPorStatus,
  listarTodasSugestoes,
  SUGESTAO_STATUS_LABELS,
  SUGESTAO_STATUS_ORDER,
  type Sugestao,
  type SugestaoStatus,
} from '@/services/sugestoesMelhoria';

type Filtro = SugestaoStatus | 'todas';

function TratarSugestao({ sugestao, onSaved }: { sugestao: Sugestao; onSaved: (next: Sugestao) => void }) {
  const [status, setStatus] = useState<SugestaoStatus>(sugestao.status);
  const [resposta, setResposta] = useState(sugestao.resposta ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const changed = status !== sugestao.status || resposta.trim() !== (sugestao.resposta ?? '');

  const salvar = async () => {
    setIsSaving(true);
    try {
      onSaved(await atualizarSugestao(sugestao.id, { status, resposta: resposta.trim() || null }));
      toast.success('Sugestão atualizada.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <SegmentedControl<SugestaoStatus>
        aria-label="Status da sugestão"
        className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
        value={status}
        onChange={setStatus}
        options={SUGESTAO_STATUS_ORDER.map((value) => ({ value, label: SUGESTAO_STATUS_LABELS[value] }))}
      />
      <Textarea
        value={resposta}
        onChange={(event) => setResposta(event.target.value)}
        placeholder="Resposta para o autor (opcional)"
        maxLength={2000}
        rows={2}
        className="text-base sm:text-sm"
        aria-label="Resposta para o autor"
      />
      <Button type="button" size="sm" className="h-10 w-full sm:w-auto" disabled={!changed || isSaving} onClick={() => void salvar()}>
        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Salvar
      </Button>
    </div>
  );
}

export default function SugestoesRecebidas() {
  const { isSuperAdmin } = useAuth();
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [filtro, setFiltro] = useState<Filtro>('recebida');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSuperAdmin) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      setSugestoes(await listarTodasSugestoes());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Falha ao carregar as sugestões.');
    } finally {
      setIsLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => contarPorStatus(sugestoes), [sugestoes]);
  const visiveis = useMemo(
    () => (filtro === 'todas' ? sugestoes : sugestoes.filter((sugestao) => sugestao.status === filtro)),
    [sugestoes, filtro],
  );

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-muted-foreground">
        Acesso restrito ao superadministrador.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Sugestões recebidas"
        description="Ideias, problemas e dúvidas enviados pelos usuários. Mude o status e responda: o autor vê em Minhas sugestões."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={isLoading}>
            <RefreshCw className="h-4 w-4" />
            Atualizar
          </Button>
        }
      />

      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <SegmentedControl<Filtro>
          aria-label="Filtrar por status"
          value={filtro}
          onChange={setFiltro}
          options={[
            ...SUGESTAO_STATUS_ORDER.map((value) => ({ value, label: SUGESTAO_STATUS_LABELS[value], count: counts[value] })),
            { value: 'todas' as const, label: 'Todas', count: sugestoes.length },
          ]}
        />
      </div>

      {errorMessage ? (
        <SectionPanel className="border-destructive/30 bg-destructive/5">
          <p className="text-sm font-semibold text-destructive">{errorMessage}</p>
        </SectionPanel>
      ) : null}

      {isLoading ? (
        <LoadingState label="Carregando sugestões" />
      ) : visiveis.length === 0 && !errorMessage ? (
        <SectionPanel>
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma sugestão neste filtro.</p>
        </SectionPanel>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {visiveis.map((sugestao) => (
            <SugestaoCard
              key={sugestao.id}
              sugestao={sugestao}
              showAuthor
              footer={
                <TratarSugestao
                  key={sugestao.updated_at}
                  sugestao={sugestao}
                  onSaved={(next) => setSugestoes((current) => current.map((item) => (item.id === next.id ? next : item)))}
                />
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
