import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Download, ExternalLink, FileSignature, Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import RichTextEditor from '@/components/Editor/RichTextEditor';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { CampusCadastroInfo } from '@/components/licitacoes/CampusCadastroInfo';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCnpjCpf, type MinutaAtaFornecedor, type MinutaAtaItemFonte } from '@/lib/ataRegistroPrecosMinuta';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  MINUTA_CONTRATO_PADRAO_ID,
  isModeloAgu,
  modeloAguDoTipo,
  nomeArquivoMinutaContrato,
  tipoDoModeloAgu,
  type MinutaContratoOpcoes,
  type TipoContratacaoAgu,
} from '@/lib/minutaContrato';
import { DOCX_MIME, minutaContratoDocx } from '@/lib/minutaContratoDocx';
import { copySuapDocumentToClipboard } from '@/lib/suapClipboard';
import { buildSuapContratoCloneUrl } from '@/lib/suapCloneAutomation';
import type { LicitacaoPncpRow } from '@/services/licitacoesPncp';
import { baixarArquivo } from '@/services/minutasAtaRegistroPrecos';
import {
  dadosMinutaContrato,
  fornecedoresDoPregao,
  gerarMinutaContratoHtml,
  listarModelosMinutaContrato,
  podeGerarMinutaContrato,
  sugestaoModeloDoPregao,
} from '@/services/minutasContrato';

/** Botões de minuta do painel do pregão: contorno com tom verde, no mesmo peso dos links ao lado. */
export const BOTAO_MINUTA_CLASSE = 'border-primary/40 bg-primary/5 text-primary hover:bg-primary/10';

type Props = { pregao: LicitacaoPncpRow; itens: MinutaAtaItemFonte[] };

type MinutaGerada = { fornecedorNi: string; fornecedorNome: string; html: string; titulo: string; nomeArquivo: string; assunto: string; agu: boolean };

/** Último documento modelo do SUAP usado neste navegador, para modelos sem ID gravado. */
const ULTIMO_MODELO_SUAP_KEY = 'siages-minuta-contrato-suap-modelo';

type Opcao = { valor: string; rotulo: string };

