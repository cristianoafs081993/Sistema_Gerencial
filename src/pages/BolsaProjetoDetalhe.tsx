import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarPlus, FileText, FolderOpen, Loader2, Paperclip, Pencil, Plus, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { BolsaDespachosDialog } from '@/components/bolsas/BolsaDespachosDialog';
import { BolsaDocumentosParcelaDialog } from '@/components/bolsas/BolsaDocumentosParcelaDialog';
import { BolsaProjetoForm } from '@/components/bolsas/BolsaProjetoForm';
import { BolsistaDialog } from '@/components/bolsas/BolsistaDialog';
import { PageBreadcrumb } from '@/components/design-system/PageBreadcrumb';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  agruparParcelasDoProjeto,
  BOLSA_COMPETENCIA_SITUACAO_LABEL,
  BOLSA_PARCELA_SITUACAO_LABEL,
  BOLSA_TIPO_LABEL,
  alertasDoProjeto,
  parcelaLabel,
  formatarMoeda,
  mascararCpf,
  resumirOrcamento,
  type BolsaBolsista,
  type BolsaCompetencia,
  type BolsaDocumentoModelo,
  type BolsaParcela,
  type BolsaProjeto,
} from '@/lib/bolsas';
import { gerarDespachoOrientadorDirecao, type DespachoGerado } from '@/lib/bolsaDespachos';
import { bolsasService, idDoProcessoSuap } from '@/services/bolsasService';

