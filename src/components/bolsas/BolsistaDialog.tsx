import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  competenciaLabel,
  cpfValido,
  excessoDoOrcamento,
  formatarMoeda,
  planejarParcelas,
  somenteDigitos,
  type BolsaBolsista,
  type BolsaParcela,
} from '@/lib/bolsas';
import { bolsasService, type BolsistaInput } from '@/services/bolsasService';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projetoId: string;
  bolsista?: BolsaBolsista | null;
  parcelasExistentes: BolsaParcela[];
  orcamentoTotal: number;
  onSaved: () => void;
};

const hoje = new Date();
const vazio: BolsistaInput = {
  nome: '',
  matricula: '',
  cpf: '',
  email: '',
  recebe_bolsa: true,
  valor_mensal: 700,
  numero_parcelas: 6,
  inicio_ano: hoje.getFullYear(),
  inicio_mes: hoje.getMonth() + 1,
  banco: '',
  agencia: '',
  conta: '',
  chave_pix: '',
  situacao: 'ativo',
  desligado_em: null,
};

function paraInput(bolsista?: BolsaBolsista | null): BolsistaInput {
  if (!bolsista) return vazio;
  const { id: _id, projeto_id: _p, ...resto } = bolsista;
  return resto;
}

export function BolsistaDialog({ open, onOpenChange, projetoId, bolsista, parcelasExistentes, orcamentoTotal, onSaved }: Props) {
  const [form, setForm] = useState<BolsistaInput>(vazio);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (open) setForm(paraInput(bolsista));
  }, [open, bolsista]);

  const campo = <K extends keyof BolsistaInput>(chave: K, valor: BolsistaInput[K]) => setForm((atual) => ({ ...atual, [chave]: valor }));

  const previa = useMemo(
    () => planejarParcelas(form, bolsista ? parcelasExistentes.filter((parcela) => parcela.bolsista_id === bolsista.id) : []),
    [form, bolsista, parcelasExistentes],
  );

  const excesso = useMemo(
    () => excessoDoOrcamento(orcamentoTotal, parcelasExistentes, previa, bolsista?.id),
    [orcamentoTotal, parcelasExistentes, previa, bolsista],
  );

  const salvar = async () => {
    if (!form.nome.trim()) {
      toast.error('Informe o nome do bolsista.');
      return;
    }
    const cpf = somenteDigitos(form.cpf);
    if (cpf && !cpfValido(cpf)) {
      toast.error('O CPF não é válido.');
      return;
    }
    if (form.recebe_bolsa && (!form.valor_mensal || !form.numero_parcelas)) {
      toast.error('Informe o valor e a quantidade de bolsas.');
      return;
    }
    if (excesso > 0) {
      toast.error(`As parcelas passariam o orçamento do projeto em ${formatarMoeda(excesso)}. Reduza o valor ou a quantidade de bolsas.`);
      return;
    }
    setSalvando(true);
    try {
      await bolsasService.salvarBolsista(
        projetoId,
        {
          ...form,
          nome: form.nome.trim(),
          cpf,
          valor_mensal: Number(form.valor_mensal) || 0,
          numero_parcelas: form.recebe_bolsa ? Number(form.numero_parcelas) || 0 : 0,
          desligado_em: form.situacao === 'ativo' ? null : form.desligado_em || new Date().toISOString().slice(0, 10),
        },
        bolsista?.id,
      );
      toast.success(bolsista ? 'Bolsista atualizado e parcelas refeitas.' : 'Bolsista incluído e parcelas previstas.');
      onSaved();
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o bolsista.');
    } finally {
      setSalvando(false);
    }
  };

  const anos = [hoje.getFullYear() - 1, hoje.getFullYear(), hoje.getFullYear() + 1, hoje.getFullYear() + 2];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{bolsista ? 'Editar bolsista' : 'Incluir bolsista'}</DialogTitle>
          <DialogDescription>CPF, conta e chave Pix só aparecem para a coordenação e para a COFIN.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bolsista-nome">Nome</Label>
            <Input id="bolsista-nome" value={form.nome} onChange={(e) => campo('nome', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsista-matricula">Matrícula</Label>
            <Input id="bolsista-matricula" value={form.matricula} onChange={(e) => campo('matricula', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bolsista-cpf">CPF</Label>
            <Input id="bolsista-cpf" inputMode="numeric" value={form.cpf} onChange={(e) => campo('cpf', e.target.value)} />
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Switch id="bolsista-recebe" checked={form.recebe_bolsa} onCheckedChange={(valor) => campo('recebe_bolsa', valor)} />
            <Label htmlFor="bolsista-recebe">Recebe bolsa</Label>
          </div>
          {form.recebe_bolsa ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="bolsista-valor">Valor de cada bolsa (R$)</Label>
                <Input id="bolsista-valor" type="number" min={0} step="0.01" value={form.valor_mensal} onChange={(e) => campo('valor_mensal', Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bolsista-qtd">Quantidade de bolsas</Label>
                <Input id="bolsista-qtd" type="number" min={0} max={60} value={form.numero_parcelas} onChange={(e) => campo('numero_parcelas', Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <Label>Mês da primeira bolsa</Label>
                <div className="flex gap-2">
                  <Select value={String(form.inicio_mes ?? '')} onValueChange={(valor) => campo('inicio_mes', Number(valor))}>
                    <SelectTrigger><SelectValue placeholder="Mês" /></SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 12 }, (_, indice) => (
                        <SelectItem key={indice + 1} value={String(indice + 1)}>{competenciaLabel(2000, indice + 1).slice(0, 3)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={String(form.inicio_ano ?? '')} onValueChange={(valor) => campo('inicio_ano', Number(valor))}>
                    <SelectTrigger><SelectValue placeholder="Ano" /></SelectTrigger>
                    <SelectContent>
                      {anos.map((ano) => <SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Situação</Label>
                <Select value={form.situacao} onValueChange={(valor) => campo('situacao', valor as BolsistaInput['situacao'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ativo">Ativo</SelectItem>
                    <SelectItem value="desligado">Desligado</SelectItem>
                    <SelectItem value="substituido">Substituído</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="bolsista-pix">Chave Pix</Label>
                <Input id="bolsista-pix" value={form.chave_pix} onChange={(e) => campo('chave_pix', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bolsista-banco">Banco</Label>
                <Input id="bolsista-banco" value={form.banco} onChange={(e) => campo('banco', e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bolsista-agencia">Agência</Label>
                  <Input id="bolsista-agencia" value={form.agencia} onChange={(e) => campo('agencia', e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bolsista-conta">Conta</Label>
                  <Input id="bolsista-conta" value={form.conta} onChange={(e) => campo('conta', e.target.value)} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                {previa.length
                  ? `Parcelas previstas a criar: ${previa.map((parcela) => competenciaLabel(parcela.ano, parcela.mes)).join(', ')} (${formatarMoeda(previa.reduce((soma, parcela) => soma + parcela.valor, 0))}). Parcelas já liberadas ou pagas ficam como estão.`
                  : 'Nenhuma parcela prevista nova.'}
              </p>
              {excesso > 0 ? (
                <p role="alert" className="text-xs font-medium text-destructive sm:col-span-2">
                  Passa o orçamento do projeto em {formatarMoeda(excesso)}. Reduza o valor ou a quantidade de bolsas para salvar.
                </p>
              ) : null}
            </>
          ) : null}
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
