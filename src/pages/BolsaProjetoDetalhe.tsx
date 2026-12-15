import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarPlus, Loader2, Pencil, Plus, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { BolsistaDialog } from '@/components/bolsas/BolsistaDialog';
import { PageBreadcrumb } from '@/components/design-system/PageBreadcrumb';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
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
import { bolsasService } from '@/services/bolsasService';

export default function BolsaProjetoDetalhePage() {
  const { projetoId = '' } = useParams();
  const navigate = useNavigate();
  const [projeto, setProjeto] = useState<BolsaProjeto | null>(null);
  const [bolsistas, setBolsistas] = useState<BolsaBolsista[]>([]);
  const [parcelas, setParcelas] = useState<BolsaParcela[]>([]);
  const [modelos, setModelos] = useState<BolsaDocumentoModelo[]>([]);
  const [competencias, setCompetencias] = useState<BolsaCompetencia[]>([]);
  const [podeGerir, setPodeGerir] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [bolsistaAberto, setBolsistaAberto] = useState<{ aberto: boolean; bolsista: BolsaBolsista | null }>({ aberto: false, bolsista: null });
  const [novoDocumento, setNovoDocumento] = useState({ titulo: '', instrucoes: '', obrigatorio: true });
  const [novaParcela, setNovaParcela] = useState<{ numero: number | null; prazo: string }>({ numero: null, prazo: '' });
  const [abrindoParcela, setAbrindoParcela] = useState(false);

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
  const proximaParcela = useMemo(() => competencias.reduce((maior, competencia) => Math.max(maior, competencia.numero), 0) + 1, [competencias]);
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

  const abrirParcela = async () => {
    setAbrindoParcela(true);
    try {
      if (!modelos.length) {
        toast.error('Cadastre antes os documentos que o orientador envia em cada parcela.');
        return;
      }
      const id = await bolsasService.abrirCompetencia(projetoId, novaParcela.numero ?? proximaParcela, novaParcela.prazo || null);
      navigate(`/bolsas/competencia/${id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível abrir a parcela.');
    } finally {
      setAbrindoParcela(false);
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
      {alertas.length ? (
        <ul className="space-y-1 text-sm text-amber-700 dark:text-amber-400">
          {alertas.map((alerta) => <li key={`${alerta.tipo}-${alerta.referenciaId}`}>{alerta.mensagem}</li>)}
        </ul>
      ) : null}

      <Tabs defaultValue="bolsistas">
        <TabsList className="flex-wrap">
          <TabsTrigger value="bolsistas">Bolsistas ({bolsistas.length})</TabsTrigger>
          <TabsTrigger value="parcelas-projeto">Parcelas ({competencias.length})</TabsTrigger>
          <TabsTrigger value="documentos">Documentos por parcela ({modelos.length})</TabsTrigger>
          <TabsTrigger value="parcelas">Pagamentos</TabsTrigger>
        </TabsList>

        <TabsContent value="bolsistas">
          <SectionPanel
            title="Bolsistas"
            description="Ao salvar, o sistema refaz as parcelas previstas do bolsista."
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

        <TabsContent value="parcelas-projeto">
          <SectionPanel title="Parcelas" description="Em cada parcela o orientador envia os documentos e a coordenação avalia. Aprovar a parcela libera o pagamento dela.">
            {podeGerir ? (
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="parcela-nova">Parcela</Label>
                  <Input
                    id="parcela-nova"
                    type="number"
                    min={1}
                    className="w-28"
                    value={novaParcela.numero ?? proximaParcela}
                    onChange={(e) => setNovaParcela((atual) => ({ ...atual, numero: Math.max(1, Number(e.target.value) || 1) }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prazo-novo">Prazo do orientador</Label>
                  <Input id="prazo-novo" type="date" className="w-44" value={novaParcela.prazo} onChange={(e) => setNovaParcela((atual) => ({ ...atual, prazo: e.target.value }))} />
                </div>
                <Button onClick={() => void abrirParcela()} disabled={abrindoParcela}>
                  {abrindoParcela ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CalendarPlus className="mr-2 h-4 w-4" />}
                  Abrir parcela
                </Button>
              </div>
            ) : null}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Parcela</TableHead>
                  <TableHead>Prazo</TableHead>
                  <TableHead>Situação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {competencias.length === 0 ? (
                  <TableRow><TableCell colSpan={3} className="py-6 text-center text-muted-foreground">Nenhuma parcela aberta.</TableCell></TableRow>
                ) : (
                  competencias.map((competencia) => (
                    <TableRow key={competencia.id} className="cursor-pointer" onClick={() => navigate(`/bolsas/competencia/${competencia.id}`)}>
                      <TableCell className="font-medium">{parcelaLabel(competencia.numero)}</TableCell>
                      <TableCell>{competencia.prazo ? new Date(`${competencia.prazo}T12:00:00`).toLocaleDateString('pt-BR') : '-'}</TableCell>
                      <TableCell><Badge variant="secondary">{BOLSA_COMPETENCIA_SITUACAO_LABEL[competencia.situacao]}</Badge></TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </SectionPanel>
        </TabsContent>

        <TabsContent value="documentos">
          <SectionPanel title="Documentos pedidos em cada parcela" description="A lista é copiada para cada parcela aberta. PDF de até 10 MB.">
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

        <TabsContent value="parcelas">
          <SectionPanel title="Pagamentos" description="Cancelar uma parcela prevista ou liberada devolve o valor ao saldo.">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Parcela</TableHead>
                  <TableHead>Bolsista</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>OB</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {parcelas.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">Nenhuma parcela.</TableCell></TableRow>
                ) : (
                  parcelas.map((parcela) => (
                    <TableRow key={parcela.id} className={parcela.situacao === 'cancelada' ? 'opacity-60' : ''}>
                      <TableCell>{parcelaLabel(parcela.numero)}</TableCell>
                      <TableCell>{nomeBolsista.get(parcela.bolsista_id) ?? '-'}</TableCell>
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
                  ))
                )}
              </TableBody>
            </Table>
          </SectionPanel>
        </TabsContent>
      </Tabs>

      <p className="text-xs text-muted-foreground">
        <Link to="/bolsas" className="underline-offset-2 hover:underline">Voltar para os projetos</Link>
      </p>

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
