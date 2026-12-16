import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Banknote, Download, FileText, Loader2, Send, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { BolsaDespachoUnicoDialog } from '@/components/bolsas/BolsaDespachoUnicoDialog';
import { BolsaDespachosDialog } from '@/components/bolsas/BolsaDespachosDialog';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { PageBreadcrumb } from '@/components/design-system/PageBreadcrumb';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import {
  entradasDeDespachoDoLote,
  gerarDespachoUnicoDoLote,
  gerarDespachosDoLote,
  type DespachoGerado,
  type EntradaDeDespachoDoLote,
} from '@/lib/bolsaDespachos';
import {
  gerarCsvListaPagamento,
  gerarXlsxListaPagamento,
  itensSemDadosDePagamento,
  montarLinhasListaPagamento,
  nomeArquivoListaPagamento,
  type ItemListaPagamento,
} from '@/lib/bolsaListaPagamento';
import {
  BOLSA_LOTE_SITUACAO_LABEL,
  BOLSA_PARCELA_SITUACAO_LABEL,
  alertaLoteSemOb,
  loteLabel,
  parcelaLabel,
  formatarMoeda,
  mascararCpf,
  type BolsaLote,
} from '@/lib/bolsas';
import { bolsasService, type ParcelaComContexto } from '@/services/bolsasService';

