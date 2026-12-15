import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ClipboardCheck, Loader2, PackagePlus } from 'lucide-react';
import { toast } from 'sonner';

import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import {
  BOLSA_LOTE_SITUACAO_LABEL,
  agruparParcelasEmLotes,
  alertaLoteSemOb,
  competenciaLabel,
  formatarMoeda,
  type BolsaLote,
} from '@/lib/bolsas';
import { bolsasService, type ParcelaComContexto } from '@/services/bolsasService';

export default function BolsasLotes() {
  const navigate = useNavigate();
  const { userCampus } = useAuth();
  const [lotes, setLotes] = useState<BolsaLote[]>([]);
  const [liberadas, setLiberadas] = useState<ParcelaComContexto[]>([]);
  const [coordenacao, setCoordenacao] = useState(false);
  const [paraAvaliar, setParaAvaliar] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [criando, setCriando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [listaLotes, parcelas, souCoord, competencias] = await Promise.all([
        bolsasService.listarLotes(userCampus.codigo),
        bolsasService.listarParcelasComContexto({ situacao: 'liberada' }),
        bolsasService.souCoordenacao(),
        bolsasService.listarCompetenciasParaAvaliar().catch(() => []),
      ]);
      setLotes(listaLotes);
      setLiberadas(parcelas);
      setCoordenacao(souCoord);
      setParaAvaliar(competencias.filter((competencia) => competencia.situacao === 'enviada').length);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar os lotes.');
    } finally {
      setCarregando(false);
    }
  }, [userCampus.codigo]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const grupos = useMemo(
    () => agruparParcelasEmLotes(liberadas.map((parcela) => ({ ...parcela, empenho: parcela.projeto?.empenho ?? '' }))),
    [liberadas],
  );
  const alertas = useMemo(() => lotes.map((lote) => alertaLoteSemOb(lote)).filter((alerta) => alerta !== null), [lotes]);

  const criarLote = async (chave: string, parcelaIds: string[]) => {
    setCriando(chave);
    try {
      const id = await bolsasService.criarLote(parcelaIds);
      toast.success('Lote criado.');
      navigate(`/bolsas/lotes/${id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível criar o lote.');
    } finally {
      setCriando(null);
    }
  };

  if (carregando && lotes.length === 0 && liberadas.length === 0) return <PageLoadingSkeleton label="Carregando lotes..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bolsas"
        title="Lotes de pagamento"
        description="Junte as bolsas liberadas num lote por mês e empenho, gere os despachos e a lista Pix e acompanhe a OB."
        actions={
          coordenacao ? (
            <Button variant="outline" asChild>
              <Link to="/bolsas/avaliacao">
                <ClipboardCheck className="mr-2 h-4 w-4" /> Avaliar meses
                {paraAvaliar ? <Badge className="ml-2" variant="secondary">{paraAvaliar}</Badge> : null}
              </Link>
            </Button>
          ) : null
        }
      />

      {alertas.length ? (
        <div className="space-y-2">
          {alertas.map((alerta) => (
            <div key={alerta.referenciaId} className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
              <AlertTriangle className="h-4 w-4 text-amber-600" /> {alerta.mensagem}
            </div>
          ))}
        </div>
      ) : null}

      {coordenacao ? (
        <SectionPanel title="Bolsas liberadas, ainda sem lote" description="Cada linha vira um lote: mesmo mês e mesmo empenho.">
          {grupos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma bolsa liberada esperando lote.</p>
          ) : (
            <div className="space-y-2">
              {grupos.map((grupo) => (
                <div key={grupo.chave} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                  <div>
                    <div className="font-medium">{competenciaLabel(grupo.ano, grupo.mes, 'longo')} · empenho {grupo.empenho || 'sem empenho'}</div>
                    <div className="text-muted-foreground">{grupo.parcelaIds.length} bolsa(s) · {formatarMoeda(grupo.total)}</div>
                  </div>
                  <Button size="sm" disabled={!grupo.empenho || criando !== null} onClick={() => void criarLote(grupo.chave, grupo.parcelaIds)}>
                    {criando === grupo.chave ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PackagePlus className="mr-2 h-4 w-4" />}
                    Criar lote
                  </Button>
                </div>
              ))}
            </div>
          )}
        </SectionPanel>
      ) : null}

      <DataTablePanel title="Lotes" description={`${lotes.length} lote(s) no campus.`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mês</TableHead>
              <TableHead>Empenho</TableHead>
              <TableHead>Processo SUAP</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>OB</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lotes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">Nenhum lote ainda.</TableCell>
              </TableRow>
            ) : null}
            {lotes.map((lote) => (
              <TableRow key={lote.id}>
                <TableCell>
                  <Link className="font-medium text-primary hover:underline" to={`/bolsas/lotes/${lote.id}`}>
                    {competenciaLabel(lote.ano, lote.mes)}
                  </Link>
                </TableCell>
                <TableCell>{lote.empenho}</TableCell>
                <TableCell>{lote.processo_suap || '-'}</TableCell>
                <TableCell className="text-right">{formatarMoeda(lote.total)}</TableCell>
                <TableCell><Badge variant="secondary">{BOLSA_LOTE_SITUACAO_LABEL[lote.situacao]}</Badge></TableCell>
                <TableCell>{lote.ob_numero || '-'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DataTablePanel>
    </div>
  );
}
