import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { PageBreadcrumb } from '@/components/design-system/PageBreadcrumb';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { BOLSA_COMPETENCIA_SITUACAO_LABEL, BOLSA_TIPO_LABEL, parcelaLabel } from '@/lib/bolsas';
import { bolsasService, type CompetenciaParaAvaliar } from '@/services/bolsasService';

const ORDEM = { enviada: 0, com_pendencia: 1, aberta: 2, aprovada: 3, cancelada: 4 } as const;

export default function BolsasAvaliacao() {
  const [competencias, setCompetencias] = useState<CompetenciaParaAvaliar[] | null>(null);

  useEffect(() => {
    bolsasService
      .listarCompetenciasParaAvaliar()
      .then(setCompetencias)
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Erro ao carregar as parcelas.');
        setCompetencias([]);
      });
  }, []);

  const ordenadas = useMemo(
    () =>
      [...(competencias ?? [])].sort(
        (a, b) => ORDEM[a.situacao] - ORDEM[b.situacao] || (a.projeto?.titulo ?? '').localeCompare(b.projeto?.titulo ?? '', 'pt-BR') || a.numero - b.numero,
      ),
    [competencias],
  );

  if (!competencias) return <PageLoadingSkeleton label="Carregando documentação..." />;
  const enviadas = competencias.filter((comp) => comp.situacao === 'enviada').length;

  return (
    <div className="space-y-6">
      <PageBreadcrumb items={[{ label: 'Bolsas', to: '/bolsas' }, { label: 'Documentação a avaliar' }]} />
      <PageHeader
        title="Documentação a avaliar"
        description={enviadas ? `${enviadas} parcela(s) enviada(s) esperando avaliação.` : 'Nada enviado esperando avaliação.'}
      />
      <DataTablePanel title="Parcelas em andamento">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Projeto</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Parcela</TableHead>
              <TableHead>Orientador</TableHead>
              <TableHead>Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordenadas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">Nenhuma parcela aberta.</TableCell>
              </TableRow>
            ) : null}
            {ordenadas.map((comp) => (
              <TableRow key={comp.id}>
                <TableCell>
                  <Link className="font-medium text-primary hover:underline" to={`/bolsas/competencia/${comp.id}`}>
                    {comp.projeto?.titulo ?? 'Projeto'}
                  </Link>
                </TableCell>
                <TableCell>{comp.projeto ? BOLSA_TIPO_LABEL[comp.projeto.tipo] : ''}</TableCell>
                <TableCell>{parcelaLabel(comp.numero)}</TableCell>
                <TableCell>{comp.projeto?.orientador_nome}</TableCell>
                <TableCell>
                  <Badge variant={comp.situacao === 'enviada' ? 'default' : 'secondary'}>{BOLSA_COMPETENCIA_SITUACAO_LABEL[comp.situacao]}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DataTablePanel>
    </div>
  );
}
