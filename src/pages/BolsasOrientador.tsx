import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import {
  BOLSA_COMPETENCIA_SITUACAO_LABEL,
  BOLSA_TIPO_LABEL,
  competenciaLabel,
  formatarMoeda,
  type BolsaBolsistaResumo,
  type BolsaCompetencia,
  type BolsaProjeto,
} from '@/lib/bolsas';
import { bolsasService } from '@/services/bolsasService';

type ProjetoDoOrientador = { projeto: BolsaProjeto; competencias: BolsaCompetencia[]; bolsistas: BolsaBolsistaResumo[] };

export default function BolsasOrientador() {
  const [itens, setItens] = useState<ProjetoDoOrientador[] | null>(null);

  useEffect(() => {
    const carregar = async () => {
      try {
        const projetos = (await bolsasService.listarProjetos()).filter((projeto) => projeto.situacao === 'ativo');
        const completos = await Promise.all(
          projetos.map(async (projeto) => ({
            projeto,
            competencias: await bolsasService.listarCompetencias(projeto.id),
            bolsistas: await bolsasService.listarBolsistasResumo(projeto.id),
          })),
        );
        setItens(completos);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Erro ao carregar seus projetos.');
        setItens([]);
      }
    };
    void carregar();
  }, []);

  if (!itens) return <PageLoadingSkeleton label="Carregando seus projetos..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bolsas"
        title="Meus projetos de bolsa"
        description="Envie aqui a documentação mensal dos seus bolsistas."
      />
      {itens.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum projeto ativo em que você é orientador.</p> : null}
      {itens.map(({ projeto, competencias, bolsistas }) => {
        const pendentes = competencias.filter((comp) => ['aberta', 'com_pendencia'].includes(comp.situacao));
        return (
          <SectionPanel
            key={projeto.id}
            title={projeto.titulo}
            description={`${BOLSA_TIPO_LABEL[projeto.tipo]} · ${bolsistas.filter((b) => b.situacao === 'ativo').length} bolsista(s) ativo(s)`}
          >
            {pendentes.length ? (
              <div className="mb-3 text-sm font-medium">{pendentes.length} mês(es) esperando seus documentos.</div>
            ) : null}
            <div className="space-y-2">
              {competencias.length === 0 ? <p className="text-sm text-muted-foreground">A coordenação ainda não abriu nenhum mês.</p> : null}
              {competencias.map((comp) => (
                <Link
                  key={comp.id}
                  to={`/bolsas/orientador/competencia/${comp.id}`}
                  className="flex items-center justify-between rounded-md border p-3 text-sm hover:bg-muted/50"
                >
                  <span className="font-medium">{competenciaLabel(comp.ano, comp.mes, 'longo')}</span>
                  <span className="flex items-center gap-2">
                    {comp.prazo && ['aberta', 'com_pendencia'].includes(comp.situacao) ? (
                      <span className="text-xs text-muted-foreground">até {new Date(`${comp.prazo}T12:00:00`).toLocaleDateString('pt-BR')}</span>
                    ) : null}
                    <Badge variant={comp.situacao === 'com_pendencia' ? 'destructive' : 'secondary'}>{BOLSA_COMPETENCIA_SITUACAO_LABEL[comp.situacao]}</Badge>
                  </span>
                </Link>
              ))}
            </div>
            {bolsistas.length ? (
              <div className="mt-4 text-xs text-muted-foreground">
                Bolsistas: {bolsistas.map((b) => `${b.nome}${b.recebe_bolsa ? ` (${formatarMoeda(b.valor_mensal)})` : ''}`).join(', ')}
              </div>
            ) : null}
          </SectionPanel>
        );
      })}
    </div>
  );
}
