import { useCallback, useEffect, useState } from 'react';
import { Lightbulb, RefreshCw } from 'lucide-react';

import { LoadingState } from '@/components/design-system/LoadingState';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { SugerirMelhoriaDialog } from '@/components/sugestoes/SugerirMelhoriaDialog';
import { SugestaoCard } from '@/components/sugestoes/SugestaoCard';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { listarMinhasSugestoes, type Sugestao } from '@/services/sugestoesMelhoria';

export default function Sugestoes() {
  const { user } = useAuth();
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      setSugestoes(await listarMinhasSugestoes(user.id));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Falha ao carregar suas sugestões.');
    } finally {
      setIsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="SIAGES"
        title="Minhas sugestões"
        description="Acompanhe o que você enviou e a resposta da equipe."
        actions={
          <div className="flex w-full gap-2 sm:w-auto">
            <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={isLoading} aria-label="Atualizar">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button type="button" size="sm" className="flex-1 sm:flex-none" onClick={() => setIsDialogOpen(true)}>
              <Lightbulb className="h-4 w-4" />
              Nova sugestão
            </Button>
          </div>
        }
      />

      {errorMessage ? (
        <SectionPanel className="border-destructive/30 bg-destructive/5">
          <p className="text-sm font-semibold text-destructive">{errorMessage}</p>
        </SectionPanel>
      ) : null}

      {isLoading ? (
        <LoadingState label="Carregando suas sugestões" />
      ) : sugestoes.length === 0 && !errorMessage ? (
        <SectionPanel>
          <div className="py-8 text-center">
            <Lightbulb className="mx-auto h-8 w-8 text-primary" />
            <p className="mt-3 text-sm font-semibold text-foreground">Você ainda não enviou sugestões.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Use o botão "Sugerir melhoria" no menu lateral, de qualquer tela.
            </p>
          </div>
        </SectionPanel>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {sugestoes.map((sugestao) => (
            <SugestaoCard key={sugestao.id} sugestao={sugestao} />
          ))}
        </div>
      )}

      <SugerirMelhoriaDialog
        open={isDialogOpen}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) void load();
        }}
      />
    </div>
  );
}
