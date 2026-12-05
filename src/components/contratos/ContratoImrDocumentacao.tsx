import { useEffect, useState, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { ChevronRight, FileCheck2, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { COMPETENCIA_STATUS_META, formatIsoDateBr } from '@/components/imr/imrStatusUi';
import {
  computeCompetenciaSummary,
  formatCompetenciaLabel,
  type ImrCompetencia,
  type ImrContrato,
} from '@/lib/imrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro' }
  | { tipo: 'ok'; contrato: ImrContrato | null; competencias: ImrCompetencia[] };

function AppLink({ to, onNavigate, className, children }: { to: string; onNavigate?: () => void; className?: string; children: ReactNode }) {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} onClick={onNavigate} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className}>
      {children}
    </a>
  );
}

/** Documentação mensal IMR do contrato, exibida na aba Documentos do detalhe. */
export function ContratoImrDocumentacao({
  contratoApiId,
  campusUasg,
  onNavigate,
}: {
  contratoApiId: string;
  campusUasg?: string;
  onNavigate?: () => void;
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });

  useEffect(() => {
    let ativo = true;
    setEstado({ tipo: 'carregando' });
    imrDocumentacaoService
      .getDocumentacaoDoContrato(contratoApiId, { campusUasg })
      .then((res) => {
        if (ativo) setEstado({ tipo: 'ok', ...res });
      })
      .catch((error) => {
        console.error('Contratos: erro ao carregar documentação IMR do contrato', error);
        if (ativo) setEstado({ tipo: 'erro' });
      });
    return () => {
      ativo = false;
    };
  }, [contratoApiId, campusUasg]);

  const linkConfig = `/imr-documentacao?contratoApiId=${encodeURIComponent(contratoApiId)}`;

  return (
    <section aria-label="Documentação IMR" className="rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-foreground">
          <FileCheck2 className="h-4 w-4 text-action-primary" />
          Documentação IMR
        </p>
        <AppLink to={linkConfig} onNavigate={onNavigate} className="text-xs font-semibold text-action-primary hover:underline">
          Abrir no módulo IMR
        </AppLink>
      </div>

      {estado.tipo === 'carregando' ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando medições...
        </p>
      ) : estado.tipo === 'erro' ? (
        <p className="mt-3 text-xs text-muted-foreground">Não foi possível carregar a documentação IMR agora.</p>
      ) : !estado.contrato ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Este contrato ainda não está configurado na Documentação IMR.{' '}
          <AppLink to={linkConfig} onNavigate={onNavigate} className="font-semibold text-action-primary hover:underline">
            Configurar
          </AppLink>
        </p>
      ) : estado.competencias.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">Nenhuma medição aberta para este contrato.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border/70">
          {estado.competencias.map((comp) => {
            const meta = COMPETENCIA_STATUS_META[comp.status];
            const resumo = computeCompetenciaSummary(comp.documentos || []);
            return (
              <li key={comp.id}>
                <AppLink
                  to={`/imr-documentacao/${comp.id}`}
                  onNavigate={onNavigate}
                  className="flex items-center justify-between gap-3 py-2.5 hover:bg-accent/40"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium capitalize text-foreground">{formatCompetenciaLabel(comp.ano, comp.mes).long}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Enviados {resumo.enviados}/{resumo.total} · OK {resumo.aprovados}/{resumo.total} · Prazo {formatIsoDateBr(comp.prazo_entrega)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {meta ? <Badge variant={meta.variant}>{meta.label}</Badge> : null}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </div>
                </AppLink>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
