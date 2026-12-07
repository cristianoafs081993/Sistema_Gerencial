import { useMemo } from 'react';

import { cn } from '@/lib/utils';
import { mesesDoPrograma, percentualEntregas, posicaoNoCronograma, situacaoMeta, type MetaSituacao, type ProjetoEntrega, type ProjetoMeta, type ProjetoPrograma } from '@/lib/projetos';

import { corDoEixo, corSuave } from './shared';

const BAR_BG: Record<MetaSituacao, string> = {
  prevista: 'bg-primary/25',
  em_andamento: 'bg-primary/30',
  atrasada: 'bg-destructive/25',
  concluida: 'bg-success/30',
  suspensa: 'bg-warning/30',
};

const BAR_FILL: Record<MetaSituacao, string> = {
  prevista: 'bg-primary',
  em_andamento: 'bg-primary',
  atrasada: 'bg-destructive',
  concluida: 'bg-success',
  suspensa: 'bg-warning',
};

type Props = {
  programa: ProjetoPrograma;
  metas: (ProjetoMeta & { eixo?: string })[];
  entregas: ProjetoEntrega[];
  hoje?: Date;
  /** Código do eixo quando todas as metas são do mesmo eixo (página de detalhe). */
  eixo?: string;
};

/**
 * Cronograma em barras (M1 a M24). No celular a grade rola na horizontal, com a coluna
 * da meta fixa à esquerda.
 */
export function CronogramaTab({ programa, metas, entregas, hoje = new Date(), eixo }: Props) {
  const meses = useMemo(() => mesesDoPrograma(programa.inicio, programa.fim), [programa.inicio, programa.fim]);
  const hojePos = posicaoNoCronograma(hoje, programa.inicio, programa.fim);
  const hojeVisivel = hojePos > 0 && hojePos < 100;
  const anos = useMemo(() => {
    const grupos: { ano: number; meses: number }[] = [];
    meses.forEach((mes) => {
      const ano = mes.inicio.getFullYear();
      const last = grupos[grupos.length - 1];
      if (last && last.ano === ano) last.meses += 1;
      else grupos.push({ ano, meses: 1 });
    });
    return grupos;
  }, [meses]);

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="flex border-b border-border text-[11px] text-muted-foreground">
            <div className="sticky left-0 z-10 w-24 shrink-0 bg-card sm:w-56" />
            <div className="flex flex-1">
              {anos.map((grupo) => (
                <div key={grupo.ano} className="border-l border-border px-1 py-1 font-semibold" style={{ flex: grupo.meses }}>
                  {grupo.ano}
                </div>
              ))}
            </div>
          </div>
          <div className="flex border-b border-border text-[10px] text-muted-foreground">
            <div className="sticky left-0 z-10 w-24 shrink-0 bg-card px-3 py-1 font-semibold sm:w-56">Meta</div>
            <div className="flex flex-1">
              {meses.map((mes) => (
                <div key={mes.indice} className="flex-1 border-l border-border/60 py-1 text-center" title={`M${mes.indice + 1}`}>
                  {mes.rotulo}
                </div>
              ))}
            </div>
          </div>
          {metas.map((meta) => {
            const lista = entregas.filter((entrega) => entrega.meta_id === meta.id);
            const situacao = situacaoMeta(meta, lista, hoje);
            const left = posicaoNoCronograma(meta.inicio_previsto, programa.inicio, programa.fim);
            const right = posicaoNoCronograma(meta.fim_previsto, programa.inicio, programa.fim);
            const width = Math.max(right - left, 1.5);
            const pct = percentualEntregas(lista);
            const cor = corDoEixo(meta.eixo ?? eixo);
            const usaCorDoEixo = situacao === 'prevista' || situacao === 'em_andamento';
            return (
              <div key={meta.id} className="flex border-b border-border/60 last:border-b-0">
                <div className="sticky left-0 z-10 w-24 shrink-0 bg-card px-3 py-2 sm:w-56">
                  <p className="font-mono text-xs font-semibold" style={{ color: cor }}>
                    {meta.codigo}
                    {meta.eixo ? <span className="ml-1 font-sans font-normal">{meta.eixo}</span> : null}
                  </p>
                  <p className="hidden truncate text-xs text-muted-foreground sm:block" title={meta.titulo}>
                    {meta.titulo}
                  </p>
                </div>
                <div className="relative flex-1">
                  <div className="absolute inset-0 flex">
                    {meses.map((mes) => (
                      <div key={mes.indice} className="flex-1 border-l border-border/40" />
                    ))}
                  </div>
                  <div
                    className={cn('absolute top-1/2 h-5 -translate-y-1/2 overflow-hidden rounded-md', !usaCorDoEixo && BAR_BG[situacao])}
                    style={{
                      left: `${left}%`,
                      width: `${width}%`,
                      ...(usaCorDoEixo ? { backgroundColor: corSuave(cor, 0.25) } : {}),
                    }}
                    title={`${meta.codigo}: ${Math.round(pct)}% das entregas`}
                  >
                    <div
                      className={cn('h-full', !usaCorDoEixo && BAR_FILL[situacao])}
                      style={{
                        width: `${pct}%`,
                        ...(usaCorDoEixo ? { backgroundColor: cor } : {}),
                      }}
                    />
                  </div>
                  {hojeVisivel ? <div className="absolute inset-y-0 w-px bg-destructive" style={{ left: `${hojePos}%` }} aria-hidden /> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        {(eixo ? [eixo] : [...new Set(metas.map((meta) => meta.eixo).filter(Boolean))]).map((codigo) => (
          <span key={codigo} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm" style={{ backgroundColor: corDoEixo(codigo) }} />
            {eixo ? 'entregas feitas' : codigo}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-success" /> concluída
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-destructive/40" /> atrasada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-px bg-destructive" /> hoje
        </span>
      </div>
    </div>
  );
}
