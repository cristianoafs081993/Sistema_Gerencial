import { useMemo, useState } from 'react';
import { Building2, Lightbulb, Loader2, Plus, Snowflake, Trash2, Wrench, Zap } from 'lucide-react';
import { toast } from 'sonner';

import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { UNIDADE_STATUS_LABELS, UNIDADE_STATUS_ORDER, resumirUnidades, type Projeto, type ProjetoUnidade, type UnidadeStatus } from '@/lib/projetos';
import { excluirUnidade, salvarUnidade } from '@/services/projetos';

import { EmptyNote, KpiTile, ProgressRow, useInvalidatePrograma } from './shared';

const STATUS_BADGE: Record<UnidadeStatus, 'default' | 'info' | 'warning' | 'brand' | 'success'> = {
  nao_iniciada: 'default',
  diagnostico: 'info',
  instalacao: 'warning',
  testes: 'brand',
  implantada: 'success',
};

const OUTRA = '__outra__';

function toInt(value: string) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function UnidadeDialog({ projeto, unidade, usadas, programaCodigo, onClose }: { projeto: Projeto; unidade: ProjetoUnidade | null; usadas: Set<string>; programaCodigo: string; onClose: () => void }) {
  const invalidate = useInvalidatePrograma(programaCodigo);
  const campusInicial = unidade?.campus_uasg && IFRN_CAMPUSES.some((c) => c.codigo === unidade.campus_uasg) ? unidade.campus_uasg : unidade ? OUTRA : '';
  const [campus, setCampus] = useState<string>(campusInicial);
  const [nome, setNome] = useState(unidade?.nome ?? '');
  const [responsavel, setResponsavel] = useState(unidade?.responsavel_local ?? '');
  const [status, setStatus] = useState<UnidadeStatus>(unidade?.status ?? 'nao_iniciada');
  const [acPrev, setAcPrev] = useState(String(unidade?.ac_previstos ?? ''));
  const [acAuto, setAcAuto] = useState(String(unidade?.ac_automatizados ?? ''));
  const [luzPrev, setLuzPrev] = useState(String(unidade?.iluminacao_prevista ?? ''));
  const [luzAuto, setLuzAuto] = useState(String(unidade?.iluminacao_automatizada ?? ''));
  const [eletricista, setEletricista] = useState(unidade?.eletricista_contratado ?? false);
  const [obs, setObs] = useState(unidade?.observacao ?? '');
  const [saving, setSaving] = useState(false);

  const escolherCampus = (value: string) => {
    setCampus(value);
    if (value !== OUTRA) setNome(IFRN_CAMPUSES.find((c) => c.codigo === value)?.nome ?? '');
  };

  const salvar = async () => {
    if (nome.trim().length < 2) {
      toast.error('Informe o nome da unidade.');
      return;
    }
    setSaving(true);
    try {
      await salvarUnidade(
        {
          projeto_id: projeto.id,
          nome: nome.trim(),
          campus_uasg: campus && campus !== OUTRA ? campus : null,
          responsavel_local: responsavel.trim() || null,
          status,
          ac_previstos: toInt(acPrev),
          ac_automatizados: toInt(acAuto),
          iluminacao_prevista: toInt(luzPrev),
          iluminacao_automatizada: toInt(luzAuto),
          eletricista_contratado: eletricista,
          observacao: obs.trim() || null,
        },
        unidade?.id,
      );
      await invalidate();
      toast.success('Unidade salva.');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle>{unidade ? unidade.nome : 'Adicionar unidade'}</DialogTitle>
          <DialogDescription>Implantação do {projeto.nome} nesta unidade.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Unidade</Label>
            <Select value={campus} onValueChange={escolherCampus}>
              <SelectTrigger className="h-10 text-base sm:text-sm">
                <SelectValue placeholder="Escolha o campus" />
              </SelectTrigger>
              <SelectContent>
                {IFRN_CAMPUSES.filter((c) => !usadas.has(c.codigo) || c.codigo === unidade?.campus_uasg).map((c) => (
                  <SelectItem key={c.codigo} value={c.codigo}>
                    {c.nome}
                  </SelectItem>
                ))}
                <SelectItem value={OUTRA}>Outra (digitar nome)</SelectItem>
              </SelectContent>
            </Select>
            {campus === OUTRA ? <Input value={nome} onChange={(event) => setNome(event.target.value)} maxLength={120} placeholder="Nome da unidade" className="text-base sm:text-sm" /> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="un-resp">Responsável local</Label>
            <Input id="un-resp" value={responsavel} onChange={(event) => setResponsavel(event.target.value)} maxLength={200} className="text-base sm:text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label>Etapa</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as UnidadeStatus)}>
              <SelectTrigger className="h-10 text-base sm:text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UNIDADE_STATUS_ORDER.map((value) => (
                  <SelectItem key={value} value={value}>
                    {UNIDADE_STATUS_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="un-acp">Ar-cond. previstos</Label>
              <Input id="un-acp" inputMode="numeric" value={acPrev} onChange={(event) => setAcPrev(event.target.value)} className="text-base sm:text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="un-aca">Automatizados</Label>
              <Input id="un-aca" inputMode="numeric" value={acAuto} onChange={(event) => setAcAuto(event.target.value)} className="text-base sm:text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="un-lp">Pontos de luz previstos</Label>
              <Input id="un-lp" inputMode="numeric" value={luzPrev} onChange={(event) => setLuzPrev(event.target.value)} className="text-base sm:text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="un-la">Automatizados</Label>
              <Input id="un-la" inputMode="numeric" value={luzAuto} onChange={(event) => setLuzAuto(event.target.value)} className="text-base sm:text-sm" />
            </div>
          </div>
          <label className="flex items-center gap-3 rounded-lg border border-border p-3">
            <Checkbox checked={eletricista} onCheckedChange={(value) => setEletricista(value === true)} />
            <span className="text-sm">Eletricista contratado (adequações elétricas)</span>
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="un-obs">Observação</Label>
            <Textarea id="un-obs" rows={2} value={obs} onChange={(event) => setObs(event.target.value)} maxLength={2000} className="text-base sm:text-sm" />
          </div>
        </div>
        <DialogFooter className="mt-2 flex-row gap-2 sm:justify-end">
          <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="h-10 flex-1 sm:flex-none" disabled={saving} onClick={() => void salvar()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Filtro = UnidadeStatus | 'todas';

export function UnidadesTab({ projeto, unidades, programaCodigo }: { projeto: Projeto; unidades: ProjetoUnidade[]; programaCodigo: string }) {
  const invalidate = useInvalidatePrograma(programaCodigo);
  const [dialog, setDialog] = useState<{
    unidade: ProjetoUnidade | null;
  } | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const resumo = useMemo(() => resumirUnidades(unidades, projeto.unidades_previstas), [unidades, projeto.unidades_previstas]);
  const usadas = useMemo(() => new Set(unidades.map((u) => u.campus_uasg).filter((c): c is string => Boolean(c))), [unidades]);
  const visiveis = filtro === 'todas' ? unidades : unidades.filter((u) => u.status === filtro);

  const excluir = async (unidade: ProjetoUnidade) => {
    if (!window.confirm(`Remover ${unidade.nome} do acompanhamento?`)) return;
    try {
      await excluirUnidade(unidade.id);
      await invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível remover.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <KpiTile icon={Building2} color="#F47230" label="Unidades implantadas" value={`${resumo.implantadas} de ${resumo.previstas}`} hint={`${resumo.cadastradas} cadastradas`} />
        <KpiTile icon={Snowflake} color="#00B7DC" label="Ar-condicionado" value={`${resumo.acAutomatizados} de ${resumo.acPrevistos}`} hint="meta do projeto: 890" />
        <KpiTile icon={Lightbulb} color="#F2A93B" label="Pontos de luz" value={`${resumo.iluminacaoAutomatizada} de ${resumo.iluminacaoPrevista}`} hint="meta do projeto: 890" />
        <KpiTile icon={Wrench} color="#2E9E6A" label="Eletricista contratado" value={`${resumo.comEletricista} de ${resumo.previstas}`} hint="R$ 3.000 por unidade" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="-mx-1 max-w-full overflow-x-auto px-1 pb-1">
          <SegmentedControl<Filtro>
            aria-label="Filtrar por etapa"
            value={filtro}
            onChange={setFiltro}
            options={[
              { value: 'todas', label: 'Todas', count: unidades.length },
              ...UNIDADE_STATUS_ORDER.map((value) => ({
                value,
                label: UNIDADE_STATUS_LABELS[value],
                count: unidades.filter((u) => u.status === value).length,
              })),
            ]}
          />
        </div>
        <Button type="button" size="sm" className="h-9" onClick={() => setDialog({ unidade: null })}>
          <Plus className="h-4 w-4" />
          Adicionar unidade
        </Button>
      </div>

      {unidades.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card">
          <EmptyNote>O documento prevê {projeto.unidades_previstas ?? 'várias'} unidades, mas não lista quais. Adicione cada unidade quando ela for definida.</EmptyNote>
        </div>
      ) : visiveis.length === 0 ? (
        <EmptyNote>Nenhuma unidade nesta etapa.</EmptyNote>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visiveis.map((unidade) => {
            const ac = unidade.ac_previstos ? (unidade.ac_automatizados / unidade.ac_previstos) * 100 : 0;
            const luz = unidade.iluminacao_prevista ? (unidade.iluminacao_automatizada / unidade.iluminacao_prevista) * 100 : 0;
            return (
              <div key={unidade.id} className="space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4">
                <div className="flex items-start gap-2">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDialog({ unidade })}>
                    <p className="text-sm font-semibold text-foreground">{unidade.nome}</p>
                    <p className="text-xs text-muted-foreground">{unidade.responsavel_local || 'Sem responsável local'}</p>
                  </button>
                  <Badge variant={STATUS_BADGE[unidade.status]} className="shrink-0 whitespace-nowrap">
                    {UNIDADE_STATUS_LABELS[unidade.status]}
                  </Badge>
                </div>
                <button type="button" className="block w-full space-y-2 text-left" onClick={() => setDialog({ unidade })}>
                  <ProgressRow label="Ar-condicionado" value={ac} detail={`${unidade.ac_automatizados}/${unidade.ac_previstos}`} tone={ac >= 100 ? 'success' : 'info'} />
                  <ProgressRow label="Iluminação" value={luz} detail={`${unidade.iluminacao_automatizada}/${unidade.iluminacao_prevista}`} tone={luz >= 100 ? 'success' : 'warning'} />
                </button>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Zap className="h-3.5 w-3.5" aria-hidden />
                    {unidade.eletricista_contratado ? 'Eletricista contratado' : 'Eletricista pendente'}
                  </span>
                  <button type="button" className="p-1 hover:text-destructive" aria-label={`Remover ${unidade.nome}`} onClick={() => void excluir(unidade)}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {dialog ? <UnidadeDialog projeto={projeto} unidade={dialog.unidade} usadas={usadas} programaCodigo={programaCodigo} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
