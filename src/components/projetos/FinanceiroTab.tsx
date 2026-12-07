import { useMemo, useState } from 'react';
import { ExternalLink, Landmark, Loader2, PiggyBank, Plus, Trash2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';

import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  execucaoPorNatureza,
  executadoPorItem,
  formatBRL,
  formatBRLCurto,
  formatDateBR,
  parseValorBR,
  toIsoDate,
  type Projeto,
  type ProjetoLancamento,
  type ProjetoMeta,
  type ProjetoOrcamentoItem,
} from '@/lib/projetos';
import { criarLancamento, excluirLancamento } from '@/services/projetos';

import { EmptyNote, KpiTile, ProgressRow, useInvalidatePrograma } from './shared';

type Props = {
  projeto: Projeto;
  metas: ProjetoMeta[];
  orcamento: ProjetoOrcamentoItem[];
  lancamentos: ProjetoLancamento[];
  programaCodigo: string;
};

const NENHUM = '__nenhum__';

function LancamentoDialog({ projeto, metas, orcamento, programaCodigo, onClose }: Omit<Props, 'lancamentos'> & { onClose: () => void }) {
  const invalidate = useInvalidatePrograma(programaCodigo);
  const [data, setData] = useState(toIsoDate(new Date()));
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [itemId, setItemId] = useState<string>(NENHUM);
  const [metaId, setMetaId] = useState<string>(NENHUM);
  const [favorecido, setFavorecido] = useState('');
  const [documento, setDocumento] = useState('');
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const valorNum = parseValorBR(valor);
  const urlInvalida = url.trim() !== '' && !/^https?:\/\//i.test(url.trim());
  const erro =
    descricao.trim().length < 3
      ? 'Descreva o gasto.'
      : !Number.isFinite(valorNum) || valorNum <= 0
        ? 'Informe um valor maior que zero.'
        : !data
          ? 'Informe a data.'
          : urlInvalida
            ? 'O link precisa começar com http:// ou https://'
            : null;

  const salvar = async () => {
    if (erro) return;
    setSaving(true);
    try {
      await criarLancamento({
        projeto_id: projeto.id,
        orcamento_item_id: itemId === NENHUM ? null : itemId,
        meta_id: metaId === NENHUM ? null : metaId,
        data,
        descricao: descricao.trim(),
        valor: Math.round(valorNum * 100) / 100,
        favorecido: favorecido.trim() || null,
        documento: documento.trim() || null,
        evidencia_url: url.trim() || null,
      });
      await invalidate();
      toast.success('Gasto registrado.');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível registrar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle>Registrar gasto · {projeto.nome}</DialogTitle>
          <DialogDescription>Ligue o gasto à rubrica e à meta para a prestação de contas.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lanc-data">Data</Label>
              <Input id="lanc-data" type="date" value={data} onChange={(event) => setData(event.target.value)} className="text-base sm:text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lanc-valor">Valor (R$)</Label>
              <Input id="lanc-valor" inputMode="decimal" placeholder="0,00" value={valor} onChange={(event) => setValor(event.target.value)} className="text-base sm:text-sm" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lanc-desc">Descrição</Label>
            <Input
              id="lanc-desc"
              value={descricao}
              onChange={(event) => setDescricao(event.target.value)}
              maxLength={500}
              placeholder="Ex.: bolsa de dezembro do subcoordenador"
              className="text-base sm:text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Rubrica do orçamento</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger className="h-10 text-base sm:text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUM}>Sem rubrica</SelectItem>
                {orcamento.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Meta</Label>
            <Select value={metaId} onValueChange={setMetaId}>
              <SelectTrigger className="h-10 text-base sm:text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUM}>Sem meta</SelectItem>
                {metas.map((meta) => (
                  <SelectItem key={meta.id} value={meta.id}>
                    {meta.codigo} · {meta.titulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lanc-fav">Favorecido</Label>
              <Input id="lanc-fav" value={favorecido} onChange={(event) => setFavorecido(event.target.value)} maxLength={200} className="text-base sm:text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lanc-doc">Documento</Label>
              <Input id="lanc-doc" value={documento} onChange={(event) => setDocumento(event.target.value)} maxLength={200} placeholder="NF, recibo, OB" className="text-base sm:text-sm" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lanc-url">Link do comprovante</Label>
            <Input id="lanc-url" inputMode="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" className="text-base sm:text-sm" />
          </div>
          {erro && (descricao || valor) ? <p className="text-xs text-destructive">{erro}</p> : null}
        </div>
        <DialogFooter className="mt-2 flex-row gap-2 sm:justify-end">
          <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="h-10 flex-1 sm:flex-none" disabled={saving || Boolean(erro)} onClick={() => void salvar()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FinanceiroTab({ projeto, metas, orcamento, lancamentos, programaCodigo }: Props) {
  const invalidate = useInvalidatePrograma(programaCodigo);
  const [novo, setNovo] = useState(false);
  const [excluindo, setExcluindo] = useState<string | null>(null);

  const naturezas = useMemo(() => execucaoPorNatureza(orcamento, lancamentos), [orcamento, lancamentos]);
  const porItem = useMemo(() => executadoPorItem(lancamentos), [lancamentos]);
  const itemNome = useMemo(() => new Map(orcamento.map((item) => [item.id, item.item])), [orcamento]);
  const metaCodigo = useMemo(() => new Map(metas.map((meta) => [meta.id, meta.codigo])), [metas]);
  const orcado = orcamento.reduce((sum, item) => sum + item.valor_previsto, 0);
  const executado = lancamentos.reduce((sum, lanc) => sum + lanc.valor, 0);

  const excluir = async (lanc: ProjetoLancamento) => {
    if (!window.confirm(`Excluir o gasto "${lanc.descricao}" de ${formatBRL(lanc.valor)}?`)) return;
    setExcluindo(lanc.id);
    try {
      await excluirLancamento(lanc.id);
      await invalidate();
      toast.success('Gasto excluído.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível excluir.');
    } finally {
      setExcluindo(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <KpiTile icon={Landmark} color="#1565C0" label="Orçado" value={formatBRLCurto(orcado)} hint="com DOA" />
        <KpiTile icon={TrendingUp} color="#F47230" label="Executado" value={formatBRLCurto(executado)} hint={orcado ? `${Math.round((executado / orcado) * 100)}%` : undefined} />
        <KpiTile icon={PiggyBank} color={orcado - executado < 0 ? '#D03434' : '#2E9E6A'} label="Saldo" value={formatBRLCurto(orcado - executado)} />
      </div>

      <SectionPanel title="Por natureza de despesa">
        <div className="space-y-3">
          {naturezas.map((linha) => (
            <ProgressRow
              key={linha.natureza}
              label={linha.natureza}
              value={linha.previsto > 0 ? (linha.executado / linha.previsto) * 100 : linha.executado > 0 ? 100 : 0}
              tone={linha.saldo < 0 ? 'danger' : linha.previsto > 0 && linha.executado / linha.previsto > 0.9 ? 'warning' : 'primary'}
              detail={`${formatBRLCurto(linha.executado)} de ${formatBRLCurto(linha.previsto)}`}
            />
          ))}
        </div>
      </SectionPanel>

      <SectionPanel
        title="Gastos registrados"
        actions={
          <Button type="button" size="sm" className="h-9" onClick={() => setNovo(true)}>
            <Plus className="h-4 w-4" />
            Registrar gasto
          </Button>
        }
      >
        {lancamentos.length === 0 ? (
          <EmptyNote>Nenhum gasto registrado ainda.</EmptyNote>
        ) : (
          <ul className="divide-y divide-border">
            {lancamentos.map((lanc) => (
              <li key={lanc.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{lanc.descricao}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                    <span>{formatDateBR(lanc.data)}</span>
                    {lanc.meta_id ? <span>· {metaCodigo.get(lanc.meta_id)}</span> : null}
                    <span>· {lanc.orcamento_item_id ? itemNome.get(lanc.orcamento_item_id) : 'Sem rubrica'}</span>
                    {lanc.favorecido ? <span>· {lanc.favorecido}</span> : null}
                    {lanc.documento ? <span>· {lanc.documento}</span> : null}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-sm font-semibold tabular-nums">{formatBRL(lanc.valor)}</span>
                {lanc.evidencia_url ? (
                  <a href={lanc.evidencia_url} target="_blank" rel="noreferrer" className="shrink-0 p-1 text-muted-foreground hover:text-primary" aria-label="Abrir comprovante">
                    <ExternalLink className="h-4 w-4" />
                  </a>
                ) : null}
                <button
                  type="button"
                  className="shrink-0 p-1 text-muted-foreground hover:text-destructive disabled:opacity-50"
                  aria-label="Excluir gasto"
                  disabled={excluindo === lanc.id}
                  onClick={() => void excluir(lanc)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </SectionPanel>

      <SectionPanel title="Orçamento por item">
        <ul className="divide-y divide-border">
          {orcamento.map((item) => {
            const gasto = porItem.get(item.id) ?? 0;
            const detalhe = [item.quantidade ? `${item.quantidade.toLocaleString('pt-BR')} ×` : null, item.valor_unitario ? formatBRL(item.valor_unitario) : null, item.periodo]
              .filter(Boolean)
              .join(' ');
            return (
              <li key={item.id} className="space-y-1.5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{item.item}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.natureza}
                      {detalhe ? ` · ${detalhe}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm tabular-nums">{formatBRL(item.valor_previsto)}</span>
                </div>
                <ProgressRow label={`Executado ${formatBRL(gasto)}`} value={item.valor_previsto ? (gasto / item.valor_previsto) * 100 : 0} tone={gasto > item.valor_previsto ? 'danger' : 'primary'} />
              </li>
            );
          })}
        </ul>
      </SectionPanel>

      {novo ? <LancamentoDialog projeto={projeto} metas={metas} orcamento={orcamento} programaCodigo={programaCodigo} onClose={() => setNovo(false)} /> : null}
    </div>
  );
}
