import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { getScreenForPath } from '@/lib/appScreens';
import {
  enviarSugestao,
  SUGESTAO_DESCRICAO_MAX,
  SUGESTAO_TIPO_LABELS,
  validarNovaSugestao,
  type SugestaoTipo,
} from '@/services/sugestoesMelhoria';

const TIPO_PLACEHOLDERS: Record<SugestaoTipo, string> = {
  ideia: 'O que poderia ser melhor ou o que está faltando?',
  problema: 'O que aconteceu? O que você esperava que acontecesse?',
  duvida: 'Qual é a sua dúvida?',
};

interface SugerirMelhoriaDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SugerirMelhoriaDialog({ open, onOpenChange }: SugerirMelhoriaDialogProps) {
  const location = useLocation();
  const descricaoId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<SugestaoTipo>('ideia');
  const [descricao, setDescricao] = useState('');
  const [captura, setCaptura] = useState<File | null>(null);
  const [capturaPreview, setCapturaPreview] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  // A página de origem é a tela aberta quando o formulário foi aberto.
  const [origem, setOrigem] = useState({ path: location.pathname, nome: '' });

  useEffect(() => {
    if (!open) return;
    const screen = getScreenForPath(location.pathname);
    setOrigem({ path: location.pathname, nome: screen?.name ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!captura) {
      setCapturaPreview(null);
      return;
    }
    const url = URL.createObjectURL(captura);
    setCapturaPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [captura]);

  const reset = () => {
    setTipo('ideia');
    setDescricao('');
    setCaptura(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFile = (file: File | null) => {
    if (!file) return;
    const erro = validarNovaSugestao({ descricao: 'xxxxx', captura: file });
    if (erro) {
      toast.error(erro);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setCaptura(file);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const erro = validarNovaSugestao({ descricao, captura });
    if (erro) {
      toast.error(erro);
      return;
    }
    setIsSending(true);
    try {
      await enviarSugestao({ tipo, descricao, captura, paginaPath: origem.path, paginaNome: origem.nome });
      toast.success('Obrigado! Sua sugestão foi enviada. Acompanhe em "Minhas sugestões".');
      reset();
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar a sugestão.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isSending && onOpenChange(next)}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-xl p-4 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader className="text-left">
            <DialogTitle>Sugerir melhoria</DialogTitle>
            <DialogDescription>
              Conte o que pode melhorar no SIAGES. Você acompanha a resposta em{' '}
              <Link to="/sugestoes" className="font-semibold text-primary underline" onClick={() => onOpenChange(false)}>
                Minhas sugestões
              </Link>
              .
            </DialogDescription>
          </DialogHeader>

          <SegmentedControl<SugestaoTipo>
            aria-label="Tipo de sugestão"
            className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
            value={tipo}
            onChange={setTipo}
            options={(Object.keys(SUGESTAO_TIPO_LABELS) as SugestaoTipo[]).map((value) => ({
              value,
              label: SUGESTAO_TIPO_LABELS[value],
            }))}
          />

          <div className="space-y-1.5">
            <label htmlFor={descricaoId} className="text-sm font-semibold text-foreground">
              Descrição
            </label>
            <Textarea
              id={descricaoId}
              value={descricao}
              onChange={(event) => setDescricao(event.target.value)}
              placeholder={TIPO_PLACEHOLDERS[tipo]}
              maxLength={SUGESTAO_DESCRICAO_MAX}
              rows={5}
              className="min-h-[120px] text-base sm:text-sm"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-sm font-semibold text-foreground">Captura de tela (opcional)</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Escolher captura de tela"
              onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
            />
            {capturaPreview ? (
              <div className="relative overflow-hidden rounded-lg border border-border bg-muted/40">
                <img src={capturaPreview} alt="Prévia da captura" className="max-h-48 w-full object-contain" />
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="absolute right-2 top-2 h-8 w-8 rounded-full"
                  aria-label="Remover captura"
                  onClick={() => {
                    setCaptura(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full justify-center gap-2 border-dashed"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="h-4 w-4" />
                Anexar imagem
              </Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            Enviado de: <strong className="text-foreground">{origem.nome || origem.path}</strong>. Seu usuário e campus
            vão junto automaticamente.
          </p>

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSending} className="h-11 sm:h-10">
              Cancelar
            </Button>
            <Button type="submit" disabled={isSending} className="h-11 sm:h-10">
              {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Enviar sugestão
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
