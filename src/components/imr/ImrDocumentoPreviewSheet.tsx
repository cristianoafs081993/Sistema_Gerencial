import { useEffect, useState } from 'react';
import { Check, Download, ExternalLink, FileSpreadsheet, FileText, Loader2, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  formatBytes,
  isPdfFile,
  isSpreadsheetFile,
  type ImrCompetenciaDocumento,
} from '@/lib/imrDocumentacao';
import { parseSpreadsheetPreview, type SpreadsheetPreviewResult } from '@/lib/spreadsheetToPdf';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';
import { REVIEW_STATUS_META } from '@/components/imr/imrStatusUi';

interface ImrDocumentoPreviewSheetProps {
  documento: ImrCompetenciaDocumento | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApprove: (doc: ImrCompetenciaDocumento) => Promise<void>;
  onReject: (doc: ImrCompetenciaDocumento, note: string) => Promise<void>;
}

export function ImrDocumentoPreviewSheet({
  documento,
  open,
  onOpenChange,
  onApprove,
  onReject,
}: ImrDocumentoPreviewSheetProps) {
  const [loading, setLoading] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [spreadsheetPreview, setSpreadsheetPreview] = useState<SpreadsheetPreviewResult | null>(null);
  const [activeSheet, setActiveSheet] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !documento?.storage_path) {
      setSignedUrl(null);
      setSpreadsheetPreview(null);
      setErrorMessage(null);
      setRejectMode(false);
      setRejectNote('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    setSignedUrl(null);
    setSpreadsheetPreview(null);
    setRejectMode(false);
    setRejectNote(documento.review_note || '');

    const load = async () => {
      try {
        const url = await imrDocumentacaoService.getDocumentoSignedUrl(documento.storage_path!);
        if (cancelled) return;
        setSignedUrl(url);

        if (documento.file_name && isSpreadsheetFile(documento.file_name, documento.mime_type)) {
          const buffer = await imrDocumentacaoService.downloadDocumentoArrayBuffer(documento.storage_path!);
          if (cancelled) return;
          const preview = parseSpreadsheetPreview(buffer);
          setSpreadsheetPreview(preview);
          setActiveSheet(preview.sheets[0]?.name || '');
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Não foi possível carregar a visualização.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, documento]);

  if (!documento) return null;

  const isPdf = Boolean(documento.file_name && isPdfFile(documento.file_name, documento.mime_type));
  const isSheet = Boolean(documento.file_name && isSpreadsheetFile(documento.file_name, documento.mime_type));
  const reviewMeta = REVIEW_STATUS_META[documento.review_status];

  const handleApproveClick = async () => {
    setSubmitting(true);
    try {
      await onApprove(documento);
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectNote.trim()) {
      toast.error('Descreva o motivo do ajuste para orientar o fornecedor.');
      return;
    }
    setSubmitting(true);
    try {
      await onReject(documento, rejectNote.trim());
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-4xl">
        <SheetHeader className="border-b border-border bg-card px-6 py-4">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            {isSheet ? (
              <FileSpreadsheet className="h-5 w-5 text-primary" />
            ) : (
              <FileText className="h-5 w-5 text-primary" />
            )}
            <SheetTitle className="text-base">{documento.titulo}</SheetTitle>
            <Badge variant={reviewMeta.variant}>{reviewMeta.label}</Badge>
          </div>
          <SheetDescription className="flex flex-wrap items-center gap-3 text-xs">
            <span>{documento.file_name || 'Sem arquivo'}</span>
            {documento.byte_size ? <span className="font-mono">{formatBytes(documento.byte_size)}</span> : null}
            {documento.version_number > 0 ? <span className="font-mono">v{documento.version_number}</span> : null}
            {signedUrl && (
              <span className="inline-flex items-center gap-2">
                <a
                  href={signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir em nova aba
                </a>
                <a
                  href={signedUrl}
                  download={documento.file_name || undefined}
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar
                </a>
              </span>
            )}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto bg-background p-4 sm:p-6">
          {loading ? (
            <div className="flex h-72 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              Carregando documento...
            </div>
          ) : errorMessage ? (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
              {errorMessage}
            </div>
          ) : isPdf && signedUrl ? (
            <iframe
              title={`Prévia de ${documento.file_name || documento.titulo}`}
              src={signedUrl}
              className="h-[64vh] w-full rounded-xl border border-border bg-card"
            />
          ) : isSheet && spreadsheetPreview ? (
            spreadsheetPreview.sheets.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                A planilha não possui células preenchidas. Use o link acima para baixar o arquivo original.
              </div>
            ) : (
              <Tabs value={activeSheet} onValueChange={setActiveSheet} className="space-y-3">
                <TabsList className="h-auto flex-wrap justify-start gap-1">
                  {spreadsheetPreview.sheets.map((sheet) => (
                    <TabsTrigger key={sheet.name} value={sheet.name}>
                      {sheet.name} ({sheet.totalRows})
                    </TabsTrigger>
                  ))}
                </TabsList>
                {spreadsheetPreview.sheets.map((sheet) => (
                  <TabsContent key={sheet.name} value={sheet.name} className="rounded-xl border border-border bg-card overflow-hidden">
                    <div className="max-h-[58vh] overflow-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            {sheet.headers.map((header, idx) => (
                              <TableHead key={idx} className="whitespace-nowrap text-xs font-bold">
                                {header || `Col ${idx + 1}`}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {sheet.rows.map((row, rowIdx) => (
                            <TableRow key={rowIdx}>
                              {row.map((cell, cellIdx) => (
                                <TableCell key={cellIdx} className="whitespace-nowrap text-xs font-mono">
                                  {cell}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    {sheet.truncated && (
                      <div className="border-t border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
                        Prévia exibindo {sheet.rows.length} de {sheet.totalRows} linhas. Baixe a planilha para inspeção completa.
                      </div>
                    )}
                  </TabsContent>
                ))}
              </Tabs>
            )
          ) : (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Nenhum arquivo disponível para visualização.
            </div>
          )}

          {rejectMode && (
            <div className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-4 space-y-2">
              <label htmlFor="imr-preview-reject-note" className="text-xs font-bold uppercase text-foreground">
                Motivo do ajuste solicitado ao fornecedor
              </label>
              <Textarea
                id="imr-preview-reject-note"
                rows={3}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Ex.: Guia FGTS sem autenticação bancária / folha referente ao mês anterior."
              />
            </div>
          )}
        </div>

        <SheetFooter className="border-t border-border bg-card px-6 py-4 flex-wrap gap-2 sm:justify-between">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Fechar
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {!rejectMode ? (
              <Button
                type="button"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10"
                onClick={() => setRejectMode(true)}
                disabled={submitting}
              >
                <XCircle className="mr-1.5 h-4 w-4" />
                Pedir ajuste
              </Button>
            ) : (
              <Button
                type="button"
                variant="destructive"
                onClick={handleRejectSubmit}
                disabled={submitting}
              >
                {submitting && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                Confirmar pedido de ajuste
              </Button>
            )}
            <Button type="button" onClick={handleApproveClick} disabled={submitting || !documento.storage_path}>
              {submitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}
              Dar Check (OK)
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
