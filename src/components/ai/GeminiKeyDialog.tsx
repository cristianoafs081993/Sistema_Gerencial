import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, KeyRound, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import {
  GEMINI_KEY_DEFAULT_MESSAGE,
  GEMINI_KEY_DIALOG_EVENT,
  GEMINI_KEY_REQUIRED_EVENT,
  openGeminiKeyDialog,
} from '@/lib/geminiKeyRequired';
import {
  GEMINI_KEY_HELP_URL,
  deleteGeminiKey,
  fetchGeminiKeyStatus,
  saveGeminiKey,
  validateGeminiKeyFormat,
  type GeminiKeyStatus,
} from '@/services/geminiKey';

function describeStatus(status: GeminiKeyStatus | null): string {
  if (!status) return 'Consultando a sua chave…';
  if (status.hasKey) {
    return `Sua chave terminada em ${status.keyHint ?? '••••'} está salva e é usada nos recursos de IA.`;
  }
  if (status.usesSharedKey) {
    return 'Você usa a chave institucional do campus. Se preferir, pode cadastrar a sua própria chave.';
  }
  if (status.required) {
    return 'Você ainda não cadastrou uma chave. Sem ela, os recursos de IA ficam indisponíveis para a sua conta.';
  }
  return 'Você ainda não cadastrou uma chave. Em breve ela será necessária para usar os recursos de IA.';
}

export function GeminiKeyPanel({ onChanged }: { onChanged?: (status: GeminiKeyStatus) => void }) {
  const [status, setStatus] = useState<GeminiKeyStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setStatus(await fetchGeminiKeyStatus());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível consultar a sua chave.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    const formatError = validateGeminiKeyFormat(value);
    if (formatError) {
      toast.error(formatError);
      return;
    }
    setIsSaving(true);
    try {
      const next = await saveGeminiKey(value);
      setStatus(next);
      setValue('');
      onChanged?.(next);
      toast.success(`Chave salva. Ela termina em ${next.keyHint ?? '••••'}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar a chave.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const next = await deleteGeminiKey();
      setStatus(next);
      onChanged?.(next);
      toast.success('Sua chave do Gemini foi apagada.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível apagar a chave.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" data-testid="gemini-key-status">
        {loadError ?? describeStatus(status)}
      </p>

      <div className="space-y-2">
        <label htmlFor="gemini-api-key" className="text-sm font-medium text-foreground">
          {status?.hasKey ? 'Trocar a chave' : 'Chave de API do Gemini'}
        </label>
        <Input
          id="gemini-api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="Cole aqui a chave do Google AI Studio"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && value && !isSaving) void handleSave();
          }}
        />
        <p className="text-xs text-muted-foreground">
          A chave é testada no Google, guardada criptografada e não pode ser lida de volta, nem por você. O uso da IA passa a
          ser cobrado ou limitado na sua conta do Google.{' '}
          <a
            href={GEMINI_KEY_HELP_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
          >
            Criar uma chave no Google AI Studio
            <ExternalLink className="h-3 w-3" />
          </a>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {status?.hasKey ? (
          <Button type="button" variant="outline" onClick={() => void handleDelete()} disabled={isDeleting || isSaving} className="gap-2">
            {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Apagar minha chave
          </Button>
        ) : (
          <span />
        )}
        <Button type="button" onClick={() => void handleSave()} disabled={!value || isSaving || isDeleting} className="gap-2">
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
          {status?.hasKey ? 'Trocar chave' : 'Salvar chave'}
        </Button>
      </div>
    </div>
  );
}

/** Diálogo da chave + aviso global quando uma função de IA recusa por falta de chave. */
export function GeminiKeyHost() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    const handleRequired = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message || GEMINI_KEY_DEFAULT_MESSAGE;
      toast.error(message, {
        id: 'gemini-key-required',
        duration: 10000,
        action: { label: 'Cadastrar chave', onClick: () => openGeminiKeyDialog() },
      });
    };
    window.addEventListener(GEMINI_KEY_DIALOG_EVENT, handleOpen);
    window.addEventListener(GEMINI_KEY_REQUIRED_EVENT, handleRequired);
    return () => {
      window.removeEventListener(GEMINI_KEY_DIALOG_EVENT, handleOpen);
      window.removeEventListener(GEMINI_KEY_REQUIRED_EVENT, handleRequired);
    };
  }, []);

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" />
            Chave do Gemini (IA)
          </DialogTitle>
          <DialogDescription>
            Os recursos de IA do SIAGES usam o Gemini, do Google. Fora do campus Currais Novos, cada pessoa usa a própria chave.
          </DialogDescription>
        </DialogHeader>
        {open ? <GeminiKeyPanel /> : null}
      </DialogContent>
    </Dialog>
  );
}
