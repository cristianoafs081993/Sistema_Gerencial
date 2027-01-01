import type { SyntheticEvent } from 'react';
import { ChevronRight, ExternalLink, Loader2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { formatMoeda, formatQuantidade } from '@/lib/atasSaldoView';
import { getPregaoNome, getPregaoPncpUrl, getPregaoSituacao, type IrpPregao, type IrpPregaoTone } from '@/lib/irpPregao';
import { formatDataHoraCurta } from '@/lib/irpsCompras';
import { cn } from '@/lib/utils';
import { irpsComprasService, type IrpIdentity } from '@/services/irpsCompras';

const toneClass: Record<IrpPregaoTone, string> = {
  positivo: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  andamento: 'border-warning/30 bg-warning/10 text-warning',
  negativo: 'border-destructive/30 bg-destructive/10 text-destructive',
  neutro: 'border-border bg-muted text-muted-foreground',
};

// O selo fica dentro de um cartão clicável: o toque no link não pode abrir também a IRP.
const pararPropagacao = (event: SyntheticEvent) => event.stopPropagation();

export function IrpPregaoBadge({ pregao, tipoContratacao, link = null }: {
  pregao: IrpPregao;
  tipoContratacao?: string | null;
  /** Tela do pregão (`getPregaoLink`); sem ela, o selo é só informativo. */
  link?: string | null;
}) {
  const { label, tone } = getPregaoSituacao(pregao);
  const selo = (
    <Badge variant="outline" className={cn('text-[11px] font-semibold', toneClass[tone], link && 'gap-0.5 pr-1 group-hover:underline')}>
      {getPregaoNome(pregao, tipoContratacao)} · {label}
      {link ? <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
    </Badge>
  );
  if (!link) return selo;
  return (
    <Link
      to={link}
      title="Abrir o pregão"
      onClick={pararPropagacao}
      onKeyDown={pararPropagacao}
      className="group inline-flex rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {selo}
    </Link>
  );
}

function Campo({ label, value }: { label: string; value: string | null }) {
  if (!value || value === '-') return null;
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium tabular-nums text-text-primary">{value}</dd>
    </div>
  );
}

export function IrpPregaoTab({ identity, tipoContratacao }: { identity: IrpIdentity; tipoContratacao?: string | null }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['irp-pregao', identity.uasgGerenciadora, identity.anoIrp, identity.sequencialIrp],
    queryFn: () => irpsComprasService.getPregao(identity),
    staleTime: 5 * 60_000,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando o pregão...
      </div>
    );
  }
  if (error || !data) {
    return <p className="py-6 text-sm text-destructive">Não foi possível carregar o pregão desta IRP.</p>;
  }

  const { pregao, itens } = data;
  const nome = getPregaoNome(pregao, tipoContratacao);
  const pncpUrl = getPregaoPncpUrl(pregao.numeroControlePncp);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="text-base font-semibold text-text-primary">{pregao.numero ? `${nome} ${pregao.numero}` : nome}</h3>
        <IrpPregaoBadge pregao={pregao} tipoContratacao={tipoContratacao} />
        {pncpUrl ? (
          <a href={pncpUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Abrir no PNCP <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}
      </div>

      {!pregao.publicado ? (
        <p className="text-sm text-muted-foreground">
          A IRP foi finalizada, mas ainda não há contratação publicada com o mesmo número
          {pregao.processoIrp ? ` nem com o processo ${pregao.processoIrp}` : ''}. A busca é repetida todo dia.
        </p>
      ) : (
        <>
          {pregao.ligacao === 'numero' ? (
            <p className="text-sm text-warning">
              Confira: a contratação tem o mesmo número da IRP, mas outro processo
              {pregao.processoIrp ? ` (na IRP, ${pregao.processoIrp})` : ''}.
            </p>
          ) : null}
          {pregao.objeto ? <p className="text-sm leading-6 text-text-primary">{pregao.objeto}</p> : null}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            <Campo label="Publicação" value={formatDataHoraCurta(pregao.dataPublicacao)} />
            <Campo label="Início das propostas" value={formatDataHoraCurta(pregao.dataAberturaPropostas)} />
            <Campo label="Fim das propostas" value={formatDataHoraCurta(pregao.dataEncerramentoPropostas)} />
            <Campo label="Valor estimado" value={formatMoeda(pregao.valorEstimado)} />
            <Campo label="Valor homologado" value={formatMoeda(pregao.valorHomologado)} />
            <Campo label="Processo" value={pregao.processo} />
          </dl>

          {itens.length > 0 ? (
            <section>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Itens ({itens.length})</h4>
              <ul className="mt-2 divide-y divide-border/70">
                {itens.map((item) => (
                  <li key={item.numero} className="flex flex-col gap-1 py-2.5 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <div className="text-text-primary"><span className="font-semibold">{item.numero}.</span> {item.descricao ?? '-'}</div>
                      {item.fornecedor ? <div className="mt-0.5 text-xs text-muted-foreground">{item.fornecedor}</div> : null}
                    </div>
                    <div className="shrink-0 text-xs tabular-nums text-muted-foreground sm:text-right">
                      <div className="font-semibold text-text-primary">{item.situacao ?? '-'}</div>
                      <div>
                        Qtd. {formatQuantidade(item.quantidade)}
                        {item.valorUnitarioHomologado !== null
                          ? ` · ${formatMoeda(item.valorUnitarioHomologado)}/un.`
                          : item.valorUnitarioEstimado !== null ? ` · est. ${formatMoeda(item.valorUnitarioEstimado)}/un.` : ''}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
      {pregao.verificadoEm ? (
        <p className="text-xs text-muted-foreground">
          Consultado em {new Date(pregao.verificadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.
        </p>
      ) : null}
    </div>
  );
}
