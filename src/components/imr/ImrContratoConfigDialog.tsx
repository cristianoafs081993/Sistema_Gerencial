import { Fragment, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, Settings, Trash2 } from 'lucide-react';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
  type ImrItemPadraoInput,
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
  const [openSuapIndex, setOpenSuapIndex] = useState<number | null>(null);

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
    setOpenSuapIndex(null);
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
    setOpenSuapIndex(null);
  };

  const updateItem = (index: number, patch: Partial<ImrItemPadraoInput>) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setOpenSuapIndex((current) => {
      if (current === index) return target;
      if (current === target) return index;
      return current;
    });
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
    setOpenSuapIndex(items.length);
  };

  const removeItem = (index: number) => {
    setOpenSuapIndex((current) => {
      if (current === null || current < index) return current;
      if (current === index) return null;
      return current - 1;
    });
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
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-6xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border bg-card px-6 py-4">
          <DialogTitle>
            {editingContrato ? `Checklist de documentos · Contrato ${editingContrato.contrato_numero}` : 'Configurar contrato para coleta IMR'}
          </DialogTitle>
          <DialogDescription>
            {editingContrato
              ? 'Defina o que o fornecedor envia todo mês, quem pode enviar e como cada documento vai para o SUAP. Os dados do contrato vêm do Contratos.gov.br e não são editados aqui.'
              : 'Defina o checklist mensal que o fornecedor enviará e os metadados usados para anexar automaticamente no SUAP (como no atalho up).'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-5 sm:px-6">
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

            <div className={editingContrato ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'}>
              {!editingContrato && (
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
              )}
              {!editingContrato && (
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
              )}
              {!editingContrato && (
                <div className="space-y-1.5">
                  <Label htmlFor="imr-fornecedor-cnpj">CNPJ do fornecedor</Label>
                  <Input
                    id="imr-fornecedor-cnpj"
                    value={fornecedorCnpj}
                    onChange={(e) => setFornecedorCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                  />
                </div>
              )}
              {!editingContrato && (
                <div className="space-y-1.5">
                  <Label htmlFor="imr-preposto-nome">Nome do preposto</Label>
                  <Input
                    id="imr-preposto-nome"
                    value={prepostoNome}
                    onChange={(e) => setPrepostoNome(e.target.value)}
                    placeholder="Responsável pelos envios"
                  />
                </div>
              )}
              {!editingContrato && (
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
              )}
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
              {!editingContrato && (
                <div className="space-y-1.5">
                  <Label htmlFor="imr-processo-padrao">Processo SUAP padrão (opcional)</Label>
                  <Input
                    id="imr-processo-padrao"
                    value={suapProcessoPadrao}
                    onChange={(e) => setSuapProcessoPadrao(e.target.value)}
                    placeholder="23035.000123.2026-00"
                  />
                </div>
              )}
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

            {!editingContrato && (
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
            )}

            <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Contrato ativo para novas competências</p>
                <p className="text-xs text-muted-foreground">Contratos inativos não entram na abertura mensal em lote.</p>
              </div>
              <Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Contrato ativo" />
            </div>

            <div className={editingContrato ? 'order-first space-y-3' : 'space-y-3 border-t border-border pt-4'}>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-foreground">Checklist mensal de documentos ({items.length})</h3>
                  <p className="text-xs text-muted-foreground">
                    Cada linha vira um slot de upload para o fornecedor e um item da fila de anexação no SUAP. Toque na engrenagem da linha para ajustar tipo, conferência e assunto no SUAP.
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

              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-8 px-2 text-center">#</TableHead>
                      <TableHead className="px-2">Nome do documento *</TableHead>
                      <TableHead className="w-px px-2 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item, idx) => {
                      const rowKey = item.id || `new-${idx}`;
                      const suapOpen = openSuapIndex === idx;
                      const panelId = `imr-suap-panel-${idx}`;
                      return (
                        <Fragment key={rowKey}>
                          <TableRow className={suapOpen ? 'border-b-0 bg-muted/40 hover:bg-muted/40' : undefined}>
                            <TableCell className="px-2 py-2 text-center font-mono text-xs font-semibold text-muted-foreground">
                              {idx + 1}
                            </TableCell>
                            <TableCell className="px-2 py-2">
                              <Input
                                className="h-9 min-w-0 text-sm"
                                value={item.titulo}
                                onChange={(e) => updateItem(idx, { titulo: e.target.value })}
                                placeholder="Ex.: Folha de Pagamento Analítica"
                                aria-label={`Nome do documento ${idx + 1}`}
                              />
                            </TableCell>
                            <TableCell className="px-1 py-2 text-right whitespace-nowrap sm:px-2">
                              <div className="inline-flex items-center justify-end gap-0.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="hidden h-8 w-8 sm:inline-flex"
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
                                  className="hidden h-8 w-8 sm:inline-flex"
                                  onClick={() => moveItem(idx, 1)}
                                  disabled={idx === items.length - 1}
                                  aria-label="Mover para baixo"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant={suapOpen ? 'secondary' : 'ghost'}
                                  size="icon"
                                  className={`h-8 w-8 ${item.anexar_no_suap ? 'text-primary' : 'text-muted-foreground'}`}
                                  onClick={() => setOpenSuapIndex(suapOpen ? null : idx)}
                                  aria-expanded={suapOpen}
                                  aria-controls={panelId}
                                  aria-label={`Configurar SUAP da linha ${idx + 1}`}
                                  title={item.anexar_no_suap ? 'Configurar anexação no SUAP' : 'Não anexa no SUAP (toque para configurar)'}
                                >
                                  <Settings className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive hover:text-destructive"
                                  onClick={() => removeItem(idx)}
                                  disabled={items.length <= 1}
                                  aria-label="Remover linha"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                          {suapOpen && (
                            <TableRow className="bg-muted/40 hover:bg-muted/40" data-suap-panel>
                              <TableCell colSpan={3} className="px-3 pb-4 pt-1 sm:px-4 [&:has([role=checkbox])]:pr-3 sm:[&:has([role=checkbox])]:pr-4">
                                <div id={panelId} className="space-y-3">
                                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                                    <Label htmlFor={`imr-suap-anexar-${idx}`} className="text-sm font-medium">
                                      Anexar automaticamente no SUAP
                                    </Label>
                                    <Checkbox
                                      id={`imr-suap-anexar-${idx}`}
                                      checked={item.anexar_no_suap}
                                      onCheckedChange={(checked) => updateItem(idx, { anexar_no_suap: Boolean(checked) })}
                                      aria-label={`Anexar automaticamente no SUAP na linha ${idx + 1}`}
                                    />
                                  </div>
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div className="space-y-1">
                                      <Label className="text-xs text-muted-foreground" htmlFor={`imr-suap-tipo-${idx}`}>
                                        Tipo de documento (SUAP)
                                      </Label>
                                      <Input
                                        id={`imr-suap-tipo-${idx}`}
                                        className="h-9 text-sm"
                                        list="imr-suap-tipos-doc"
                                        value={item.suap_tipo_documento}
                                        onChange={(e) => updateItem(idx, { suap_tipo_documento: e.target.value })}
                                        disabled={!item.anexar_no_suap}
                                        aria-label={`Tipo de documento SUAP da linha ${idx + 1}`}
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-xs text-muted-foreground">Conferência (SUAP)</Label>
                                      <Select
                                        value={item.suap_tipo_conferencia}
                                        onValueChange={(v) => updateItem(idx, { suap_tipo_conferencia: v })}
                                        disabled={!item.anexar_no_suap}
                                      >
                                        <SelectTrigger className="h-9 text-sm" aria-label={`Conferência SUAP da linha ${idx + 1}`}>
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
                                    <div className="space-y-1 sm:col-span-2">
                                      <Label className="text-xs text-muted-foreground" htmlFor={`imr-suap-assunto-${idx}`}>
                                        Assunto no SUAP (use {'{documento}'} e {'{competencia}'})
                                      </Label>
                                      <Input
                                        id={`imr-suap-assunto-${idx}`}
                                        className="h-9 text-sm"
                                        value={item.suap_assunto_template}
                                        onChange={(e) => updateItem(idx, { suap_assunto_template: e.target.value })}
                                        disabled={!item.anexar_no_suap}
                                        placeholder="{documento} - {competencia}"
                                        aria-label={`Assunto no SUAP da linha ${idx + 1}`}
                                      />
                                    </div>
                                  </div>
                                  <div className="flex gap-2 sm:hidden">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="flex-1"
                                      onClick={() => moveItem(idx, -1)}
                                      disabled={idx === 0}
                                    >
                                      <ArrowUp className="mr-1.5 h-3.5 w-3.5" />
                                      Subir linha
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="flex-1"
                                      onClick={() => moveItem(idx, 1)}
                                      disabled={idx === items.length - 1}
                                    >
                                      <ArrowDown className="mr-1.5 h-3.5 w-3.5" />
                                      Descer linha
                                    </Button>
                                  </div>
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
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
