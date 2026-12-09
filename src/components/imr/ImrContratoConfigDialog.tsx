import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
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
  checklistModeloToItems,
  IMR_CHECKLIST_PRESETS,
  normalizeCnpjDigits,
  parseAuthorizedSuapIdentifiers,
  type ImrChecklistModelo,
  type ImrContrato,
  type ImrItemPadraoInput,
  type ImrPresetKey,
} from '@/lib/imrDocumentacao';
import { ImrChecklistItemsEditor } from '@/components/imr/ImrChecklistItemsEditor';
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
  // Valor do seletor de modelo: `m:<id>` (modelo salvo) ou `p:<chave>` (modelo pronto do sistema).
  const [modelKey, setModelKey] = useState<string>('p:demo');
  const [modelos, setModelos] = useState<ImrChecklistModelo[]>([]);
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

  // Modelos salvos do campus. Ao configurar um contrato novo, o modelo padrão já vem aplicado.
  useEffect(() => {
    if (!open) return;
    let active = true;
    imrDocumentacaoService
      .listChecklistModelos(campusUasg)
      .then((list) => {
        if (!active) return;
        setModelos(list);
        if (!editingContrato) {
          const padrao = list.find((m) => m.padrao);
          if (padrao) {
            setModelKey(`m:${padrao.id}`);
            setItems(checklistModeloToItems(padrao));
          }
        }
      })
      .catch(() => {
        if (active) setModelos([]);
      });
    return () => {
      active = false;
    };
  }, [open, campusUasg, editingContrato]);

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
      setModelKey('p:demo');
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

  const handleApplyModel = (key: string) => {
    if (key.startsWith('m:')) {
      const modelo = modelos.find((m) => m.id === key.slice(2));
      if (!modelo) return;
      setModelKey(key);
      setItems(checklistModeloToItems(modelo));
      return;
    }
    const preset = key.slice(2) as ImrPresetKey;
    if (!IMR_CHECKLIST_PRESETS[preset]) return;
    setModelKey(key);
    setItems(buildPresetItems(preset));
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
              <div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Checklist mensal de documentos ({items.length})</h3>
                  <p className="text-xs text-muted-foreground">
                    Cada linha vira um slot de upload para o fornecedor e um item da fila de anexação no SUAP. Toque na engrenagem da linha para ajustar tipo, conferência e assunto no SUAP.
                  </p>
                </div>
              </div>

              <ImrChecklistItemsEditor
                items={items}
                onChange={setItems}
                toolbar={
                  <Select value={editingContrato ? '' : modelKey} onValueChange={handleApplyModel}>
                    <SelectTrigger className="w-[260px] max-sm:w-full" aria-label="Modelo de checklist">
                      <SelectValue placeholder={editingContrato ? 'Trocar por um modelo' : 'Aplicar modelo'} />
                    </SelectTrigger>
                    <SelectContent>
                      {modelos.map((m) => (
                        <SelectItem key={m.id} value={`m:${m.id}`}>
                          {m.nome}
                          {m.padrao ? ' (padrão)' : ''}
                        </SelectItem>
                      ))}
                      {Object.entries(IMR_CHECKLIST_PRESETS).map(([key, preset]) => (
                        <SelectItem key={key} value={`p:${key}`}>
                          {preset.label}
                          {modelos.length > 0 ? ' (pronto)' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                }
              />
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
