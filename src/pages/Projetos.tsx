import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, ChevronRight, Loader2, Paperclip, Wallet } from 'lucide-react';
import { toast } from 'sonner';

import { LoadingState } from '@/components/design-system/LoadingState';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { CronogramaTab } from '@/components/projetos/CronogramaTab';
import { IndicadoresTab } from '@/components/projetos/IndicadoresTab';
import {
  EmptyNote,
  KpiTile,
  ProgressRow,
  SemaforoBadge,
  useInvalidatePrograma,
  useProgramaQuery,
} from '@/components/projetos/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  diasParaFim,
  formatBRL,
  formatBRLCurto,
  formatDateBR,
  motivoSemaforo,
  parseValorBR,
  percentualTempo,
  resumirProjeto,
  semaforo,
  situacaoMeta,
  toIsoDate,
  type ProjetoParcela,
} from '@/lib/projetos';
import { atualizarParcela, PROGRAMA_PADRAO } from '@/services/projetos';

function ParcelaDialog({ parcela, onClose }: { parcela: ProjetoParcela; onClose: () => void }) {
  const invalidate = useInvalidatePrograma(PROGRAMA_PADRAO);
  const [recebida, setRecebida] = useState(parcela.recebida_em ?? toIsoDate(new Date()));
  const [valor, setValor] = useState(String(parcela.valor_recebido ?? parcela.valor_previsto).replace('.', ','));
  const [documento, setDocumento] = useState(parcela.documento ?? '');
  const [saving, setSaving] = useState(false);
  const valorNum = parseValorBR(valor);

  const salvar = async (limpar = false) => {
    setSaving(true);
    try {
      await atualizarParcela(
        parcela.id,
        limpar
          ? { recebida_em: null, valor_recebido: null, documento: null }
          : { recebida_em: recebida || null, valor_recebido: Number.isFinite(valorNum) ? valorNum : null, documento: documento.trim() || null },
      );
      await invalidate();
      toast.success('Parcela atualizada.');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle>{parcela.numero}ª parcela</DialogTitle>
          <DialogDescription>
            Prevista para {parcela.previsao_rotulo ?? formatDateBR(parcela.previsao)}: {formatBRL(parcela.valor_previsto)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="parc-data">Recebida em</Label>
              <Input id="parc-data" type="date" value={recebida} onChange={(event) => setRecebida(event.target.value)} className="text-base sm:text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="parc-valor">Valor (R$)</Label>
              <Input id="parc-valor" inputMode="decimal" value={valor} onChange={(event) => setValor(event.target.value)} className="text-base sm:text-sm" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="parc-doc">Documento (OB, NE, ofício)</Label>
            <Input id="parc-doc" value={documento} onChange={(event) => setDocumento(event.target.value)} maxLength={200} className="text-base sm:text-sm" />
          </div>
        </div>
        <DialogFooter className="mt-2 flex-row flex-wrap gap-2 sm:justify-end">
          {parcela.recebida_em ? (
            <Button type="button" variant="ghost" className="h-10" disabled={saving} onClick={() => void salvar(true)}>
              Desmarcar
            </Button>
          ) : null}
          <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="h-10 flex-1 sm:flex-none" disabled={saving || !Number.isFinite(valorNum)} onClick={() => void salvar()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Marcar recebida
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Projetos() {
  const { data, isLoading, error } = useProgramaQuery(PROGRAMA_PADRAO);
  const [parcelaEditando, setParcelaEditando] = useState<ProjetoParcela | null>(null);
  const hoje = useMemo(() => new Date(), []);

  const eixos = useMemo(() => {
    if (!data) return [];
    return data.projetos.map((projeto) => {
      const metas = data.metas.filter((meta) => meta.projeto_id === projeto.id);
      const resumo = resumirProjeto({
        metas,
        entregas: data.entregas,
        orcamento: data.orcamento.filter((item) => item.projeto_id === projeto.id),
        lancamentos: data.lancamentos.filter((lanc) => lanc.projeto_id === projeto.id),
        hoje,
      });
      return { projeto, resumo, sinal: semaforo(resumo) };
    });
  }, [data, hoje]);

  const atencao = useMemo(() => {
    if (!data) return [];
    const codigoEixo = new Map(data.projetos.map((projeto) => [projeto.id, projeto.codigo]));
    const itens: { key: string; tone: 'danger' | 'warning' | 'info'; texto: string; href: string }[] = [];
    data.metas.forEach((meta) => {
      const lista = data.entregas.filter((entrega) => entrega.meta_id === meta.id);
      const situacao = situacaoMeta(meta, lista, hoje);
      const eixo = codigoEixo.get(meta.projeto_id) ?? '';
      const href = `/projetos/${eixo}`;
      const dias = diasParaFim(meta.fim_previsto, hoje);
      const inicioDias = diasParaFim(meta.inicio_previsto, hoje);
      if (situacao === 'atrasada') {
        itens.push({ key: `${meta.id}-atr`, tone: 'danger', texto: `${meta.codigo} ${eixo} atrasada desde ${formatDateBR(meta.fim_previsto)}`, href });
      } else if (situacao !== 'concluida' && situacao !== 'suspensa' && dias >= 0 && dias <= 30) {
        itens.push({ key: `${meta.id}-vence`, tone: 'warning', texto: `${meta.codigo} ${eixo} vence em ${dias} dia${dias === 1 ? '' : 's'}`, href });
      } else if (situacao === 'prevista' && inicioDias >= 0 && inicioDias <= 30) {
        itens.push({ key: `${meta.id}-inicio`, tone: 'info', texto: `${meta.codigo} ${eixo} começa em ${formatDateBR(meta.inicio_previsto)}`, href });
      }
    });
    const semEvidencia = data.entregas.filter((entrega) => entrega.concluida && !entrega.evidencia_url).length;
    if (semEvidencia > 0) {
      itens.push({
        key: 'sem-evidencia',
        tone: 'warning',
        texto: `${semEvidencia} entrega${semEvidencia === 1 ? '' : 's'} concluída${semEvidencia === 1 ? '' : 's'} sem evidência`,
        href: '/projetos',
      });
    }
    data.parcelas.forEach((parcela) => {
      if (!parcela.recebida_em && diasParaFim(parcela.previsao, hoje) < 0) {
        itens.push({ key: `parc-${parcela.id}`, tone: 'danger', texto: `${parcela.numero}ª parcela prevista para ${parcela.previsao_rotulo ?? formatDateBR(parcela.previsao)} ainda não recebida`, href: '/projetos' });
      }
    });
    const ordem = { danger: 0, warning: 1, info: 2 };
    return itens.sort((a, b) => ordem[a.tone] - ordem[b.tone]);
  }, [data, hoje]);

  if (isLoading) return <LoadingState label="Carregando projetos" />;

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Projetos" />
        <SectionPanel>
          <EmptyNote>{error instanceof Error ? error.message : 'Nenhum programa cadastrado ou sem acesso.'}</EmptyNote>
        </SectionPanel>
      </div>
    );
  }

  const { programa } = data;
  const global = data.orcamento.reduce((sum, item) => sum + item.valor_previsto, 0);
  const executado = data.lancamentos.reduce((sum, lanc) => sum + lanc.valor, 0);
  const recebido = data.parcelas.reduce((sum, parcela) => sum + (parcela.valor_recebido ?? 0), 0);
  const entregasFeitas = data.entregas.filter((entrega) => entrega.concluida).length;
  const tempo = percentualTempo(programa.inicio, programa.fim, hoje);
  const metasComEixo = data.metas.map((meta) => ({ ...meta, eixo: data.projetos.find((projeto) => projeto.id === meta.projeto_id)?.codigo }));
  const indicadoresInstitucionais = data.indicadores.filter((indicador) => !indicador.projeto_id);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title={programa.nome}
        description={`${formatDateBR(programa.inicio)} a ${formatDateBR(programa.fim)} · ${data.projetos.map((projeto) => projeto.codigo).join(', ')}`}
      />

      <div>
        <h2 className="text-lg font-semibold text-foreground">{programa.nome}</h2>
        <p className="text-xs text-muted-foreground">
          Vigência de {formatDateBR(programa.inicio)} a {formatDateBR(programa.fim)} · {Math.round(tempo)}% do prazo decorrido
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <KpiTile label="Valor global" value={formatBRLCurto(global)} hint={`inclui DOA ${programa.fundacao ?? ''} de ${programa.doa_percentual}%`} />
        <KpiTile label="Executado" value={formatBRLCurto(executado)} hint={global ? `${Math.round((executado / global) * 100)}% do global` : undefined} />
        <KpiTile label="Recebido" value={formatBRLCurto(recebido)} hint={`${data.parcelas.filter((p) => p.recebida_em).length} de ${data.parcelas.length} parcelas`} />
        <KpiTile label="Entregas" value={`${entregasFeitas} de ${data.entregas.length}`} hint={`${Math.round((entregasFeitas / Math.max(data.entregas.length, 1)) * 100)}% concluídas`} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {eixos.map(({ projeto, resumo, sinal }) => (
          <Link
            key={projeto.id}
            to={`/projetos/${projeto.codigo}`}
            className="group block space-y-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-base font-semibold text-foreground">{projeto.nome}</p>
                <p className="text-xs text-muted-foreground">{motivoSemaforo(resumo)}</p>
              </div>
              <div className="flex items-center gap-1">
                <SemaforoBadge value={sinal} />
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" aria-hidden />
              </div>
            </div>
            <div className="space-y-2">
              <ProgressRow label={`Entregas (${resumo.entregasFeitas}/${resumo.entregasTotal})`} value={resumo.fisico} tone="success" />
              <ProgressRow label={`Gasto (${formatBRLCurto(resumo.executado)} de ${formatBRLCurto(resumo.orcado)})`} value={resumo.financeiro} tone="primary" />
              <ProgressRow label="Prazo decorrido" value={resumo.tempo} tone="muted" />
            </div>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionPanel title="Precisa de atenção">
          {atencao.length === 0 ? (
            <EmptyNote>Nada pendente nos próximos 30 dias.</EmptyNote>
          ) : (
            <ul className="divide-y divide-border">
              {atencao.slice(0, 12).map((item) => (
                <li key={item.key}>
                  <Link to={item.href} className="flex items-center gap-3 py-2.5 text-sm hover:text-primary">
                    {item.tone === 'danger' ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
                    ) : item.key === 'sem-evidencia' ? (
                      <Paperclip className="h-4 w-4 shrink-0 text-warning" aria-hidden />
                    ) : (
                      <CalendarClock className={item.tone === 'warning' ? 'h-4 w-4 shrink-0 text-warning' : 'h-4 w-4 shrink-0 text-info'} aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">{item.texto}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionPanel>

        <SectionPanel title="Desembolso" description={`Parcelas repassadas à ${programa.fundacao ?? 'fundação'}. Toque para marcar como recebida.`}>
          <ul className="divide-y divide-border">
            {data.parcelas.map((parcela) => (
              <li key={parcela.id}>
                <button type="button" className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setParcelaEditando(parcela)}>
                  <Wallet className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{parcela.numero}ª parcela</span>
                    <span className="block text-xs text-muted-foreground">
                      {parcela.recebida_em
                        ? `Recebida em ${formatDateBR(parcela.recebida_em)}${parcela.documento ? ` · ${parcela.documento}` : ''}`
                        : `Prevista: ${parcela.previsao_rotulo ?? formatDateBR(parcela.previsao)}`}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-mono text-sm font-semibold tabular-nums">{formatBRL(parcela.valor_recebido ?? parcela.valor_previsto)}</span>
                    <Badge variant={parcela.recebida_em ? 'success' : 'default'} className="mt-0.5">
                      {parcela.recebida_em ? 'Recebida' : 'A receber'}
                    </Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </SectionPanel>
      </div>

      <SectionPanel title="Cronograma consolidado" description="Metas dos três eixos ao longo da vigência.">
        <CronogramaTab programa={programa} metas={metasComEixo} entregas={data.entregas} hoje={hoje} />
      </SectionPanel>

      {indicadoresInstitucionais.length ? (
        <SectionPanel title="Indicadores institucionais">
          <IndicadoresTab indicadores={indicadoresInstitucionais} programaCodigo={programa.codigo} />
        </SectionPanel>
      ) : null}

      {parcelaEditando ? <ParcelaDialog parcela={parcelaEditando} onClose={() => setParcelaEditando(null)} /> : null}
    </div>
  );
}