/** Uma pergunta de escolha única, em linha (como os seletores do gerador de minutas da AGU). */
function Escolha({ id, rotulo, valor, opcoes, onChange }: { id: string; rotulo: string; valor: string; opcoes: Opcao[]; onChange: (valor: string) => void }) {
  return (
    <div className="space-y-1">
      <span id={`${id}-rotulo`} className="text-xs font-medium">{rotulo}</span>
      <RadioGroup aria-labelledby={`${id}-rotulo`} value={valor} onValueChange={onChange} className="flex flex-wrap gap-x-4 gap-y-1">
        {opcoes.map((o) => (
          <label key={o.valor} htmlFor={`${id}-${o.valor}`} className="flex cursor-pointer items-center gap-1.5 text-sm">
            <RadioGroupItem id={`${id}-${o.valor}`} value={o.valor} />
            {o.rotulo}
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

const TIPOS: Array<{ valor: TipoContratacaoAgu | 'proprio'; rotulo: string }> = [
  { valor: 'aquisicao', rotulo: 'Aquisição' },
  { valor: 'servico', rotulo: 'Serviço' },
  { valor: 'obra', rotulo: 'Obra' },
  { valor: 'engenharia', rotulo: 'Serviço de engenharia' },
];

function lerUltimoModeloSuap() {
  try {
    return localStorage.getItem(ULTIMO_MODELO_SUAP_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * Botão "Minuta de contrato": abre a escolha dos fornecedores (lista com checkbox, uma minuta por
 * fornecedor marcado) e do modelo, e depois o editor, para copiar para o SUAP ou baixar em Word (.docx).
 */
export function MinutaContratoButton({ pregao, itens }: Props) {
  const fornecedores = useMemo(() => fornecedoresDoPregao(pregao, itens), [pregao, itens]);
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set());
  const [modeloId, setModeloId] = useState<string>('');
  const [minutas, setMinutas] = useState<MinutaGerada[]>([]);
  const [atualIdx, setAtualIdx] = useState(0);
  const [suapModeloId, setSuapModeloId] = useState('');
  const [escolhendo, setEscolhendo] = useState(false);

  const modelos = useQuery({
    queryKey: ['minuta-contrato-modelos'],
    queryFn: listarModelosMinutaContrato,
    staleTime: 30_000,
  });

  const selecionados = fornecedores.filter((f) => !desmarcados.has(f.ni));
  const listaModelos = modelos.data ?? [];
  const temAgu = listaModelos.some((m) => isModeloAgu(m.id));
  const proprios = listaModelos.filter((m) => !isModeloAgu(m.id));

  // Seletores como no gerador da AGU: o tipo escolhe o modelo e as demais escolhas tiram as alternativas ("OU").
  // Os valores iniciais vêm do pregão (material ou serviço, objeto, SRP); a pessoa ajusta.
  const sugestao = useMemo(() => sugestaoModeloDoPregao(pregao, itens), [pregao, itens]);
  const inicial = useMemo(() => tipoDoModeloAgu(sugestao.id, pregao.objetoCompra), [sugestao.id, pregao.objetoCompra]);
  const [tipo, setTipo] = useState<TipoContratacaoAgu | 'proprio'>(inicial.tipo);
  const [dedicacao, setDedicacao] = useState(inicial.dedicacaoExclusiva);
  const [natureza, setNatureza] = useState<'escopo' | 'continuo'>(inicial.dedicacaoExclusiva ? 'continuo' : 'escopo');
  const [preco, setPreco] = useState<'total' | 'mensal' | null>(null);
  const [garantia, setGarantia] = useState<'sem' | 'com'>('sem');
  const [sobDemanda, setSobDemanda] = useState<'sim' | 'nao'>(pregao.srp ? 'sim' : 'nao');
  const [postos, setPostos] = useState<'25-ou-mais' | 'menos-de-25'>('menos-de-25');
  const [vigilancia, setVigilancia] = useState<'sim' | 'nao'>(/vigil[aâ]ncia/i.test(pregao.objetoCompra ?? '') ? 'sim' : 'nao');

  const usaAgu = temAgu && tipo !== 'proprio';
  const comDedicacao = tipo === 'servico' && dedicacao;
  const naturezaFinal = comDedicacao ? 'continuo' : natureza;
  const opcoes: MinutaContratoOpcoes = usaAgu
    ? {
      natureza: naturezaFinal,
      preco: preco ?? (naturezaFinal === 'continuo' ? 'mensal' : 'total'),
      garantia,
      sob_demanda: sobDemanda,
      ...(comDedicacao ? { postos, vigilancia } : {}),
    }
    : {};
  const modelo = usaAgu
    ? listaModelos.find((m) => m.id === modeloAguDoTipo(tipo as TipoContratacaoAgu, dedicacao))
    : proprios.find((m) => m.id === modeloId) ?? proprios[0] ?? listaModelos[0];
  const editor = minutas[atualIdx] ?? null;

  const gerarUma = async (fornecedor: MinutaAtaFornecedor) => {
    if (!modelo) throw new Error('Escolha o modelo.');
    const resultado = await gerarMinutaContratoHtml(pregao, fornecedor, modelo, opcoes);
    const dados = dadosMinutaContrato(pregao, resultado.dados.fornecedor);
    const numeroPregao = `${String(dados.pregao.numeroCompra).replace(/\D/g, '').padStart(5, '0')}/${dados.pregao.anoCompra}`;
    const minuta: MinutaGerada = {
      fornecedorNi: fornecedor.ni,
      fornecedorNome: resultado.dados.fornecedor.nome,
      html: resultado.html,
      titulo: `Minuta de contrato — ${resultado.dados.fornecedor.nome}`,
      nomeArquivo: nomeArquivoMinutaContrato(dados),
      assunto: `Minuta de Contrato - Pregão ${numeroPregao} - ${resultado.dados.fornecedor.nome}`.slice(0, 200),
      agu: isModeloAgu(modelo.id),
    };
    return { minuta, comCadastro: resultado.comCadastro };
  };

  const gerar = useMutation({
    mutationFn: async () => {
      if (!selecionados.length) throw new Error('Marque pelo menos um fornecedor.');
      // Em sequência, para não disparar várias consultas à Receita de uma vez.
      const geradas: Array<Awaited<ReturnType<typeof gerarUma>>> = [];
      for (const fornecedor of selecionados) geradas.push(await gerarUma(fornecedor));
      return geradas;
    },
    onSuccess: (geradas) => {
      setEscolhendo(false);
      const semCadastro = geradas.filter((g) => !g.comCadastro).length;
      if (semCadastro) toast.warning(`Não foi possível consultar a Receita para ${semCadastro} fornecedor(es); endereço, contatos e representante ficaram para preencher.`);
      if (geradas.length > 1) toast.success(`${geradas.length} minutas geradas.`);
      setSuapModeloId((atual) => atual || modelo?.suapModeloId || lerUltimoModeloSuap());
      setMinutas(geradas.map((g) => g.minuta));
      setAtualIdx(0);
    },
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível gerar a minuta.'),
  });

  const regerar = useMutation({
    mutationFn: async () => {
      const fornecedor = fornecedores.find((f) => f.ni === editor?.fornecedorNi);
      if (!fornecedor) throw new Error('Fornecedor não encontrado.');
      return gerarUma(fornecedor);
    },
    onSuccess: ({ minuta }) => setMinutas((lista) => lista.map((m) => (m.fornecedorNi === minuta.fornecedorNi ? minuta : m))),
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível gerar a minuta.'),
  });

  if (!podeGerarMinutaContrato(itens) || !fornecedores.length) return null;

  const atualizarAtual = (mudanca: Partial<MinutaGerada>) =>
    setMinutas((lista) => lista.map((m, i) => (i === atualIdx ? { ...m, ...mudanca } : m)));

  const alternar = (ni: string, marcado: boolean) =>
    setDesmarcados((atual) => {
      const novo = new Set(atual);
      if (marcado) novo.delete(ni);
      else novo.add(ni);
      return novo;
    });

  const todosMarcados = selecionados.length === fornecedores.length;

  const copiar = async () => {
    if (!editor) return;
    try {
      const formato = await copySuapDocumentToClipboard(editor.html);
      if (formato === 'html') toast.success('Minuta copiada. Cole no editor do documento no SUAP.');
      else toast.warning('O navegador copiou só o texto, sem formatação. Se preferir, baixe o .doc.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto no editor e copie manualmente.');
    }
  };

  const criarNoSuap = () => {
    if (!editor) return;
    try {
      const url = buildSuapContratoCloneUrl({ templateId: suapModeloId, subject: editor.assunto, html: editor.html });
      try { localStorage.setItem(ULTIMO_MODELO_SUAP_KEY, suapModeloId.trim()); } catch { /* armazenamento indisponível */ }
      window.open(url, '_blank', 'noopener');
      toast.success('Abrindo o SUAP: a extensão preenche o assunto e cola a minuta no editor para você revisar e salvar.');
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : 'Não foi possível abrir o SUAP.');
    }
  };

  const baixarMinuta = (m: MinutaGerada) => {
    const blob = new Blob([minutaContratoDocx(m.titulo, m.html)], { type: DOCX_MIME });
    baixarArquivo(blob, m.nomeArquivo);
  };

  return (
    <>
      <Button size="sm" variant="outline" className={`gap-2 ${BOTAO_MINUTA_CLASSE}`} onClick={() => setEscolhendo(true)} title="Gera as minutas de contrato dos fornecedores escolhidos">
        <FileSignature className="h-4 w-4" />
        Minuta de contrato
      </Button>

      <Dialog open={escolhendo} onOpenChange={setEscolhendo}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Minuta de contrato</DialogTitle>
            <DialogDescription>Marque os fornecedores e escolha o modelo. Sai uma minuta para cada fornecedor marcado.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Fornecedores</span>
                {fornecedores.length > 1 ? (
                  <Button type="button" variant="link" size="sm" className="h-auto text-xs" onClick={() => setDesmarcados(todosMarcados ? new Set(fornecedores.map((f) => f.ni)) : new Set())}>
                    {todosMarcados ? 'Desmarcar todos' : 'Marcar todos'}
                  </Button>
                ) : null}
              </div>
              <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-border p-1">
                {fornecedores.map((f) => {
                  const id = `minuta-contrato-fornecedor-${f.ni}`;
                  return (
                    <li key={f.ni}>
                      <label htmlFor={id} className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                        <Checkbox id={id} className="mt-0.5" checked={!desmarcados.has(f.ni)} onCheckedChange={(v) => alternar(f.ni, v === true)} />
                        <span className="min-w-0">
                          <span className="block font-medium text-text-primary">{f.nome}</span>
                          <span className="block text-xs text-muted-foreground">{formatCnpjCpf(f.ni)} · {f.itens.length} item(ns)</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
            {temAgu ? (
              <div className="space-y-3 rounded-lg border border-border p-3">
                <Escolha
                  id="minuta-tipo"
                  rotulo="Tipo de contratação (modelos da AGU)"
                  valor={tipo}
                  opcoes={[...TIPOS, ...(proprios.length ? [{ valor: 'proprio' as const, rotulo: 'Outro modelo' }] : [])]}
                  onChange={(v) => setTipo(v as TipoContratacaoAgu | 'proprio')}
                />
                {usaAgu ? (
                  <>
                    {tipo === 'servico' ? (
                      <Escolha id="minuta-dedicacao" rotulo="Mão de obra" valor={dedicacao ? 'com' : 'sem'} opcoes={[{ valor: 'sem', rotulo: 'Sem dedicação exclusiva' }, { valor: 'com', rotulo: 'Com dedicação exclusiva' }]} onChange={(v) => setDedicacao(v === 'com')} />
                    ) : null}
                    {comDedicacao ? null : (
                      <Escolha id="minuta-natureza" rotulo="Natureza" valor={natureza} opcoes={[{ valor: 'escopo', rotulo: tipo === 'aquisicao' ? 'Aquisição em geral (escopo)' : 'Não contínuo (escopo)' }, { valor: 'continuo', rotulo: tipo === 'aquisicao' ? 'Fornecimento contínuo' : 'Contínuo' }]} onChange={(v) => setNatureza(v as 'escopo' | 'continuo')} />
                    )}
                    {comDedicacao ? null : (
                      <Escolha id="minuta-preco" rotulo="Preço" valor={opcoes.preco ?? 'total'} opcoes={[{ valor: 'total', rotulo: 'Valor total' }, { valor: 'mensal', rotulo: 'Valor mensal' }]} onChange={(v) => setPreco(v as 'total' | 'mensal')} />
                    )}
                    <Escolha id="minuta-garantia" rotulo="Garantia de execução" valor={garantia} opcoes={[{ valor: 'sem', rotulo: 'Sem garantia' }, { valor: 'com', rotulo: 'Com garantia' }]} onChange={(v) => setGarantia(v as 'sem' | 'com')} />
                    <Escolha id="minuta-demanda" rotulo="Quantidades sob demanda (valor estimativo)" valor={sobDemanda} opcoes={[{ valor: 'nao', rotulo: 'Não' }, { valor: 'sim', rotulo: 'Sim' }]} onChange={(v) => setSobDemanda(v as 'sim' | 'nao')} />
                    {comDedicacao ? (
                      <>
                        <Escolha id="minuta-postos" rotulo="Colaboradores alocados" valor={postos} opcoes={[{ valor: 'menos-de-25', rotulo: 'Menos de 25' }, { valor: '25-ou-mais', rotulo: '25 ou mais' }]} onChange={(v) => setPostos(v as '25-ou-mais' | 'menos-de-25')} />
                        <Escolha id="minuta-vigilancia" rotulo="Serviço de vigilância" valor={vigilancia} opcoes={[{ valor: 'nao', rotulo: 'Não' }, { valor: 'sim', rotulo: 'Sim' }]} onChange={(v) => setVigilancia(v as 'sim' | 'nao')} />
                      </>
                    ) : null}
                    <p className="text-xs text-muted-foreground">Sugestão inicial: {sugestao.motivo}.</p>
                  </>
                ) : null}
              </div>
            ) : null}
            {!usaAgu ? (
              <div className="space-y-1">
                <Label htmlFor="minuta-contrato-modelo" className="text-xs">Modelo</Label>
                <Select value={modelo?.id ?? MINUTA_CONTRATO_PADRAO_ID} onValueChange={setModeloId} disabled={modelos.isLoading}>
                  <SelectTrigger id="minuta-contrato-modelo" aria-label="Modelo da minuta de contrato"><SelectValue placeholder="Carregando modelos..." /></SelectTrigger>
                  <SelectContent>
                    {proprios.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <CampusCadastroInfo uasg={pregao.uasgCodigo} />
          </div>
          <DialogFooter>
            <Button size="sm" className="gap-2" onClick={() => gerar.mutate()} disabled={gerar.isPending || !modelo || !selecionados.length}>
              {gerar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />}
              {selecionados.length > 1 ? `Gerar ${selecionados.length} minutas` : 'Gerar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) setMinutas([]); }}>
        <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col gap-3">
          <DialogHeader>
            <DialogTitle>{editor?.titulo}</DialogTitle>
            <DialogDescription>
              Confira e edite o texto. Os trechos entre colchetes, em amarelo, ficaram para preencher.
              {editor?.agu ? ' Em itálico, cláusulas opcionais do modelo da AGU que não dependem das escolhas: mantenha só as que se aplicam.' : null}
            </DialogDescription>
          </DialogHeader>
          {minutas.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Minutas geradas">
              {minutas.map((m, i) => (
                <Button key={m.fornecedorNi} type="button" role="tab" aria-selected={i === atualIdx} size="sm" variant={i === atualIdx ? 'default' : 'outline'} className="max-w-[16rem] truncate" onClick={() => setAtualIdx(i)} title={m.fornecedorNome}>
                  {m.fornecedorNome}
                </Button>
              ))}
              <Button type="button" size="sm" variant="ghost" className="ml-auto gap-1" onClick={() => minutas.forEach(baixarMinuta)}>
                <Download className="h-4 w-4" />Baixar todas
              </Button>
            </div>
          ) : null}
          {editor ? (
            <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
              <div className="space-y-1">
                <Label htmlFor="minuta-contrato-assunto" className="text-xs">Assunto no SUAP</Label>
                <Input id="minuta-contrato-assunto" value={editor.assunto} maxLength={200} onChange={(e) => atualizarAtual({ assunto: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="minuta-contrato-suap-id" className="text-xs">Documento modelo no SUAP (ID)</Label>
                <Input id="minuta-contrato-suap-id" inputMode="numeric" placeholder="Ex.: 1026154" value={suapModeloId} onChange={(e) => setSuapModeloId(e.target.value.replace(/\D/g, ''))} />
              </div>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {editor ? (
              <RichTextEditor
                content={editor.html}
                onChange={(html) => atualizarAtual({ html })}
                highlightBracketPlaceholders
                toolbarRight={(
                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => regerar.mutate()} disabled={regerar.isPending} title="Descarta as edições desta minuta e gera de novo a partir do modelo">
                      <RotateCcw className="h-4 w-4" />Regerar
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => baixarMinuta(editor)}>
                      <Download className="h-4 w-4" />Baixar .docx
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => void copiar()}>
                      <Copy className="h-4 w-4" />Copiar
                    </Button>
                    <Button type="button" size="sm" className="gap-1" onClick={criarNoSuap} disabled={!suapModeloId.trim() || !editor.assunto.trim()} title={suapModeloId ? 'Clona o documento modelo no SUAP com esta minuta' : 'Informe o ID do documento modelo no SUAP'}>
                      <ExternalLink className="h-4 w-4" />Criar no SUAP
                    </Button>
                  </div>
                )}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
