import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

import { LoadingState } from '@/components/design-system/LoadingState';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { CronogramaTab } from '@/components/projetos/CronogramaTab';
import { FinanceiroTab } from '@/components/projetos/FinanceiroTab';
import { IndicadoresTab } from '@/components/projetos/IndicadoresTab';
import { MetasTab } from '@/components/projetos/MetasTab';
import { EmptyNote, ProgressRow, SemaforoBadge, corDoEixo, corSuave, useProgramaQuery } from '@/components/projetos/shared';
import { UnidadesTab } from '@/components/projetos/UnidadesTab';
import { formatBRLCurto, motivoSemaforo, resumirProjeto, semaforo } from '@/lib/projetos';
import { PROGRAMA_PADRAO } from '@/services/projetos';

type Aba = 'metas' | 'cronograma' | 'financeiro' | 'indicadores' | 'unidades';

export default function ProjetoDetalhe() {
  const { codigo = '' } = useParams();
  const { data, isLoading, error } = useProgramaQuery(PROGRAMA_PADRAO);
  const [aba, setAba] = useState<Aba>('metas');
  const hoje = useMemo(() => new Date(), []);

  const projeto = data?.projetos.find((item) => item.codigo.toLowerCase() === codigo.toLowerCase());
  const escopo = useMemo(() => {
    if (!data || !projeto) return null;
    const metas = data.metas.filter((meta) => meta.projeto_id === projeto.id);
    const metaIds = new Set(metas.map((meta) => meta.id));
    const entregas = data.entregas.filter((entrega) => metaIds.has(entrega.meta_id));
    const orcamento = data.orcamento.filter((item) => item.projeto_id === projeto.id);
    const lancamentos = data.lancamentos.filter((lanc) => lanc.projeto_id === projeto.id);
    const indicadores = data.indicadores.filter((indicador) => indicador.projeto_id === projeto.id);
    const unidades = data.unidades.filter((unidade) => unidade.projeto_id === projeto.id);
    const resumo = resumirProjeto({
      metas,
      entregas,
      orcamento,
      lancamentos,
      hoje,
    });
    return {
      metas,
      entregas,
      orcamento,
      lancamentos,
      indicadores,
      unidades,
      resumo,
    };
  }, [data, projeto, hoje]);

  if (isLoading) return <LoadingState label="Carregando projeto" />;

  if (error || !data || !projeto || !escopo) {
    return (
      <div className="space-y-4">
        <PageHeader title="Projeto" />
        <SectionPanel>
          <EmptyNote>{error instanceof Error ? error.message : 'Projeto não encontrado.'}</EmptyNote>
        </SectionPanel>
      </div>
    );
  }

  const temUnidades = projeto.unidades_previstas !== null || escopo.unidades.length > 0;
  const abas: { value: Aba; label: ReactNode }[] = [
    { value: 'metas', label: 'Metas' },
    {
      value: 'cronograma',
      label: (
        <>
          <span className="sm:hidden">Prazos</span>
          <span className="hidden sm:inline">Cronograma</span>
        </>
      ),
    },
    { value: 'financeiro', label: 'Financeiro' },
    { value: 'indicadores', label: 'Indicadores' },
    ...(temUnidades ? [{ value: 'unidades' as const, label: 'Unidades' }] : []),
  ];
  const sinal = semaforo(escopo.resumo);
  const programaCodigo = data.programa.codigo;
  const cor = corDoEixo(projeto.codigo);

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title={`${data.programa.nome} · ${projeto.nome}`}
        description={projeto.descricao ?? undefined}
        className="mb-0 sm:mb-0"
        toolbar={
          <SegmentedControl<Aba>
            aria-label="Visão do projeto"
            value={aba}
            onChange={setAba}
            options={abas}
            className="flex w-full sm:inline-flex sm:w-auto [&>button]:flex-1 [&>button]:justify-center [&>button]:px-1.5 sm:[&>button]:flex-none sm:[&>button]:px-3.5"
          />
        }
      />

      <div
        className="rounded-xl border border-border border-t-4 bg-card p-3 sm:p-4"
        style={{
          borderTopColor: cor,
          backgroundImage: `linear-gradient(180deg, ${corSuave(cor, 0.07)}, transparent 70%)`,
        }}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Link to="/projetos" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {data.programa.nome}
          </Link>
          <span className="text-muted-foreground/50" aria-hidden>
            /
          </span>
          <h2 className="mr-1 text-base font-semibold" style={{ color: cor }}>
            {projeto.nome}
          </h2>
          <SemaforoBadge value={sinal} />
          <span className="text-xs text-muted-foreground">{motivoSemaforo(escopo.resumo)}</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-3 sm:gap-6">
          <ProgressRow label={`Entregas (${escopo.resumo.entregasFeitas}/${escopo.resumo.entregasTotal})`} value={escopo.resumo.fisico} color={cor} />
          <ProgressRow label={`Gasto (${formatBRLCurto(escopo.resumo.executado)} de ${formatBRLCurto(escopo.resumo.orcado)})`} value={escopo.resumo.financeiro} tone="warning" />
          <ProgressRow label="Prazo decorrido" value={escopo.resumo.tempo} tone="info" />
        </div>
      </div>

      {aba === 'metas' ? <MetasTab cor={cor} metas={escopo.metas} entregas={escopo.entregas} programaCodigo={programaCodigo} /> : null}
      {aba === 'cronograma' ? <CronogramaTab programa={data.programa} metas={escopo.metas} entregas={escopo.entregas} hoje={hoje} eixo={projeto.codigo} /> : null}
      {aba === 'financeiro' ? <FinanceiroTab projeto={projeto} metas={escopo.metas} orcamento={escopo.orcamento} lancamentos={escopo.lancamentos} programaCodigo={programaCodigo} /> : null}
      {aba === 'indicadores' ? <IndicadoresTab indicadores={escopo.indicadores} programaCodigo={programaCodigo} /> : null}
      {aba === 'unidades' ? <UnidadesTab projeto={projeto} unidades={escopo.unidades} programaCodigo={programaCodigo} /> : null}
    </div>
  );
}