function baixar(conteudo: BlobPart, tipo: string, nome: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BolsaLoteDetalhe() {
  const { loteId = '' } = useParams();
  const navigate = useNavigate();
  const { userCampus } = useAuth();
  const [lote, setLote] = useState<BolsaLote | null>(null);
  const [parcelas, setParcelas] = useState<ParcelaComContexto[]>([]);
  const [coordenacao, setCoordenacao] = useState(false);
  const [cofin, setCofin] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [processo, setProcesso] = useState('');
  const [ob, setOb] = useState('');
  const [pagoEm, setPagoEm] = useState(() => new Date().toISOString().slice(0, 10));
  const [despachos, setDespachos] = useState<DespachoGerado[]>([]);
  const [escolhendoProjetos, setEscolhendoProjetos] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [dados, itens, souCoord, souCofin] = await Promise.all([
        bolsasService.obterLote(loteId),
        bolsasService.listarParcelasComContexto({ loteId }),
        bolsasService.souCoordenacao(),
        bolsasService.souCofin(),
      ]);
      setLote(dados);
      setParcelas(itens);
      setCoordenacao(souCoord);
      setCofin(souCofin);
      setProcesso(dados?.processo_suap ?? '');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar o lote.');
    } finally {
      setCarregando(false);
    }
  }, [loteId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const itensLista: ItemListaPagamento[] = useMemo(
    () =>
      parcelas.map((parcela) => ({
        nome: parcela.bolsista?.nome ?? '',
        cpf: parcela.bolsista?.cpf ?? '',
        matricula: parcela.bolsista?.matricula ?? '',
        projeto: parcela.projeto?.titulo ?? '',
        chavePix: parcela.bolsista?.chave_pix ?? '',
        banco: parcela.bolsista?.banco ?? '',
        agencia: parcela.bolsista?.agencia ?? '',
        conta: parcela.bolsista?.conta ?? '',
        valor: parcela.valor,
      })),
    [parcelas],
  );
  const semDados = useMemo(() => itensSemDadosDePagamento(itensLista), [itensLista]);
  const entradasDespacho = useMemo(
    () => (lote ? entradasDeDespachoDoLote(parcelas, userCampus.nome) : []),
    [lote, parcelas, userCampus.nome],
  );

  const executar = async (chave: string, fn: () => Promise<unknown>, sucesso: string) => {
    setOcupado(chave);
    try {
      await fn();
      toast.success(sucesso);
      await carregar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível concluir.');
    } finally {
      setOcupado(null);
    }
  };

  if (carregando && !lote) return <PageLoadingSkeleton label="Carregando lote..." />;
  if (!lote) return <p className="text-muted-foreground">Lote não encontrado ou sem acesso.</p>;

  const aberto = lote.situacao === 'aberto';
  const alerta = alertaLoteSemOb(lote);

  const marcarDespachosGerados = () => {
    if (coordenacao && aberto) void bolsasService.atualizarLote(lote.id, { despachos_gerados_em: new Date().toISOString() }).catch(() => undefined);
  };

  const gerarDespachosPorProjeto = () => {
    setDespachos(gerarDespachosDoLote(entradasDespacho));
    marcarDespachosGerados();
  };

  const gerarDespachoUnico = (selecionadas: EntradaDeDespachoDoLote[]) => {
    const despacho = gerarDespachoUnicoDoLote({ ...lote, processo_suap: processo }, selecionadas, userCampus.nome);
    setEscolhendoProjetos(false);
    setDespachos(despacho ? [despacho] : []);
    marcarDespachosGerados();
  };

  const baixarLista = (formato: 'csv' | 'xlsx') => {
    if (semDados.length) toast.warning(`${semDados.length} bolsista(s) sem chave Pix nem conta. Confira antes de enviar.`);
    const linhas = montarLinhasListaPagamento(itensLista);
    const nome = nomeArquivoListaPagamento(lote.created_at, lote.empenho, formato);
    if (formato === 'csv') baixar(gerarCsvListaPagamento(linhas), 'text/csv;charset=utf-8', nome);
    else baixar(gerarXlsxListaPagamento(linhas), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nome);
    if (coordenacao && aberto) void bolsasService.atualizarLote(lote.id, { lista_gerada_em: new Date().toISOString() }).catch(() => undefined);
  };

  return (
    <div className="space-y-6">
      <PageBreadcrumb items={[{ label: 'Lotes de pagamento', to: '/bolsas/lotes' }, { label: loteLabel(lote) }]} />
      <PageHeader
        eyebrow="Lote de pagamento"
        title={`${loteLabel(lote)} · empenho ${lote.empenho}`}
        description={`${parcelas.length} bolsa(s) · ${formatarMoeda(lote.total)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary" className="self-center">{BOLSA_LOTE_SITUACAO_LABEL[lote.situacao]}</Badge>
            <Button variant="outline" onClick={() => setEscolhendoProjetos(true)}><FileText className="mr-2 h-4 w-4" /> Despacho único à Direção</Button>
            <Button variant="outline" onClick={gerarDespachosPorProjeto}><FileText className="mr-2 h-4 w-4" /> Despachos por projeto</Button>
            <Button variant="outline" onClick={() => baixarLista('xlsx')}><Download className="mr-2 h-4 w-4" /> Lista Pix (Excel)</Button>
            <Button variant="outline" onClick={() => baixarLista('csv')}><Download className="mr-2 h-4 w-4" /> Lista Pix (CSV)</Button>
          </div>
        }
      />

      {alerta ? <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">{alerta.mensagem}</div> : null}
      {semDados.length ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
          Sem chave Pix nem conta: {semDados.map((item) => item.nome).join(', ')}.
        </div>
      ) : null}

      {coordenacao && aberto ? (
        <SectionPanel title="Enviar à COFIN" description="Informe o processo do SUAP com os despachos e a lista, depois envie.">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="processo-lote">Processo SUAP</Label>
              <Input id="processo-lote" value={processo} onChange={(e) => setProcesso(e.target.value)} placeholder="23000.000000/2026-00" />
            </div>
            <Button
              variant="outline"
              disabled={ocupado !== null || processo === lote.processo_suap}
              onClick={() => void executar('processo', () => bolsasService.atualizarLote(lote.id, { processo_suap: processo.trim() }), 'Processo salvo.')}
            >
              Salvar processo
            </Button>
            <Button
              disabled={ocupado !== null || !lote.processo_suap}
              title={lote.processo_suap ? undefined : 'Salve o processo do SUAP antes.'}
              onClick={() => void executar('enviar', () => bolsasService.enviarLoteCofin(lote.id), 'Lote marcado como enviado à COFIN.')}
            >
              {ocupado === 'enviar' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Marcar como enviado à COFIN
            </Button>
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={ocupado !== null}
              onClick={() => {
                if (!window.confirm('Cancelar o lote? As bolsas voltam a ficar liberadas, sem lote.')) return;
                void executar('cancelar', () => bolsasService.cancelarLote(lote.id), 'Lote cancelado.').then(() => navigate('/bolsas/lotes'));
              }}
            >
              <XCircle className="mr-2 h-4 w-4" /> Cancelar lote
            </Button>
          </div>
        </SectionPanel>
      ) : null}

      {(cofin || coordenacao) && lote.situacao === 'enviado_cofin' ? (
        <SectionPanel title="Registrar pagamento" description="Quando a OB sair, registre aqui: as bolsas do lote passam a pagas.">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="ob-lote">Número da OB</Label>
              <Input id="ob-lote" value={ob} onChange={(e) => setOb(e.target.value)} placeholder="2026OB000000" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pago-em">Data</Label>
              <Input id="pago-em" type="date" value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
            </div>
            <Button
              disabled={ocupado !== null || !ob.trim() || !pagoEm}
              onClick={() => void executar('pagar', () => bolsasService.registrarPagamento(lote.id, ob.trim(), pagoEm), 'Pagamento registrado.')}
            >
              {ocupado === 'pagar' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Banknote className="mr-2 h-4 w-4" />}
              Registrar OB
            </Button>
          </div>
        </SectionPanel>
      ) : null}

      {lote.situacao === 'pago' ? (
        <p className="text-sm text-muted-foreground">
          Pago pela OB {lote.ob_numero} em {lote.pago_em ? new Date(`${lote.pago_em}T12:00:00`).toLocaleDateString('pt-BR') : ''}.
        </p>
      ) : null}

      <DataTablePanel title="Bolsas do lote">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Bolsista</TableHead>
              <TableHead>CPF</TableHead>
              <TableHead>Projeto</TableHead>
              <TableHead>Parcela</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead>Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {parcelas.map((parcela) => (
              <TableRow key={parcela.id}>
                <TableCell>{parcela.bolsista?.nome}<div className="text-xs text-muted-foreground">{parcela.bolsista?.matricula}</div></TableCell>
                <TableCell>{mascararCpf(parcela.bolsista?.cpf)}</TableCell>
                <TableCell>{parcela.projeto?.titulo}</TableCell>
                <TableCell>{parcelaLabel(parcela.numero, 'curto')}</TableCell>
                <TableCell className="text-right">{formatarMoeda(parcela.valor)}</TableCell>
                <TableCell><Badge variant="outline">{BOLSA_PARCELA_SITUACAO_LABEL[parcela.situacao]}</Badge></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DataTablePanel>

      <BolsaDespachoUnicoDialog open={escolhendoProjetos} onOpenChange={setEscolhendoProjetos} entradas={entradasDespacho} onGerar={gerarDespachoUnico} />
      <BolsaDespachosDialog open={despachos.length > 0} onOpenChange={(aberto2) => !aberto2 && setDespachos([])} titulo="Despacho à Direção de Administração" despachos={despachos} />
    </div>
  );
}
