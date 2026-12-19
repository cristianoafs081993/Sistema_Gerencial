import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/utils';
import { transparenciaService, type PortalDocumentoEmpenho } from '@/services/transparencia';

function formatData(value: string | null) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
}

function valorDoDocumento(doc: PortalDocumentoEmpenho) {
  return doc.valor ?? doc.valorDocumento ?? 0;
}

/**
 * NS (liquidação) e OB (pagamento) do empenho no Portal da Transparência, com a
 * observação de cada uma e a NP/RP do SIAFI a que foi ligada.
 */
export function EmpenhoDocumentosPortal({ numero, ug, enabled }: { numero: string; ug?: string; enabled: boolean }) {
  const query = useQuery({
    queryKey: ['portal-documentos-empenho', numero, ug],
    queryFn: () => transparenciaService.getDocumentosPortalPorEmpenho(numero, ug),
    enabled: enabled && !!numero,
    staleTime: 60_000,
    retry: false,
  });

  const docs = query.data?.documentos ?? [];
  const liquidado = docs.filter((doc) => doc.docTipo === 'NS').reduce((acc, doc) => acc + valorDoDocumento(doc), 0);
  const pago = docs.filter((doc) => doc.docTipo === 'OB').reduce((acc, doc) => acc + valorDoDocumento(doc), 0);
  const semVinculo = docs.filter((doc) => !doc.documentoHabilId && (doc.docTipo === 'NS' || doc.docTipo === 'OB')).length;

  const resumo = docs.length > 0 ? (
    <div data-testid="portal-docs-resumo" className="flex max-w-full flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <p className="whitespace-nowrap">Liquidado (NS): <strong className="text-foreground">{formatCurrency(liquidado)}</strong></p>
      <p className="whitespace-nowrap">Pago (OB): <strong className="text-foreground">{formatCurrency(pago)}</strong></p>
    </div>
  ) : undefined;

  return (
    <SectionPanel title="LIQUIDAÇÕES E PAGAMENTOS" actions={resumo}>
      <div className="space-y-3 p-4 text-sm">
        {query.isLoading ? (
          <p role="status">Consultando NS e OB…</p>
        ) : query.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            Não foi possível consultar as NS e OB deste empenho.
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>Tentar novamente</Button>
          </div>
        ) : docs.length === 0 ? (
          <p className="text-muted-foreground">
            {query.data?.sincronizadoEm
              ? 'O Portal da Transparência não mostra NS nem OB deste empenho no ano.'
              : 'Este empenho ainda não foi consultado no Portal da Transparência. A atualização é automática ao longo do dia.'}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/30 text-xs font-bold uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2">Data</th>
                    <th className="p-2">Documento</th>
                    <th className="p-2">NP / RP</th>
                    <th className="p-2 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((doc) => (
                    <tr key={doc.documento} className="border-t border-border align-top">
                      <td className="whitespace-nowrap p-2 font-mono text-muted-foreground">{formatData(doc.dataEmissao)}</td>
                      <td className="min-w-[220px] p-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-primary">{doc.documento}</span>
                          <Badge variant="outline" className="px-1 py-0 text-[10px] uppercase">{doc.docTipo}</Badge>
                        </div>
                        {doc.favorecidoNome && <p className="mt-0.5 font-medium text-foreground">{doc.favorecidoNome}</p>}
                        {doc.observacao && <p className="mt-0.5 leading-snug text-muted-foreground">{doc.observacao}</p>}
                      </td>
                      <td className="whitespace-nowrap p-2 font-mono">
                        {doc.documentoHabilId ?? <span className="text-muted-foreground">Não identificada</span>}
                      </td>
                      <td className="whitespace-nowrap p-2 text-right font-medium">{formatCurrency(valorDoDocumento(doc))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Fonte: Portal da Transparência
              {query.data?.sincronizadoEm ? `, atualizado em ${format(new Date(query.data.sincronizadoEm), 'dd/MM/yyyy HH:mm')}` : ''}.
              {' '}A NP/RP é ligada pelo processo e pelo favorecido citados na observação.
              {semVinculo > 0 ? ` ${semVinculo} documento(s) sem NP/RP identificada.` : ''}
            </p>
          </>
        )}
      </div>
    </SectionPanel>
  );
}
