import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Banknote, ClipboardCheck, Download, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';

import { BolsaProjetoDialog } from '@/components/bolsas/BolsaProjetoDialog';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { MobileCardList, MobileDataCard } from '@/components/design-system/ResponsiveDataView';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import {
  BOLSA_TIPO_LABEL,
  alertasDoProjeto,
  formatarMoeda,
  resumirOrcamento,
  type BolsaCompetencia,
  type BolsaParcela,
  type BolsaProjeto,
  type BolsaTipo,
} from '@/lib/bolsas';
import { bolsasService } from '@/services/bolsasService';

type Linha = {
  projeto: BolsaProjeto;
  resumo: ReturnType<typeof resumirOrcamento>;
  alertas: ReturnType<typeof alertasDoProjeto>;
};

export default function BolsasPage() {
  const { userCampus, canAccessScreen } = useAuth();
  const navigate = useNavigate();
  const [projetos, setProjetos] = useState<BolsaProjeto[]>([]);
  const [parcelas, setParcelas] = useState<BolsaParcela[]>([]);
  const [competencias, setCompetencias] = useState<BolsaCompetencia[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState<'todos' | BolsaTipo>('todos');
  const [novoAberto, setNovoAberto] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [listaProjetos, listaParcelas, listaCompetencias] = await Promise.all([
        bolsasService.listarProjetos(userCampus.codigo),
        bolsasService.listarParcelas(),
        bolsasService.listarCompetenciasParaAvaliar(),
      ]);
      setProjetos(listaProjetos);
      setParcelas(listaParcelas);
      setCompetencias(listaCompetencias);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar as bolsas.');
    } finally {
      setCarregando(false);
    }
  }, [userCampus.codigo]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const linhas = useMemo<Linha[]>(() => {
    const termo = busca.trim().toLowerCase();
    return projetos
      .filter((projeto) => tipo === 'todos' || projeto.tipo === tipo)
      .filter((projeto) => !termo || `${projeto.titulo} ${projeto.orientador_nome} ${projeto.edital} ${projeto.empenho}`.toLowerCase().includes(termo))
      .map((projeto) => {
        const doProjeto = parcelas.filter((parcela) => parcela.projeto_id === projeto.id);
        return {
          projeto,
          resumo: resumirOrcamento(projeto.orcamento_total, doProjeto),
          alertas: alertasDoProjeto(projeto, doProjeto, competencias.filter((competencia) => competencia.projeto_id === projeto.id)),
        };
      });
  }, [projetos, parcelas, competencias, busca, tipo]);

  const totais = useMemo(
    () =>
      linhas.reduce(
        (soma, linha) => ({
          orcamento: soma.orcamento + linha.resumo.orcamento,
          previsto: soma.previsto + linha.resumo.previsto,
          pago: soma.pago + linha.resumo.pago,
          aPagar: soma.aPagar + linha.resumo.aPagar,
          saldoLivre: soma.saldoLivre + linha.resumo.saldoLivre,
        }),
        { orcamento: 0, previsto: 0, pago: 0, aPagar: 0, saldoLivre: 0 },
      ),
    [linhas],
  );

  const paraAvaliar = competencias.filter((competencia) => competencia.situacao === 'enviada').length;
  const alertas = linhas.flatMap((linha) => linha.alertas.map((alerta) => ({ ...alerta, projeto: linha.projeto })));

  const exportar = () => {
    const rows = linhas.map(({ projeto, resumo }) => ({
      Projeto: projeto.titulo,
      Tipo: BOLSA_TIPO_LABEL[projeto.tipo],
      Orientador: projeto.orientador_nome,
      Edital: projeto.edital,
      Empenho: projeto.empenho,
      'Orçamento (R$)': resumo.orcamento,
      'Previsto (R$)': resumo.previsto,
      'Pago (R$)': resumo.pago,
      'A pagar (R$)': resumo.aPagar,
      'Saldo livre (R$)': resumo.saldoLivre,
    }));
    const planilha = XLSX.utils.json_to_sheet(rows);
    const pasta = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(pasta, planilha, 'Acompanhamento');
    XLSX.writeFile(pasta, `acompanhamento-bolsas-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  if (carregando && projetos.length === 0) return <PageLoadingSkeleton label="Carregando bolsas..." />;

  const resumoCards = [
    { label: 'Orçamento', valor: totais.orcamento },
    { label: 'Previsto', valor: totais.previsto },
    { label: 'Pago', valor: totais.pago },
    { label: 'A pagar', valor: totais.aPagar },
    { label: 'Saldo livre', valor: totais.saldoLivre },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        description="Projetos de ensino, pesquisa e extensão com bolsistas, orçamento e pagamentos."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/bolsas/avaliacao">
                <ClipboardCheck className="mr-2 h-4 w-4" /> Avaliar meses
                {paraAvaliar ? <Badge className="ml-2" variant="secondary">{paraAvaliar}</Badge> : null}
              </Link>
            </Button>
            {canAccessScreen('bolsas-lotes') ? (
              <Button variant="outline" asChild>
                <Link to="/bolsas/lotes"><Banknote className="mr-2 h-4 w-4" /> Pagamentos</Link>
              </Button>
            ) : null}
            <Button onClick={() => setNovoAberto(true)}>
              <Plus className="mr-2 h-4 w-4" /> Novo projeto
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {resumoCards.map((card) => (
          <div key={card.label} className="rounded-lg border bg-card p-3">
            <p className="text-xs text-muted-foreground">{card.label}</p>
            <p className={`text-lg font-semibold ${card.label === 'Saldo livre' && card.valor < 0 ? 'text-destructive' : ''}`}>{formatarMoeda(card.valor)}</p>
          </div>
        ))}
      </div>

      {alertas.length ? (
        <SectionPanel title="Pontos de atenção">
          <ul className="space-y-2 text-sm">
            {alertas.map((alerta) => (
              <li key={`${alerta.tipo}-${alerta.referenciaId}`} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>
                  <Link className="font-medium underline-offset-2 hover:underline" to={`/bolsas/projeto/${alerta.projeto.id}`}>{alerta.projeto.titulo}</Link>
                  {': '}
                  {alerta.mensagem}
                </span>
              </li>
            ))}
          </ul>
        </SectionPanel>
      ) : null}

      <DataTablePanel
        title="Projetos"
        description={`${linhas.length} projeto(s) do campus ${userCampus.nome}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="w-56 pl-8" placeholder="Buscar projeto ou orientador" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <Select value={tipo} onValueChange={(valor) => setTipo(valor as typeof tipo)}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os tipos</SelectItem>
                {(Object.keys(BOLSA_TIPO_LABEL) as BolsaTipo[]).map((item) => (
                  <SelectItem key={item} value={item}>{BOLSA_TIPO_LABEL[item]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={exportar} disabled={!linhas.length}>
              <Download className="mr-2 h-4 w-4" /> Planilha
            </Button>
          </div>
        }
        mobile={
          <MobileCardList isLoading={carregando} isEmpty={!linhas.length} empty="Nenhum projeto cadastrado.">
            {linhas.map(({ projeto, resumo, alertas: alertasProjeto }) => (
              <MobileDataCard
                key={projeto.id}
                title={projeto.titulo}
                subtitle={projeto.orientador_nome}
                eyebrow={BOLSA_TIPO_LABEL[projeto.tipo]}
                badges={alertasProjeto.length ? <Badge variant="destructive">{alertasProjeto.length} alerta(s)</Badge> : null}
                value={formatarMoeda(resumo.saldoLivre)}
                valueLabel="Saldo livre"
                fields={[
                  { label: 'Orçamento', value: formatarMoeda(resumo.orcamento) },
                  { label: 'Pago', value: formatarMoeda(resumo.pago) },
                ]}
                onClick={() => navigate(`/bolsas/projeto/${projeto.id}`)}
              />
            ))}
          </MobileCardList>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Projeto</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Orientador</TableHead>
              <TableHead className="text-right">Orçamento</TableHead>
              <TableHead className="text-right">Pago</TableHead>
              <TableHead className="text-right">A pagar</TableHead>
              <TableHead className="text-right">Saldo livre</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  {carregando ? 'Carregando...' : 'Nenhum projeto cadastrado.'}
                </TableCell>
              </TableRow>
            ) : (
              linhas.map(({ projeto, resumo, alertas: alertasProjeto }) => (
                <TableRow key={projeto.id} className="cursor-pointer" onClick={() => navigate(`/bolsas/projeto/${projeto.id}`)}>
                  <TableCell>
                    <div className="font-medium">{projeto.titulo}</div>
                    <div className="text-xs text-muted-foreground">
                      {projeto.edital ? `Edital ${projeto.edital}` : 'Sem edital'}
                      {projeto.situacao !== 'ativo' ? ` · ${projeto.situacao}` : ''}
                    </div>
                  </TableCell>
                  <TableCell>{BOLSA_TIPO_LABEL[projeto.tipo]}</TableCell>
                  <TableCell>{projeto.orientador_nome || projeto.orientador_matricula}</TableCell>
                  <TableCell className="text-right">{formatarMoeda(resumo.orcamento)}</TableCell>
                  <TableCell className="text-right">{formatarMoeda(resumo.pago)}</TableCell>
                  <TableCell className="text-right">{formatarMoeda(resumo.aPagar)}</TableCell>
                  <TableCell className={`text-right ${resumo.saldoLivre < 0 ? 'text-destructive' : ''}`}>
                    {formatarMoeda(resumo.saldoLivre)}
                    {alertasProjeto.length ? <AlertTriangle className="ml-1 inline h-3.5 w-3.5 text-amber-500" /> : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </DataTablePanel>

      <BolsaProjetoDialog open={novoAberto} onOpenChange={setNovoAberto} onSaved={(projeto) => navigate(`/bolsas/projeto/${projeto.id}`)} />
    </div>
  );
}