export default function BolsaProjetoDetalhePage() {
  const { projetoId = '' } = useParams();
  const { userCampus } = useAuth();
  const [projeto, setProjeto] = useState<BolsaProjeto | null>(null);
  const [bolsistas, setBolsistas] = useState<BolsaBolsista[]>([]);
  const [parcelas, setParcelas] = useState<BolsaParcela[]>([]);
  const [modelos, setModelos] = useState<BolsaDocumentoModelo[]>([]);
  const [competencias, setCompetencias] = useState<BolsaCompetencia[]>([]);
  const [podeGerir, setPodeGerir] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [bolsistaAberto, setBolsistaAberto] = useState<{ aberto: boolean; bolsista: BolsaBolsista | null }>({ aberto: false, bolsista: null });
  const [novoDocumento, setNovoDocumento] = useState({ titulo: '', instrucoes: '', obrigatorio: true });
  const [parcelasSelecionadas, setParcelasSelecionadas] = useState<number[]>([]);
  const [abrindoParcela, setAbrindoParcela] = useState(false);
  const [anexando, setAnexando] = useState(false);
  const [processoAnexar, setProcessoAnexar] = useState<string | null>(null);
  const [despachos, setDespachos] = useState<DespachoGerado[]>([]);
  const [documentosDe, setDocumentosDe] = useState<BolsaCompetencia | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const encontrado = await bolsasService.obterProjeto(projetoId);
      setProjeto(encontrado);
      if (!encontrado) return;
      const [listaBolsistas, listaParcelas, listaModelos, listaCompetencias, gerir] = await Promise.all([
        bolsasService.listarBolsistas(projetoId),
        bolsasService.listarParcelas(projetoId),
        bolsasService.listarDocumentosModelo(projetoId),
        bolsasService.listarCompetencias(projetoId),
        bolsasService.podeGerirProjeto(projetoId),
      ]);
      setBolsistas(listaBolsistas);
      setParcelas(listaParcelas);
      setModelos(listaModelos);
      setCompetencias(listaCompetencias);
      setPodeGerir(gerir);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar o projeto.');
    } finally {
      setCarregando(false);
    }
  }, [projetoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const resumo = useMemo(() => resumirOrcamento(projeto?.orcamento_total ?? 0, parcelas), [projeto, parcelas]);
  const alertas = useMemo(() => (projeto ? alertasDoProjeto(projeto, parcelas, competencias) : []), [projeto, parcelas, competencias]);
  const gruposDeParcela = useMemo(() => agruparParcelasDoProjeto(parcelas, competencias), [parcelas, competencias]);
  const nomeBolsista = useMemo(() => new Map(bolsistas.map((bolsista) => [bolsista.id, bolsista.nome])), [bolsistas]);

  const acao = async (fn: () => Promise<unknown>, sucesso: string) => {
    try {
      await fn();
      toast.success(sucesso);
      await carregar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível concluir.');
    }
  };

  const alternarParcela = (numero: number, marcada: boolean) =>
    setParcelasSelecionadas((atual) => (marcada ? [...atual, numero] : atual.filter((n) => n !== numero)));

  const gruposSelecionados = gruposDeParcela.filter((grupo) => parcelasSelecionadas.includes(grupo.numero));
  const semPedido = gruposSelecionados.filter((grupo) => !grupo.competencia).map((grupo) => grupo.numero);
  const competenciasSelecionadas = gruposSelecionados.flatMap((grupo) => (grupo.competencia ? [grupo.competencia] : []));

  const gerarDespacho = () => {
    if (!projeto) return;
    const ativas = gruposSelecionados.flatMap((grupo) => grupo.parcelas).filter((parcela) => parcela.situacao !== 'cancelada');
    if (!ativas.length) {
      toast.error('As parcelas marcadas não têm bolsas ativas.');
      return;
    }
    const matricula = new Map(bolsistas.map((bolsista) => [bolsista.id, bolsista.matricula]));
    setDespachos([
      gerarDespachoOrientadorDirecao({
        projeto,
        parcelas: gruposSelecionados.map((grupo) => grupo.numero),
        bolsistas: ativas.map((parcela) => ({
          nome: nomeBolsista.get(parcela.bolsista_id) ?? '',
          matricula: matricula.get(parcela.bolsista_id) ?? '',
          valor: parcela.valor,
        })),
        campus: userCampus?.nome ?? '',
      }),
    ]);
  };

  const anexarNoProcesso = async (processo: string) => {
    setAnexando(true);
    try {
      const total = await bolsasService.iniciarAnexacaoSuap(projetoId, processo, competenciasSelecionadas.map((competencia) => competencia.id));
      setProcessoAnexar(null);
      toast.success(`${total} documento(s) na fila. A extensão abre o processo no SUAP com cada PDF já anexado.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível anexar no processo.');
    } finally {
      setAnexando(false);
    }
  };

  const pedirDocumentos = async () => {
    if (!modelos.length) {
      toast.error('Cadastre antes, em Dados básicos, os documentos que o orientador envia em cada parcela.');
      return;
    }
    setAbrindoParcela(true);
    try {
      const numeros = semPedido;
      for (const numero of numeros) {
        await bolsasService.abrirCompetencia(projetoId, numero, null);
      }
      toast.success(numeros.length === 1 ? 'Documentos pedidos para 1 parcela.' : `Documentos pedidos para ${numeros.length} parcelas.`);
      setParcelasSelecionadas([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível pedir os documentos.');
    } finally {
      setAbrindoParcela(false);
      await carregar();
    }
  };

  if (carregando && !projeto) return <PageLoadingSkeleton label="Carregando projeto..." />;
  if (!projeto) {
    return (
      <div className="space-y-4">
        <PageBreadcrumb items={[{ label: 'Bolsas', to: '/bolsas' }, { label: 'Projeto' }]} />
        <p className="text-muted-foreground">Projeto não encontrado ou sem acesso.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageBreadcrumb items={[{ label: 'Bolsas', to: '/bolsas' }, { label: projeto.titulo }]} />
      <PageHeader
        title={projeto.titulo}
        description={`${BOLSA_TIPO_LABEL[projeto.tipo]} · Orientador: ${projeto.orientador_nome || projeto.orientador_matricula || 'não informado'}${projeto.edital ? ` · Edital ${projeto.edital}` : ''}`}
      />

      {alertas.length ? (
        <ul className="space-y-1 text-sm text-amber-700 dark:text-amber-400">
          {alertas.map((alerta) => <li key={`${alerta.tipo}-${alerta.referenciaId}`}>{alerta.mensagem}</li>)}
        </ul>
      ) : null}

      <Tabs defaultValue="bolsistas">
        <TabsList className="flex-wrap">
          <TabsTrigger value="dados">Dados básicos</TabsTrigger>
          <TabsTrigger value="bolsistas">Bolsistas ({bolsistas.length})</TabsTrigger>
          <TabsTrigger value="parcelas">Financeiro</TabsTrigger>
        </TabsList>

        <TabsContent value="dados" className="space-y-4">
          <SectionPanel>
            <BolsaProjetoForm
              projeto={projeto}
              previsto={resumo.previsto}
              somenteLeitura={!podeGerir}
              onSaved={() => void carregar()}
            />
          </SectionPanel>
          <SectionPanel title={`Documentos pedidos em cada parcela (${modelos.length})`}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Documento</TableHead>
                  <TableHead>Obrigatório</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {modelos.map((modelo) => (
                  <TableRow key={modelo.id}>
                    <TableCell>
                      <div className="font-medium">{modelo.titulo}</div>
                      {modelo.instrucoes ? <div className="text-xs text-muted-foreground">{modelo.instrucoes}</div> : null}
                    </TableCell>
                    <TableCell>{modelo.obrigatorio ? 'Sim' : 'Não'}</TableCell>
                    <TableCell className="text-right">
                      {podeGerir ? (
                        <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => void acao(() => bolsasService.excluirDocumentoModelo(modelo.id), 'Documento removido da lista.')}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {podeGerir ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="doc-titulo">Documento</Label>
                  <Input id="doc-titulo" placeholder="Frequência" value={novoDocumento.titulo} onChange={(e) => setNovoDocumento((doc) => ({ ...doc, titulo: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-instrucoes">Orientação ao orientador</Label>
                  <Input id="doc-instrucoes" value={novoDocumento.instrucoes} onChange={(e) => setNovoDocumento((doc) => ({ ...doc, instrucoes: e.target.value }))} />
                </div>
                <div className="flex items-center gap-2 pb-2">
                  <Switch id="doc-obrigatorio" checked={novoDocumento.obrigatorio} onCheckedChange={(valor) => setNovoDocumento((doc) => ({ ...doc, obrigatorio: valor }))} />
                  <Label htmlFor="doc-obrigatorio">Obrigatório</Label>
                </div>
                <Button
                  disabled={!novoDocumento.titulo.trim()}
                  onClick={() =>
                    void acao(async () => {
                      await bolsasService.salvarDocumentoModelo(projetoId, {
                        titulo: novoDocumento.titulo.trim(),
                        instrucoes: novoDocumento.instrucoes.trim(),
                        obrigatorio: novoDocumento.obrigatorio,
                        anexar_no_suap: true,
                        suap_tipo_documento: '',
                        ordem: modelos.length + 1,
                      });
                      setNovoDocumento({ titulo: '', instrucoes: '', obrigatorio: true });
                    }, 'Documento incluído na lista.')
                  }
                >
                  <Plus className="mr-2 h-4 w-4" /> Incluir
                </Button>
              </div>
            ) : null}
          </SectionPanel>
        </TabsContent>

        <TabsContent value="bolsistas">
          <SectionPanel
            actions={podeGerir ? <Button size="sm" onClick={() => setBolsistaAberto({ aberto: true, bolsista: null })}><Plus className="mr-2 h-4 w-4" /> Incluir</Button> : null}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>CPF</TableHead>
                  <TableHead>Bolsa</TableHead>
                  <TableHead>Pix</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {bolsistas.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">Nenhum bolsista.</TableCell></TableRow>
                ) : (
                  bolsistas.map((bolsista) => (
                    <TableRow key={bolsista.id}>
                      <TableCell>
                        <div className="font-medium">{bolsista.nome}</div>
                        <div className="text-xs text-muted-foreground">{bolsista.matricula}</div>
                      </TableCell>
                      <TableCell>{mascararCpf(bolsista.cpf)}</TableCell>
                      <TableCell>
                        {bolsista.recebe_bolsa
                          ? `${bolsista.numero_parcelas} × ${formatarMoeda(bolsista.valor_mensal)}${bolsista.primeira_parcela > 1 ? ` desde a ${parcelaLabel(bolsista.primeira_parcela)}` : ''}`
                          : 'Voluntário'}
                      </TableCell>
                      <TableCell>{bolsista.chave_pix ? 'Informada' : bolsista.conta ? 'Conta' : <span className="text-destructive">Falta</span>}</TableCell>
                      <TableCell><Badge variant={bolsista.situacao === 'ativo' ? 'secondary' : 'outline'}>{bolsista.situacao}</Badge></TableCell>
                      <TableCell className="text-right">
                        {podeGerir ? (
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setBolsistaAberto({ aberto: true, bolsista })}><Pencil className="h-4 w-4" /></Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Excluir"
                              onClick={() => {
                                if (window.confirm(`Excluir ${bolsista.nome} e as parcelas dele?`)) void acao(() => bolsasService.excluirBolsista(bolsista.id), 'Bolsista excluído.');
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </SectionPanel>
        </TabsContent>

        <TabsContent value="parcelas" className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['Orçamento', resumo.orcamento],
              ['Previsto', resumo.previsto],
              ['Pago', resumo.pago],
              ['A pagar', resumo.aPagar],
              ['Saldo livre', resumo.saldoLivre],
            ].map(([label, valor]) => (
              <div key={label as string} className="rounded-lg border bg-card p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className={`text-lg font-semibold ${label === 'Saldo livre' && (valor as number) < 0 ? 'text-destructive' : ''}`}>{formatarMoeda(valor as number)}</p>
              </div>
            ))}
          </div>
          <SectionPanel
            title="Parcelas e pagamentos"
            actions={
              podeGerir ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" onClick={gerarDespacho} disabled={gruposSelecionados.length === 0}>
                    <FileText className="mr-2 h-4 w-4" />
                    Gerar despacho{gruposSelecionados.length ? ` (${gruposSelecionados.length})` : ''}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setProcessoAnexar('')}
                    disabled={anexando || competenciasSelecionadas.length === 0}
                  >
                    {anexando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Paperclip className="mr-2 h-4 w-4" />}
                    Anexar no processo{competenciasSelecionadas.length ? ` (${competenciasSelecionadas.length})` : ''}
                  </Button>
                  <Button onClick={() => void pedirDocumentos()} disabled={abrindoParcela || semPedido.length === 0}>
                    {abrindoParcela ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CalendarPlus className="mr-2 h-4 w-4" />}
                    Pedir documentos{semPedido.length ? ` (${semPedido.length})` : ''}
                  </Button>
                </div>
              ) : null
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bolsista</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Pagamento</TableHead>
                  <TableHead>OB</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {gruposDeParcela.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">Nenhuma parcela.</TableCell></TableRow>
                ) : (
                  gruposDeParcela.flatMap((grupo) => [
                    <TableRow key={`grupo-${grupo.numero}`} className="bg-muted/40 hover:bg-muted/40">
                      <TableCell colSpan={5}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {podeGerir ? (
                              <Checkbox
                                aria-label={`Selecionar ${parcelaLabel(grupo.numero)}`}
                                checked={parcelasSelecionadas.includes(grupo.numero)}
                                onCheckedChange={(valor) => alternarParcela(grupo.numero, valor === true)}
                              />
                            ) : null}
                            <span className="font-medium">{parcelaLabel(grupo.numero)}</span>
                            <span className="text-sm text-muted-foreground">{formatarMoeda(grupo.total)}</span>
                          </div>
                          {grupo.competencia ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/bolsas/competencia/${grupo.competencia.id}`}
                                className="flex items-center gap-2 text-sm text-primary hover:underline"
                              >
                                Documentos:
                                <Badge variant="secondary">{BOLSA_COMPETENCIA_SITUACAO_LABEL[grupo.competencia.situacao]}</Badge>
                                {grupo.competencia.prazo ? (
                                  <span className="text-xs text-muted-foreground">até {new Date(`${grupo.competencia.prazo}T12:00:00`).toLocaleDateString('pt-BR')}</span>
                                ) : null}
                              </Link>
                              <Button size="sm" variant="ghost" onClick={() => setDocumentosDe(grupo.competencia)}>
                                <FolderOpen className="mr-2 h-4 w-4" /> Ver anexos
                              </Button>
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground">Documentos ainda não pedidos</span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>,
                    ...grupo.parcelas.map((parcela) => (
                      <TableRow key={parcela.id} className={parcela.situacao === 'cancelada' ? 'opacity-60' : ''}>
                        <TableCell className="pl-6">{nomeBolsista.get(parcela.bolsista_id) ?? '-'}</TableCell>
                        <TableCell className="text-right">{formatarMoeda(parcela.valor)}</TableCell>
                        <TableCell><Badge variant={parcela.situacao === 'paga' ? 'default' : 'secondary'}>{BOLSA_PARCELA_SITUACAO_LABEL[parcela.situacao]}</Badge></TableCell>
                        <TableCell>{parcela.ob_numero || '-'}</TableCell>
                        <TableCell className="text-right">
                          {podeGerir && ['prevista', 'liberada'].includes(parcela.situacao) ? (
                            <Button size="icon" variant="ghost" aria-label="Cancelar parcela" onClick={() => {
                              if (window.confirm('Cancelar esta parcela? O valor volta ao saldo do projeto.')) void acao(() => bolsasService.cancelarParcela(parcela.id), 'Parcela cancelada.');
                            }}>
                              <XCircle className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    )),
                  ])
                )}
              </TableBody>
            </Table>
          </SectionPanel>
        </TabsContent>

      </Tabs>

      <p className="text-xs text-muted-foreground">
        <Link to="/bolsas" className="underline-offset-2 hover:underline">Voltar para os projetos</Link>
      </p>

      <Dialog open={processoAnexar !== null} onOpenChange={(aberto) => !aberto && !anexando && setProcessoAnexar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Anexar no processo</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(evento) => {
              evento.preventDefault();
              if (processoAnexar) void anexarNoProcesso(processoAnexar);
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="processo-anexar">ID do processo no SUAP</Label>
              <Input
                id="processo-anexar"
                autoFocus
                inputMode="numeric"
                placeholder="Ex.: 1234567 (ou cole o endereço do processo)"
                value={processoAnexar ?? ''}
                onChange={(e) => setProcessoAnexar(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={anexando || !idDoProcessoSuap(processoAnexar ?? '')}>
                {anexando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Paperclip className="mr-2 h-4 w-4" />}
                Anexar {competenciasSelecionadas.length} parcela(s)
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <BolsaDocumentosParcelaDialog competencia={documentosDe} onOpenChange={(aberto) => !aberto && setDocumentosDe(null)} />
      <BolsaDespachosDialog
        open={despachos.length > 0}
        onOpenChange={(aberto) => !aberto && setDespachos([])}
        titulo="Despacho à Direção de Administração"
        despachos={despachos}
      />

      <BolsistaDialog
        open={bolsistaAberto.aberto}
        onOpenChange={(aberto) => setBolsistaAberto((estado) => ({ ...estado, aberto }))}
        projetoId={projetoId}
        bolsista={bolsistaAberto.bolsista}
        parcelasExistentes={parcelas}
        orcamentoTotal={projeto?.orcamento_total ?? 0}
        onSaved={() => void carregar()}
      />
    </div>
  );
}
