import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  formatCnpj,
  formatSuapAccessIdentifier,
  IMR_CHECKLIST_PRESETS,
  IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES,
  IMR_SUAP_TIPO_DOCUMENTO_SUGESTOES,
  normalizeCnpjDigits,
  parseAuthorizedSuapIdentifiers,
  type ImrContrato,
  type ImrFormatoAceito,
  type ImrItemPadraoInput,
  type ImrPlanilhaAcaoSuap,
  type ImrPresetKey,
} from '@/lib/imrDocumentacao';
import {
  imrDocumentacaoService,
  type ContratoApiPrepostoInfo,
} from '@/services/imrDocumentacaoService';

interface ImrContratoConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campusUasg: string;
  editingContrato?: ImrContrato | null;
  initialContratoApiId?: string | null;
  onSaved: (saved: ImrContrato) => void;
}

function buildPresetItems(presetKey: ImrPresetKey): ImrItemPadraoInput[] {
  return IMR_CHECKLIST_PRESETS[presetKey].items.map((item, idx) => ({
    ...item,
    sort_order: idx + 1,
  }));
}

export function ImrContratoConfigDialog({
  open,
  onOpenChange,
  campusUasg,
  editingContrato,
  initialContratoApiId,
  onSaved,
}: ImrContratoConfigDialogProps) {
  const [contratosApi, setContratosApi] = useState<ContratoApiPrepostoInfo[]>([]);
  const [loadingContratosApi, setLoadingContratosApi] = useState(false);

  const [selectedContratoApiId, setSelectedContratoApiId] = useState<string>('');
  const [contratoNumero, setContratoNumero] = useState('');
  const [objeto, setObjeto] = useState('');
  const [fornecedorNome, setFornecedorNome] = useState('');
  const [fornecedorCnpj, setFornecedorCnpj] = useState('');
  const [cpfsAutorizadosInput, setCpfsAutorizadosInput] = useState('');
  const [prepostoNome, setPrepostoNome] = useState('');
  const [prepostoEmail, setPrepostoEmail] = useState('');
  const [diaVencimento, setDiaVencimento] = useState(5);
  const [suapProcessoPadrao, setSuapProcessoPadrao] = useState('');
  const [suapProcessoIdPadrao, setSuapProcessoIdPadrao] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [presetKey, setPresetKey] = useState<ImrPresetKey>('demo');
  const [items, setItems] = useState<ImrItemPadraoInput[]>(() => buildPresetItems('demo'));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingContratosApi(true);
    imrDocumentacaoService
      .listContratosApiParaConfig(campusUasg)
      .then((list) => {
        if (!active) return;
        setContratosApi(list);
        if (!editingContrato && initialContratoApiId) {
          const match = list.find((entry) => entry.contrato.id === initialContratoApiId);
          if (match) applyApiContractSelection(match);
        }
      })
      .catch(() => {
        if (active) setContratosApi([]);
      })
      .finally(() => {
        if (active) setLoadingContratosApi(false);
      });
    return () => {
      active = false;
    };
  }, [open, campusUasg, editingContrato, initialContratoApiId]);

  useEffect(() => {
    if (!open) return;
    if (editingContrato) {
      setSelectedContratoApiId(editingContrato.contrato_api_id || '');
      setContratoNumero(editingContrato.contrato_numero);
      setObjeto(editingContrato.objeto);
      setFornecedorNome(editingContrato.fornecedor_nome);
      setFornecedorCnpj(formatCnpj(editingContrato.fornecedor_cnpj));
      setCpfsAutorizadosInput(
        (editingContrato.fornecedor_cpfs_autorizados || []).map(formatSuapAccessIdentifier).join(', '),
      );
      setPrepostoNome(editingContrato.preposto_nome);
      setPrepostoEmail(editingContrato.preposto_email);
      setDiaVencimento(editingContrato.dia_vencimento_mensal || 5);
      setSuapProcessoPadrao(editingContrato.suap_processo_padrao || '');
      setSuapProcessoIdPadrao(editingContrato.suap_processo_id_padrao || '');
      setAtivo(editingContrato.ativo);
      setItems(
        (editingContrato.itens || []).length > 0
          ? (editingContrato.itens || []).map((it, idx) => ({ ...it, sort_order: idx + 1 }))
          : buildPresetItems('em_branco'),
      );
    } else {
      setSelectedContratoApiId(initialContratoApiId || '');
      setContratoNumero('');
      setObjeto('');
      setFornecedorNome('');
      setFornecedorCnpj('');
      setCpfsAutorizadosInput('');
      setPrepostoNome('');
      setPrepostoEmail('');
      setDiaVencimento(5);
      setSuapProcessoPadrao('');
      setSuapProcessoIdPadrao('');
      setAtivo(true);
      setPresetKey('demo');
      setItems(buildPresetItems('demo'));
    }
  }, [open, editingContrato, initialContratoApiId]);

  const applyApiContractSelection = (entry: ContratoApiPrepostoInfo) => {
    setSelectedContratoApiId(entry.contrato.id);
    setContratoNumero(entry.contrato.numero || '');
    setObjeto(entry.contrato.objeto || '');
    setFornecedorNome(entry.contrato.fornecedor_nome || '');
    setFornecedorCnpj(formatCnpj(entry.contrato.fornecedor_documento || ''));
    setPrepostoNome(entry.prepostoNome || '');
    setPrepostoEmail(entry.prepostoEmail || '');
    setSuapProcessoPadrao(entry.contrato.processo || '');
  };

  const handleSelectContratoApi = (contratoApiId: string) => {
    if (contratoApiId === 'manual') {
      setSelectedContratoApiId('');
      return;
    }
    const found = contratosApi.find((entry) => entry.contrato.id === contratoApiId);
    if (found) applyApiContractSelection(found);
  };

  const handleApplyPreset = (nextPreset: ImrPresetKey) => {
    setPresetKey(nextPreset);
    setItems(buildPresetItems(nextPreset));
  };

  const updateItem = (index: number, patch: Partial<ImrItemPadraoInput>) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = prev.slice();
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((it, idx) => ({ ...it, sort_order: idx + 1 }));
    });
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        sort_order: prev.length + 1,
        titulo: '',
        instrucoes: '',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Documentação Complementar',
        suap_assunto_template: '{documento} - {competencia}',
        ativo: true,
      },
    ]);
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index).map((it, idx) => ({ ...it, sort_order: idx + 1 })));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contratoNumero.trim() || !fornecedorNome.trim()) {
      toast.error('Informe o número do contrato e o nome do fornecedor.');
      return;
    }
    const validItems = items.filter((it) => it.titulo.trim().length > 0);
    if (validItems.length === 0) {
      toast.error('Adicione pelo menos um documento ao checklist mensal.');
      return;
    }
    const cnpjDigits = normalizeCnpjDigits(fornecedorCnpj);
    if (fornecedorCnpj.trim() && cnpjDigits.length !== 14) {
      toast.error('CNPJ inválido. Informe os 14 dígitos ou deixe o campo vazio.');
      return;
    }
    const parsedIdentifiers = parseAuthorizedSuapIdentifiers(cpfsAutorizadosInput);
    if (parsedIdentifiers.invalid.length > 0) {
      toast.error(`Identificador(es) SUAP inválido(s): ${parsedIdentifiers.invalid.join(', ')}. Informe CPF ou matrícula SUAP.`);
      return;
    }

    setSaving(true);
    try {
      const saved = await imrDocumentacaoService.saveContratoConfig(
        {
          id: editingContrato?.id,
          campus_uasg: campusUasg,
          contrato_api_id: selectedContratoApiId || null,
          contrato_numero: contratoNumero,
          objeto,
          fornecedor_nome: fornecedorNome,
          fornecedor_cnpj: cnpjDigits,
          fornecedor_cpfs_autorizados: parsedIdentifiers.valid,
          preposto_nome: prepostoNome,
          preposto_email: prepostoEmail,
          dia_vencimento_mensal: diaVencimento,
          suap_processo_padrao: suapProcessoPadrao,
          suap_processo_id_padrao: suapProcessoIdPadrao,
          ativo,
        },
        validItems,
      );
      toast.success(editingContrato ? 'Configuração do contrato atualizada.' : 'Contrato configurado para IMR.');
      onSaved(saved);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao salvar configuração do contrato.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border bg-card px-6 py-4">
          <DialogTitle>{editingContrato ? `Editar contrato ${editingContrato.contrato_numero}` : 'Configurar contrato para coleta IMR'}</DialogTitle>
          <DialogDescription>
            Defina o checklist mensal que o fornecedor enviará e os metadados usados para anexar automaticamente no SUAP (como no atalho up).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {!editingContrato && (
              <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-2">
                <Label htmlFor="imr-contrato-api-select">Importar dados de contrato vigente (Comprasnet)</Label>
                <Select
                  value={selectedContratoApiId || 'manual'}
                  onValueChange={handleSelectContratoApi}
                  disabled={loadingContratosApi}
                >
                  <SelectTrigger id="imr-contrato-api-select">
                    <SelectValue placeholder={loadingContratosApi ? 'Carregando contratos...' : 'Selecionar contrato ou preencher manualmente'} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Preenchimento manual</SelectItem>
                    {contratosApi.map((entry) => (
                      <SelectItem key={entry.contrato.id} value={entry.contrato.id}>
                        {entry.contrato.numero} — {entry.contrato.fornecedor_nome || 'Fornecedor'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="imr-contrato-numero">Número do contrato *</Label>
                <Input
                  id="imr-contrato-numero"
                  value={contratoNumero}
                  onChange={(e) => setContratoNumero(e.target.value)}
                  placeholder="Ex.: 05/2026"
                  required
                />
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label htmlFor="imr-fornecedor-nome">Razão social do fornecedor *</Label>
                <Input
                  id="imr-fornecedor-nome"
                  value={fornecedorNome}
                  onChange={(e) => setFornecedorNome(e.target.value)}
                  placeholder="Nome da empresa contratada"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imr-fornecedor-cnpj">CNPJ do fornecedor</Label>
                <Input
                  id="imr-fornecedor-cnpj"
                  value={fornecedorCnpj}
                  onChange={(e) => setFornecedorCnpj(e.target.value)}
                  placeholder="00.000.000/0001-00"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imr-preposto-nome">Nome do preposto</Label>
                <Input
                  id="imr-preposto-nome"
                  value={prepostoNome}
                  onChange={(e) => setPrepostoNome(e.target.value)}
                  placeholder="Responsável pelos envios"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imr-preposto-email">E-mail do preposto</Label>
                <Input
                  id="imr-preposto-email"
                  type="email"
                  value={prepostoEmail}
                  onChange={(e) => setPrepostoEmail(e.target.value)}
                  placeholder="preposto@empresa.com.br"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imr-dia-vencimento">Dia limite no mês seguinte</Label>
                <Input
                  id="imr-dia-vencimento"
                  type="number"
                  min={1}
                  max={28}
                  value={diaVencimento}
                  onChange={(e) => setDiaVencimento(Number(e.target.value) || 5)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imr-processo-padrao">Processo SUAP padrão (opcional)</Label>
                <Input
                  id="imr-processo-padrao"
                  value={suapProcessoPadrao}
                  onChange={(e) => setSuapProcessoPadrao(e.target.value)}
                  placeholder="23035.000123.2026-00"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imr-processo-id-padrao">ID SUAP padrão (opcional)</Label>
                <Input
                  id="imr-processo-id-padrao"
                  value={suapProcessoIdPadrao}
                  onChange={(e) => setSuapProcessoIdPadrao(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ex.: 498930"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="imr-cpfs-suap">CPFs ou matrículas SUAP autorizadas (login do fornecedor pelo SUAP)</Label>
              <Input
                id="imr-cpfs-suap"
                value={cpfsAutorizadosInput}
                onChange={(e) => setCpfsAutorizadosInput(e.target.value)}
                placeholder="Ex.: 098.975.624-60, 3128880 (separe por vírgula)"
                className="font-mono text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Qualquer sócio/dono ou preposto cujo CPF ou matrícula SUAP estiver listado aqui poderá entrar em <code>/portal-fornecedor</code> usando <strong>Entrar com SUAP</strong> para visualizar e enviar os documentos deste contrato.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="imr-objeto">Objeto resumido</Label>
              <Textarea
                id="imr-objeto"
                rows={2}
                value={objeto}
                onChange={(e) => setObjeto(e.target.value)}
                placeholder="Descrição resumida dos serviços prestados"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Contrato ativo para novas competências</p>
                <p className="text-xs text-muted-foreground">Contratos inativos não entram na abertura mensal em lote.</p>
              </div>
              <Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Contrato ativo" />
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-foreground">Checklist mensal de documentos ({items.length})</h3>
                  <p className="text-xs text-muted-foreground">
                    Cada linha vira um slot de upload para o fornecedor e um item da fila de anexação no SUAP.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={presetKey} onValueChange={(v) => handleApplyPreset(v as ImrPresetKey)}>
                    <SelectTrigger className="w-[260px]" aria-label="Modelo de checklist">
                      <SelectValue placeholder="Aplicar modelo pronto" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(IMR_CHECKLIST_PRESETS).map(([key, preset]) => (
                        <SelectItem key={key} value={key}>
                          {preset.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="outline" size="sm" onClick={addItem}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    Adicionar linha
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                {items.map((item, idx) => (
                  <div key={item.id || `new-${idx}`} className="rounded-xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-muted-foreground">
                        Linha #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => moveItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Mover para cima"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => moveItem(idx, 1)}
                          disabled={idx === items.length - 1}
                          aria-label="Mover para baixo"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => removeItem(idx)}
                          disabled={items.length <= 1}
                          aria-label="Remover linha"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1 lg:col-span-2">
                        <Label>Nome do documento *</Label>
                        <Input
                          value={item.titulo}
                          onChange={(e) => updateItem(idx, { titulo: e.target.value })}
                          placeholder="Ex.: Folha de Pagamento Analítica"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Formatos aceitos</Label>
                        <Select
                          value={item.formatos_aceitos}
                          onValueChange={(v) => updateItem(idx, { formatos_aceitos: v as ImrFormatoAceito })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pdf">Somente PDF</SelectItem>
                            <SelectItem value="planilha">Somente Planilha</SelectItem>
                            <SelectItem value="ambos">PDF ou Planilha</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>Planilha no SUAP</Label>
                        <Select
                          value={item.planilha_acao_suap}
                          onValueChange={(v) => updateItem(idx, { planilha_acao_suap: v as ImrPlanilhaAcaoSuap })}
                          disabled={item.formatos_aceitos === 'pdf' || !item.anexar_no_suap}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="converter_pdf">Converter para PDF</SelectItem>
                            <SelectItem value="somente_conferencia">Somente conferência</SelectItem>
                            <SelectItem value="enviar_original">Enviar original</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label>Instruções ao fornecedor</Label>
                      <Input
                        value={item.instrucoes}
                        onChange={(e) => updateItem(idx, { instrucoes: e.target.value })}
                        placeholder="Orientação breve exibida na linha de upload"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label>Tipo de documento (SUAP)</Label>
                        <Input
                          list="imr-suap-tipos-doc"
                          value={item.suap_tipo_documento}
                          onChange={(e) => updateItem(idx, { suap_tipo_documento: e.target.value })}
                          disabled={!item.anexar_no_suap}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Conferência (SUAP)</Label>
                        <Select
                          value={item.suap_tipo_conferencia}
                          onValueChange={(v) => updateItem(idx, { suap_tipo_conferencia: v })}
                          disabled={!item.anexar_no_suap}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES.map((conf) => (
                              <SelectItem key={conf} value={conf}>
                                {conf}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>Assunto no SUAP ({'{documento}'}, {'{competencia}'})</Label>
                        <Input
                          value={item.suap_assunto_template}
                          onChange={(e) => updateItem(idx, { suap_assunto_template: e.target.value })}
                          disabled={!item.anexar_no_suap}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
                      <label className="flex items-center gap-2 font-medium cursor-pointer">
                        <Checkbox
                          checked={item.obrigatorio}
                          onCheckedChange={(checked) => updateItem(idx, { obrigatorio: Boolean(checked) })}
                        />
                        Obrigatório para liberar IMR
                      </label>
                      <label className="flex items-center gap-2 font-medium cursor-pointer">
                        <Checkbox
                          checked={item.anexar_no_suap}
                          onCheckedChange={(checked) => updateItem(idx, { anexar_no_suap: Boolean(checked) })}
                        />
                        Anexar automaticamente no SUAP
                      </label>
                    </div>
                  </div>
                ))}
              </div>
              <datalist id="imr-suap-tipos-doc">
                {IMR_SUAP_TIPO_DOCUMENTO_SUGESTOES.map((tipo) => (
                  <option key={tipo} value={tipo} />
                ))}
              </datalist>
            </div>
          </div>

          <DialogFooter className="border-t border-border bg-card px-6 py-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar configuração
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
