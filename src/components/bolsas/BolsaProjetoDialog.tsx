import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { BOLSA_TIPO_LABEL, formatarMoeda, type BolsaProjeto, type BolsaTipo } from '@/lib/bolsas';
import { bolsasService, type ProjetoInput } from '@/services/bolsasService';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projeto?: BolsaProjeto | null;
  /** Soma das parcelas não canceladas do projeto: o orçamento não pode ficar abaixo dela. */
  previsto?: number;
  onSaved: (projeto: BolsaProjeto) => void;
};

const vazio: ProjetoInput = {
  titulo: '',
  tipo: 'extensao',
  edital: '',
  processo_suap: '',
  empenho: '',
  vigencia_inicio: null,
  vigencia_fim: null,
  orientador_nome: '',
  orientador_matricula: '',
  orientador_email: '',
  orcamento_total: 0,
  situacao: 'ativo',
  observacoes: '',
};

function paraInput(projeto?: BolsaProjeto | null): ProjetoInput {
  if (!projeto) return vazio;
  const { id: _id, org_id: _org, campus_uasg: _campus, created_at: _c, updated_at: _u, orientador_user_id: _o, ...resto } = projeto;
  return resto;
}

export function BolsaProjetoDialog({ open, onOpenChange, projeto, previsto = 0, onSaved }: Props) {
  const [form, setForm] = useState<ProjetoInput>(vazio);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (open) setForm(paraInput(projeto));
  }, [open, projeto]);

  const campo = <K extends keyof ProjetoInput>(chave: K, valor: ProjetoInput[K]) => setForm((atual) => ({ ...atual, [chave]: valor }));

  const salvar = async () => {
    if (!form.titulo.trim()) {
      toast.error('Informe o título do projeto.');
      return;
    }
    if (!form.orientador_matricula.trim() && !form.orientador_nome.trim()) {
      toast.error('Informe o orientador (a matrícula SUAP dá acesso a ele).');
      return;
    }
    const novoOrcamento = Number(form.orcamento_total) || 0;
    // Só barra quando o orçamento diminui para baixo do previsto; projeto antigo já estourado ainda pode ser editado.
    if (projeto && novoOrcamento < previsto && novoOrcamento < Number(projeto.orcamento_total)) {
      toast.error(`O orçamento não pode ficar abaixo das parcelas já previstas (${formatarMoeda(previsto)}).`);
      return;
    }
    setSalvando(true);
    try {
      const salvo = await bolsasService.salvarProjeto(
        {
          ...form,
          titulo: form.titulo.trim(),
          orientador_matricula: form.orientador_matricula.replace(/\D/g, ''),
          orcamento_total: Number(form.orcamento_total) || 0,
          vigencia_inicio: form.vigencia_inicio || null,
          vigencia_fim: form.vigencia_fim || null,
        },
        projeto?.id,
      );
      toast.success(projeto ? 'Projeto atualizado.' : 'Projeto cadastrado.');
      onSaved(salvo);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o projeto.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{projeto ? 'Editar projeto' : 'Novo projeto de bolsa'}</DialogTitle>
          <DialogDescription>O orientador entra no SIAGES com a matrícula SUAP e vê só os projetos dele.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bolsa-titulo">Título</Label>
            <Input id="bolsa-titulo" value={form.titulo} onChange={(e) => campo('titulo', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Tipo de bolsa</Label>
            <Select value={form.tipo} onValueChange={(valor) => campo('tipo', valor as BolsaTipo)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(BOLSA_TIPO_LABEL) as BolsaTipo[]).map((tipo) => (
                  <SelectItem key={tipo} value={tipo}>{BOLSA_TIPO_LABEL[tipo]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Situação</Label>
            <Select value={form.situacao} onValueChange={(valor) => campo('situacao', valor as ProjetoInput['situacao'])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ativo">Ativo</SelectItem>
                <SelectItem value="encerrado">Encerrado</SelectItem>
                <SelectItem value="cancelado">Cancelado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-edital">Edital</Label>
            <Input id="bolsa-edital" value={form.edital} onChange={(e) => campo('edital', e.target.value)} placeholder="12/2026" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-processo">Processo no SUAP</Label>
            <Input id="bolsa-processo" value={form.processo_suap} onChange={(e) => campo('processo_suap', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-empenho">Empenho</Label>
            <Input id="bolsa-empenho" value={form.empenho} onChange={(e) => campo('empenho', e.target.value.toUpperCase())} placeholder="2026NE000123" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-orcamento">Orçamento total (R$)</Label>
            <Input
              id="bolsa-orcamento"
              type="number"
              min={0}
              step="0.01"
              value={form.orcamento_total}
              onChange={(e) => campo('orcamento_total', Number(e.target.value))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-inicio">Início da vigência</Label>
            <Input id="bolsa-inicio" type="date" value={form.vigencia_inicio ?? ''} onChange={(e) => campo('vigencia_inicio', e.target.value || null)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-fim">Fim da vigência</Label>
            <Input id="bolsa-fim" type="date" value={form.vigencia_fim ?? ''} onChange={(e) => campo('vigencia_fim', e.target.value || null)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bolsa-orientador">Orientador</Label>
            <Input id="bolsa-orientador" value={form.orientador_nome} onChange={(e) => campo('orientador_nome', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-orientador-matricula">Matrícula SUAP do orientador</Label>
            <Input
              id="bolsa-orientador-matricula"
              inputMode="numeric"
              value={form.orientador_matricula}
              onChange={(e) => campo('orientador_matricula', e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsa-orientador-email">E-mail do orientador</Label>
            <Input id="bolsa-orientador-email" type="email" value={form.orientador_email} onChange={(e) => campo('orientador_email', e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bolsa-obs">Observações</Label>
            <Textarea id="bolsa-obs" rows={2} value={form.observacoes} onChange={(e) => campo('observacoes', e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="button" onClick={() => void salvar()} disabled={salvando}>
            {salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
