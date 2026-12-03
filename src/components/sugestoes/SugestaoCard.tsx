import { useState, type ReactNode } from 'react';
import { ImageIcon, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getIfrnCampus } from '@/lib/ifrnCampuses';
import {
  obterUrlCaptura,
  SUGESTAO_STATUS_LABELS,
  SUGESTAO_TIPO_LABELS,
  type Sugestao,
  type SugestaoStatus,
  type SugestaoTipo,
} from '@/services/sugestoesMelhoria';

export const STATUS_BADGE_VARIANT: Record<SugestaoStatus, BadgeProps['variant']> = {
  recebida: 'info',
  em_analise: 'warning',
  feita: 'success',
};

const TIPO_BADGE_VARIANT: Record<SugestaoTipo, BadgeProps['variant']> = {
  ideia: 'brand',
  problema: 'danger',
  duvida: 'default',
};

const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function formatSugestaoData(value: string) {
  return dateFormat.format(new Date(value));
}

export function SugestaoStatusBadge({ status }: { status: SugestaoStatus }) {
  return <Badge variant={STATUS_BADGE_VARIANT[status]}>{SUGESTAO_STATUS_LABELS[status]}</Badge>;
}

interface SugestaoCardProps {
  sugestao: Sugestao;
  /** Exibe autor e campus (visão do administrador). */
  showAuthor?: boolean;
  /** Área extra no rodapé (ex.: controles de status do administrador). */
  footer?: ReactNode;
}

export function SugestaoCard({ sugestao, showAuthor, footer }: SugestaoCardProps) {
  const [isOpeningCaptura, setIsOpeningCaptura] = useState(false);
  const campus = getIfrnCampus(sugestao.campus_uasg)?.nome ?? sugestao.campus_uasg;

  const abrirCaptura = async () => {
    if (!sugestao.captura_path) return;
    // Abre a aba antes do await para o navegador do celular não bloquear o pop-up.
    const aba = window.open('', '_blank');
    setIsOpeningCaptura(true);
    try {
      const url = await obterUrlCaptura(sugestao.captura_path);
      if (aba) aba.location.href = url;
      else window.location.href = url;
    } catch (error) {
      aba?.close();
      toast.error(error instanceof Error ? error.message : 'Captura indisponível.');
    } finally {
      setIsOpeningCaptura(false);
    }
  };

  return (
    <article className="rounded-xl border border-border bg-card p-4 shadow-2xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={TIPO_BADGE_VARIANT[sugestao.tipo]}>{SUGESTAO_TIPO_LABELS[sugestao.tipo]}</Badge>
        <SugestaoStatusBadge status={sugestao.status} />
        <span className="ml-auto text-xs text-muted-foreground">{formatSugestaoData(sugestao.created_at)}</span>
      </div>

      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-foreground">{sugestao.descricao}</p>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {sugestao.pagina_nome || sugestao.pagina_path ? (
          <span>
            Tela: <strong className="text-foreground">{sugestao.pagina_nome || sugestao.pagina_path}</strong>
          </span>
        ) : null}
        {showAuthor ? (
          <>
            <span className="break-all">
              Por: <strong className="text-foreground">{sugestao.user_email || 'Usuário'}</strong>
            </span>
            {campus ? (
              <span>
                Campus: <strong className="text-foreground">{campus}</strong>
              </span>
            ) : null}
          </>
        ) : null}
        {sugestao.captura_path ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto gap-1 p-0 text-xs"
            onClick={() => void abrirCaptura()}
            disabled={isOpeningCaptura}
          >
            {isOpeningCaptura ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
            Ver captura
          </Button>
        ) : null}
      </div>

      {!footer && sugestao.resposta ? (
        <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-primary">Resposta da equipe</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">{sugestao.resposta}</p>
        </div>
      ) : null}

      {footer ? <div className="mt-4 border-t border-border pt-4">{footer}</div> : null}
    </article>
  );
}
