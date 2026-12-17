import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  BOLSA_DOCUMENTO_AVALIACAO_LABEL,
  parcelaLabel,
  type BolsaCompetencia,
  type BolsaCompetenciaDocumento,
} from '@/lib/bolsas';
import { bolsasService } from '@/services/bolsasService';

type Props = {
  competencia: BolsaCompetencia | null;
  onOpenChange: (open: boolean) => void;
};

/** Lista os documentos anexados a uma parcela, com o PDF de cada um. */
export function BolsaDocumentosParcelaDialog({ competencia, onOpenChange }: Props) {
  const [documentos, setDocumentos] = useState<BolsaCompetenciaDocumento[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [abrindo, setAbrindo] = useState<string | null>(null);

  useEffect(() => {
    if (!competencia) return;
    let ativo = true;
    setCarregando(true);
    bolsasService
      .listarDocumentos(competencia.id)
      .then((lista) => {
        if (ativo) setDocumentos(lista);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : 'Não foi possível carregar os documentos.'))
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [competencia]);

  const abrir = async (documento: BolsaCompetenciaDocumento) => {
    if (!documento.storage_path) return;
    // Abre a aba antes do await para o navegador não bloquear o pop-up.
    const janela = window.open('', '_blank');
    setAbrindo(documento.id);
    try {
      const url = await bolsasService.linkDocumento(documento.storage_path);
      if (janela) janela.location.href = url;
      else window.location.assign(url);
    } catch (error) {
      janela?.close();
      toast.error(error instanceof Error ? error.message : 'Não foi possível abrir o PDF.');
    } finally {
      setAbrindo(null);
    }
  };

  return (
    <Dialog open={competencia !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Documentos da {competencia ? parcelaLabel(competencia.numero) : 'parcela'}</DialogTitle>
          <DialogDescription>PDFs enviados pelo orientador.</DialogDescription>
        </DialogHeader>
        {carregando ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : documentos.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">Nenhum documento nesta parcela.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {documentos.map((documento) => (
              <li key={documento.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="font-medium">{documento.titulo}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {documento.apagado_em ? 'PDF já apagado' : documento.nome_arquivo || 'Ainda não enviado'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={documento.avaliacao === 'aprovado' ? 'default' : 'secondary'}>{BOLSA_DOCUMENTO_AVALIACAO_LABEL[documento.avaliacao]}</Badge>
                  {documento.anexado_suap_em ? <Badge variant="outline">No SUAP</Badge> : null}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!documento.storage_path || Boolean(documento.apagado_em) || abrindo === documento.id}
                    onClick={() => void abrir(documento)}
                  >
                    {abrindo === documento.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-2 h-4 w-4" />}
                    Abrir
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {competencia ? (
          <p className="text-sm">
            <Link to={`/bolsas/competencia/${competencia.id}`} className="text-primary hover:underline">Avaliar os documentos desta parcela</Link>
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
