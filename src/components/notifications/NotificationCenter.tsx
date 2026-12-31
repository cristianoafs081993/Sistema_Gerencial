import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  CheckCheck,
  Calendar,
  Sparkles,
} from 'lucide-react';

import type { Empenho, Descentralizacao, Atividade, RequisicaoCompra, RequisicaoCompraRecord } from '@/types';
import type { IrpStatusEvento } from '@/lib/irpsCompras';
import { formatCurrency, cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmpenhoDialog } from '@/components/modals/EmpenhoDialog';
import { DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';
import { requisicoesCompraService } from '@/services/requisicoesCompra';
import { notificationReadsService } from '@/services/notificationReads';
import { irpsComprasService } from '@/services/irpsCompras';

const STORAGE_KEY = 'siages-notifications-last-read';
const MAX_EVENTS = 20;

export interface NotificationCenterProps {
  empenhos?: Empenho[];
  descentralizacoes?: Descentralizacao[];
  atividades?: Atividade[];
  requisicoesCompra?: (RequisicaoCompraRecord | RequisicaoCompra)[];
  irpStatusEventos?: IrpStatusEvento[];
  campusUasg?: string;
  onSaveEmpenho?: (id: string, data: Partial<Empenho>) => void;
  className?: string;
}

export type NotificationItem =
  | {
      id: string;
      type: 'empenho';
      date: Date;
      createdAt: Date;
      documentDate: Date;
      title: string;
      subtitle: string;
      description: string;
      valor: number;
      dimensao?: string;
      status?: string;
      raw: Empenho;
    }
  | {
      id: string;
      type: 'descentralizacao';
      date: Date;
      createdAt: Date;
      documentDate: Date;
      title: string;
      subtitle: string;
      description: string;
      valor: number;
      dimensao?: string;
      origem?: string;
      raw: Descentralizacao;
    }
  | {
      id: string;
      type: 'requisicao';
      date: Date;
      createdAt: Date;
      documentDate: Date;
      title: string;
      subtitle: string;
      description: string;
      valor: number;
      dimensao?: string;
      status?: string;
      raw: RequisicaoCompraRecord | RequisicaoCompra;
    }
  | {
      id: string;
      type: 'irp-status';
      date: Date;
      createdAt: Date;
      documentDate: Date;
      title: string;
      subtitle: string;
      description: string;
      valor: number;
      dimensao?: string;
      status?: string;
      raw: IrpStatusEvento;
    };

function parseDate(value: Date | string | number | undefined | null): Date {
  if (!value) return new Date(0);
  if (value instanceof Date) return isNaN(value.getTime()) ? new Date(0) : value;
  if (typeof value === 'number') {
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? new Date(0) : parsed;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return new Date(0);
    // Caso DD/MM/YYYY ou DD/MM/YYYY HH:mm:ss
    if (trimmed.includes('/')) {
      const [datePart, timePart] = trimmed.split(' ');
      const parts = datePart.split('/');
      if (parts.length === 3) {
        const [d, m, y] = parts;
        const time = timePart || '12:00:00';
        const iso = `${y.length === 2 ? '20' + y : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${time}`;
        const parsed = new Date(iso);
        if (!isNaN(parsed.getTime())) return parsed;
      }
    }
    // Caso YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed = new Date(`${trimmed}T12:00:00`);
      if (!isNaN(parsed.getTime())) return parsed;
    }
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) return d;
  }

  const d = new Date(value);
  return isNaN(d.getTime()) ? new Date(0) : d;
}

function sortNotificationEvents(
  empenhos: NotificationItem[],
  descentralizacoes: NotificationItem[],
  requisicoes: NotificationItem[] = [],
  irpEventos: NotificationItem[] = [],
  maxTotal = 20,
): NotificationItem[] {
  return [...empenhos, ...descentralizacoes, ...requisicoes, ...irpEventos]
    .sort((a, b) => b.date.getTime() - a.date.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, maxTotal);
}

function formatNotificationDate(date: Date): string {
  if (!date || isNaN(date.getTime()) || date.getTime() === 0) return '-';
  return date.toLocaleDateString('pt-BR');
}

export function NotificationCenter({
  empenhos = [],
  descentralizacoes = [],
  atividades = [],
  requisicoesCompra: propsRequisicoesCompra,
  irpStatusEventos: propsIrpStatusEventos,
  campusUasg = DEFAULT_IFRN_CAMPUS_UASG,
  onSaveEmpenho,
  className,
}: NotificationCenterProps) {
  const navigate = useNavigate();
  const activeCampusUasg = campusUasg || DEFAULT_IFRN_CAMPUS_UASG;
  const [isOpen, setIsOpen] = useState(false);
  const [selectedEmpenho, setSelectedEmpenho] = useState<Empenho | null>(null);
  const [isEmpenhoDialogOpen, setIsEmpenhoDialogOpen] = useState(false);

  // Busca requisições recentes do campus ativo via React Query se não fornecidas por prop
  const { data: queriedRequisicoes = [] } = useQuery({
    queryKey: ['requisicoes-compra', activeCampusUasg],
    queryFn: () => requisicoesCompraService.listRecentRequisicoes(activeCampusUasg),
    enabled: propsRequisicoesCompra === undefined,
    staleTime: 1000 * 60 * 2,
  });

  const { data: queriedIrpEventos = [] } = useQuery({
    queryKey: ['irp-status-eventos', activeCampusUasg],
    queryFn: () => irpsComprasService.listStatusEventos(activeCampusUasg, MAX_EVENTS).catch(() => []),
    enabled: propsIrpStatusEventos === undefined,
    staleTime: 1000 * 60 * 2,
  });

  const requisicoes = useMemo(
    () => (propsRequisicoesCompra ?? queriedRequisicoes).filter(
      (r) => !r.campusUasg || r.campusUasg === activeCampusUasg,
    ),
    [propsRequisicoesCompra, queriedRequisicoes, activeCampusUasg],
  );

  const irpEventos = useMemo(
    () => (propsIrpStatusEventos ?? queriedIrpEventos).filter(
      (ev) => !ev.campusUasg || ev.campusUasg === activeCampusUasg,
    ),
    [propsIrpStatusEventos, queriedIrpEventos, activeCampusUasg],
  );

  const [lastReadTimestamp, setLastReadTimestamp] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const parsed = saved ? parseInt(saved, 10) : 0;
      return Number.isFinite(parsed) ? parsed : 0;
    } catch {
      return 0;
    }
  });

  // A marcação local vale só para este navegador; a do Supabase acompanha o usuário em
  // qualquer navegador ou aparelho. Usa a mais recente das duas.
  useEffect(() => {
    let cancelled = false;
    notificationReadsService
      .getLastRead()
      .then((serverTimestamp) => {
        if (cancelled || !serverTimestamp) return;
        setLastReadTimestamp((current) => {
          if (serverTimestamp <= current) return current;
          try {
            localStorage.setItem(STORAGE_KEY, serverTimestamp.toString());
          } catch {
            // Ignorar falha de storage local
          }
          return serverTimestamp;
        });
      })
      .catch(() => {
        // Sem conexão ou tabela indisponível: segue com a marcação local.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Consolidar empenhos, descentralizações e requisições enviadas ao fornecedor (máx 20 eventos)
  const allNotifications = useMemo<NotificationItem[]>(() => {
    // A data de emissão prevalece sobre a data de importação no sistema.
    const descentralizacaoEvents: NotificationItem[] = descentralizacoes
      .map((d) => {
        const docDate = parseDate(d.dataEmissao);
        const createdDate = parseDate(d.createdAt);
        const effectiveDate = docDate.getTime() > 0 ? docDate : createdDate;

        return {
          id: `desc-${d.id || d.notaCredito || [d.dataEmissao, d.origemRecurso, d.planoInterno, d.valor, d.descricao].join('|')}`,
          type: 'descentralizacao' as const,
          date: effectiveDate,
          createdAt: createdDate,
          documentDate: effectiveDate,
          title: d.notaCredito ? `Descentralização ${d.notaCredito}` : 'Descentralização de Crédito',
          subtitle: d.origemRecurso ? `Origem: ${d.origemRecurso}` : 'Origem não informada',
          description: d.descricao || (d.planoInterno ? `PI: ${d.planoInterno}` : ''),
          valor: Number(d.valor) || 0,
          dimensao: d.dimensao,
          origem: d.origemRecurso,
          raw: d,
        };
      });

    const empenhoEvents: NotificationItem[] = empenhos
      .map((e) => {
        const docDate = parseDate(e.dataEmpenho);
        const createdDate = parseDate(e.createdAt);
        // O CSV SIAFI sem emissão cadastra YYYY-01-01 como data provisória.
        const isSiafiPlaceholder = Boolean(e.ultimaAtualizacaoSiafi)
          && /^\d{4}NE\d+$/i.test(e.numero)
          && docDate.toISOString().slice(0, 10) === `${e.numero.slice(0, 4)}-01-01`;
        const effectiveDate = docDate.getTime() > 0 && !isSiafiPlaceholder ? docDate : createdDate;

        return {
          id: `emp-${e.id || e.numero}`,
          type: 'empenho' as const,
          date: effectiveDate,
          createdAt: createdDate,
          documentDate: effectiveDate,
          title: e.numero,
          subtitle: e.favorecidoNome || 'Favorecido não informado',
          description: e.descricao || '',
          valor: Number(e.valor) || 0,
          dimensao: e.dimensao,
          status: e.status || 'pendente',
          raw: e,
        };
      });

    const requisicaoEvents: NotificationItem[] = requisicoes
      .filter((r) => r.status === 'enviada_fornecedor' || r.status === 'review' || r.status === 'approved')
      .map((r) => {
        const docDate = parseDate(r.updatedAt);
        const createdDate = parseDate(r.createdAt);
        const effectiveDate = docDate.getTime() > 0 ? docDate : createdDate;

        const empenhoLabels = r.empenhos?.length
          ? r.empenhos.map((e) => e.empenhoNumero).filter(Boolean).join(', ')
          : r.empenhoNumero || '';

        return {
          id: `req-${r.id || r.number}`,
          type: 'requisicao' as const,
          date: effectiveDate,
          createdAt: createdDate,
          documentDate: effectiveDate,
          title: r.number ? `Requisição ${r.number}` : 'Requisição de Compra',
          subtitle: r.createdByEmail ? `Criador: ${r.createdByEmail}` : 'Enviada ao Fornecedor',
          description: r.title || (empenhoLabels ? `Empenho(s): ${empenhoLabels}` : (r.contratoNumero ? `Contrato: ${r.contratoNumero}` : '')),
          valor: Number(r.totalValue) || 0,
          status: r.status,
          raw: r,
        };
      });

    const irpStatusNotificationEvents: NotificationItem[] = irpEventos.map((ev) => {
      const detected = parseDate(ev.detectedAt);
      const transicao = ev.situacaoAnterior
        ? `${ev.situacaoAnterior} → ${ev.situacaoNova}`
        : `Situação: ${ev.situacaoNova}`;
      const orgao = ev.nomeUasgGerenciadora || `UASG ${ev.uasgGerenciadora}`;

      return {
        id: `irp-${ev.id}`,
        type: 'irp-status' as const,
        date: detected,
        createdAt: detected,
        documentDate: detected,
        title: `IRP ${ev.numeroIrp}`,
        subtitle: transicao,
        description: ev.titulo ? `${orgao} · ${ev.titulo}` : orgao,
        valor: 0,
        status: ev.situacaoNova,
        raw: ev,
      };
    });

    // Selecionar os mais recentes somente depois de ordenar todas as categorias.
    return sortNotificationEvents(
      empenhoEvents,
      descentralizacaoEvents,
      requisicaoEvents,
      irpStatusNotificationEvents,
      MAX_EVENTS,
    );
  }, [empenhos, descentralizacoes, requisicoes, irpEventos]);

  // Contagem de itens não lidos dentre os últimos eventos
  const unreadCount = useMemo(() => {
    if (lastReadTimestamp === 0) return Math.min(allNotifications.length, MAX_EVENTS);
    return allNotifications.filter((item) => item.date.getTime() > lastReadTimestamp).length;
  }, [allNotifications, lastReadTimestamp]);

  const hasUnread = unreadCount > 0;

  const markAllAsRead = () => {
    // Cobre também eventos com horário à frente do relógio desta máquina.
    const newest = allNotifications.reduce((max, item) => Math.max(max, item.date.getTime()), 0);
    const now = Math.max(Date.now(), newest);
    setLastReadTimestamp(now);
    try {
      localStorage.setItem(STORAGE_KEY, now.toString());
    } catch {
      // Ignorar falha de storage local
    }
    notificationReadsService.setLastRead(now).catch(() => {
      // A marcação local já foi salva; o servidor é sincronizado na próxima vez.
    });
  };

  const handleEmpenhoClick = (empenho: Empenho) => {
    setSelectedEmpenho(empenho);
    setIsEmpenhoDialogOpen(true);
    setIsOpen(false);
  };

  const handleDescentralizacaoClick = () => {
    setIsOpen(false);
    navigate('/descentralizacoes');
  };

  const handleRequisicaoClick = () => {
    setIsOpen(false);
    navigate('/requisicao-compra');
  };

  const handleIrpEventoClick = (evento: IrpStatusEvento) => {
    setIsOpen(false);
    navigate(`/irps?irp=${encodeURIComponent(evento.key)}`);
  };

  return (
    <>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              'p-1.5 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
              isOpen && 'bg-muted text-foreground',
              className,
            )}
            title={hasUnread ? `Central de Notificações (${unreadCount} não lida${unreadCount > 1 ? 's' : ''})` : 'Central de Notificações'}
            aria-label={hasUnread ? `Abrir central de notificações (${unreadCount} não lida${unreadCount > 1 ? 's' : ''})` : 'Abrir central de notificações'}
          >
            <Bell className="w-4 h-4 md:w-4.5 md:h-4.5" />
            {hasUnread && (
              <span
                data-testid="notification-unread-badge"
                className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-primary text-primary-foreground font-bold text-[10px] leading-none border-2 border-card shadow-xs select-none pointer-events-none"
                title={`${unreadCount} novidade(s)`}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={16}
          className="w-[360px] sm:w-[420px] max-w-[calc(100vw-24px)] p-0 border-border bg-card overflow-hidden"
        >
          {/* Cabeçalho enxuto em 1 linha (sem sino duplicado) */}
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border bg-muted/50">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-foreground shrink-0">Notificações</h3>
              {hasUnread ? (
                <Badge variant="brand" className="text-[10px] px-1.5 py-0 h-4 font-bold shrink-0">
                  {unreadCount} nova{unreadCount > 1 ? 's' : ''}
                </Badge>
              ) : null}
              <span className="text-[11px] text-muted-foreground truncate">
                · Últimos {MAX_EVENTS} eventos
              </span>
            </div>

            {hasUnread && (
              <Button
                variant="ghost"
                size="sm"
                onClick={markAllAsRead}
                className="h-7 text-xs px-2 text-primary hover:bg-accent gap-1 shrink-0"
                title="Marcar todas como lidas"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline text-[11px]">Marcar lidas</span>
              </Button>
            )}
          </div>

          {/* Lista cronológica de notificações (overflow-x-hidden + scrollbar-thin preserva truncate) */}
          <div className="max-h-[390px] overflow-y-auto overflow-x-hidden scrollbar-thin divide-y divide-border/60">
            {allNotifications.length === 0 ? (
              <div className="py-8 text-center px-4 space-y-2">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
                  <Sparkles className="w-5 h-5 opacity-60" />
                </div>
                <p className="text-xs font-semibold text-foreground">Nenhum evento encontrado</p>
                <p className="text-[11px] text-muted-foreground">
                  Não há movimentações orçamentárias ou requisições recentes para exibir.
                </p>
              </div>
            ) : (
              <div>
                {allNotifications.map((item) => {
                  const isUnread = lastReadTimestamp === 0 || item.date.getTime() > lastReadTimestamp;

                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (item.type === 'empenho') {
                          handleEmpenhoClick(item.raw as Empenho);
                        } else if (item.type === 'requisicao') {
                          handleRequisicaoClick();
                        } else if (item.type === 'irp-status') {
                          handleIrpEventoClick(item.raw);
                        } else {
                          handleDescentralizacaoClick();
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (item.type === 'empenho') {
                            handleEmpenhoClick(item.raw as Empenho);
                          } else if (item.type === 'requisicao') {
                            handleRequisicaoClick();
                          } else if (item.type === 'irp-status') {
                            handleIrpEventoClick(item.raw);
                          } else {
                            handleDescentralizacaoClick();
                          }
                        }
                      }}
                      className={cn(
                        'group relative flex items-start gap-2.5 px-4 py-2.5 border-b border-border/50 last:border-b-0 transition-colors text-left cursor-pointer hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                        isUnread ? 'bg-accent/35' : 'bg-card',
                      )}
                    >
                      {/* Conteúdo */}
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-foreground truncate group-hover:text-primary transition-colors">
                            {item.title}
                          </span>

                          <div className="flex items-center gap-1 shrink-0">
                            {item.type === 'descentralizacao' && (
                              <Badge variant="success" className="text-[9px] px-1.5 py-0 h-4 font-semibold shrink-0 whitespace-nowrap">
                                NC
                              </Badge>
                            )}
                            {item.type === 'requisicao' && (
                              <Badge
                                variant="warning"
                                className="text-[9px] px-1.5 py-0 h-4 uppercase tracking-wider font-semibold shrink-0 whitespace-nowrap"
                              >
                                Enviada
                              </Badge>
                            )}
                            {item.type === 'irp-status' && (
                              <Badge
                                variant="brand"
                                className="text-[9px] px-1.5 py-0 h-4 uppercase tracking-wider font-semibold shrink-0 whitespace-nowrap"
                              >
                                IRP
                              </Badge>
                            )}
                          </div>
                        </div>

                        <p className="text-[11px] text-foreground/85 font-medium truncate">
                          {item.subtitle}
                        </p>

                        {item.description && (
                          <p className="text-[11px] text-muted-foreground truncate">
                            {item.description}
                          </p>
                        )}

                        <div className="flex items-center justify-between pt-1 gap-2 text-[10px] text-muted-foreground">
                          {item.type === 'irp-status' ? (
                            <span className="font-mono text-[11px] font-semibold text-primary shrink-0">
                              UASG {item.raw.uasgGerenciadora}
                            </span>
                          ) : (
                            <span className="font-bold text-xs text-foreground font-mono tabular-nums shrink-0">
                              {formatCurrency(item.valor)}
                            </span>
                          )}

                          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                            {item.dimensao && (
                              <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-medium shrink-0">
                                {item.dimensao.split(' - ')[0] || item.dimensao}
                              </span>
                            )}
                            <span className="flex items-center gap-1 shrink-0 text-[10px] whitespace-nowrap">
                              <Calendar className="w-3 h-3 opacity-60 shrink-0" />
                              {formatNotificationDate(item.documentDate || item.date)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Ponto indicador de não lido na linha */}
                      {isUnread && (
                        <div className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 self-center" />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* Modal para inspeção direta de empenho */}
      {selectedEmpenho && (
        <EmpenhoDialog
          open={isEmpenhoDialogOpen}
          onOpenChange={setIsEmpenhoDialogOpen}
          empenho={selectedEmpenho}
          atividades={atividades}
          onSave={onSaveEmpenho ? (id, data) => onSaveEmpenho(id, data) : () => {}}
        />
      )}
    </>
  );
}
