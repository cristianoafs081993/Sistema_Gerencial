import { useEffect, useState } from 'react';
import { Ban, Copy, ExternalLink, KeyRound, Loader2, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useIsMobile } from '@/hooks/use-mobile';
import { env } from '@/lib/env';
import { formatCompetenciaLabel, formatSuapAccessIdentifier, type ImrCompetencia } from '@/lib/imrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';
import { formatDateTimeBr } from '@/components/imr/imrStatusUi';

interface ImrLinkFornecedorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  competencia: ImrCompetencia;
  initialPortalUrl?: string | null;
  onUpdated: () => Promise<void> | void;
}

export function ImrLinkFornecedorDialog({
  open,
  onOpenChange,
  competencia,
  initialPortalUrl,
  onUpdated,
}: ImrLinkFornecedorDialogProps) {
  const isMobile = useIsMobile();
  const [portalUrl, setPortalUrl] = useState<string>(initialPortalUrl || '');
  const [requireCnpjCheck, setRequireCnpjCheck] = useState<boolean>(competencia.require_cnpj_check);
  const [recipientEmail, setRecipientEmail] = useState<string>(competencia.contrato?.preposto_email || '');
  const [recipientName, setRecipientName] = useState<string>(competencia.contrato?.preposto_nome || '');
  const [customMessage, setCustomMessage] = useState<string>('');
  const [working, setWorking] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPortalUrl(initialPortalUrl || '');
    setRequireCnpjCheck(competencia.require_cnpj_check);
    setRecipientEmail(competencia.contrato?.preposto_email || '');
    setRecipientName(competencia.contrato?.preposto_nome || '');
    setCustomMessage('');
  }, [open, initialPortalUrl, competencia]);

  const compLabel = formatCompetenciaLabel(competencia.ano, competencia.mes).short;
  const hasPendencias = (competencia.documentos || []).some((d) => d.review_status === 'rejeitado');
  const suapPortalUrl = `${env.appOrigin || (typeof window !== 'undefined' ? window.location.origin : 'https://www.siages.com.br')}/portal-fornecedor`;
  const authorizedIds = competencia.contrato?.fornecedor_cpfs_autorizados || [];

  const handleCopyLink = async () => {
    if (!portalUrl) {
      toast.info('Gere um novo link para copiá-lo (por segurança, o token anterior não fica armazenado em texto claro).');
      return;
    }
    try {
      await navigator.clipboard.writeText(portalUrl);
      toast.success('Link copiado para a área de transferência.');
    } catch {
      toast.error('Não foi possível copiar automaticamente. Selecione e copie o link manualmente.');
    }
  };

  const handleRegenerate = async () => {
    setWorking(true);
    try {
      const result = await imrDocumentacaoService.regeneratePortalLink(competencia.id, {
        requireCnpjCheck,
      });
      setPortalUrl(result.portalUrl);
      await onUpdated();
      toast.success('Novo link gerado com segurança. O link anterior deixou de valer.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao regenerar link.');
    } finally {
      setWorking(false);
    }
  };

  const handleRevoke = async () => {
    setWorking(true);
    try {
      await imrDocumentacaoService.revokePortalLink(competencia.id);
      setPortalUrl('');
      await onUpdated();
      toast.success('Link do fornecedor revogado.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao revogar link.');
    } finally {
      setWorking(false);
    }
  };

  const handleSendEmail = async () => {
    if (!portalUrl) {
      toast.error('Gere um novo link acima antes de disparar o e-mail ao fornecedor.');
      return;
    }
    if (!recipientEmail.trim()) {
      toast.error('Informe o e-mail do preposto/fornecedor.');
      return;
    }
    setSendingEmail(true);
    try {
      const res = await imrDocumentacaoService.notifyFornecedorEmail({
        competenciaId: competencia.id,
        tipo: hasPendencias ? 'pendencias' : 'convite',
        portalUrl,
        recipientEmail: recipientEmail.trim(),
        recipientName: recipientName.trim() || undefined,
        customMessage: customMessage.trim() || undefined,
      });
      await onUpdated();
      toast.success(`Notificação enviada para ${res.sentTo}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao enviar e-mail.');
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-xl">
        <DialogHeader>
          <DialogTitle>Acesso do fornecedor — {compLabel}</DialogTitle>
          <DialogDescription>
            Contrato {competencia.contrato?.contrato_numero} · {competencia.contrato?.fornecedor_nome}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                Acesso permanente via SUAP (CPF ou matrícula)
              </span>
              <Link
                to="/portal-fornecedor"
                state={{ voltarPara: '/imr-documentacao' }}
                target={isMobile ? undefined : '_blank'}
                rel={isMobile ? undefined : 'noopener noreferrer'}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                Abrir portal
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
            <div className="flex items-center gap-2">
              <Input readOnly value={suapPortalUrl} className="h-8 font-mono text-xs bg-card" aria-label="Link do portal SUAP do fornecedor" />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 shrink-0"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(suapPortalUrl);
                    toast.success('Link do Portal SUAP copiado.');
                  } catch {
                    toast.error('Não foi possível copiar o link.');
                  }
                }}
                title="Copiar link do portal SUAP"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
            {authorizedIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-muted-foreground">Autorizados:</span>
                {authorizedIds.map((id) => (
                  <Badge key={id} variant="outline" className="bg-card font-mono text-[11px]">
                    {formatSuapAccessIdentifier(id)}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Nenhum CPF ou matrícula SUAP cadastrado neste contrato. Edite o contrato para liberar o login pelo SUAP.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {competencia.token_revoked_at
                  ? `Link revogado em ${formatDateTimeBr(competencia.token_revoked_at)}`
                  : `Validade até ${formatDateTimeBr(competencia.token_expires_at)}`}
              </span>
              <div className="flex items-center gap-2">
                <span>Exigir CNPJ</span>
                <Switch checked={requireCnpjCheck} onCheckedChange={setRequireCnpjCheck} aria-label="Exigir confirmação de CNPJ" />
              </div>
            </div>

            {portalUrl ? (
              <div className="flex items-center gap-2">
                <Input readOnly value={portalUrl} className="font-mono text-xs bg-card" aria-label="Link do portal do fornecedor" />
                <Button type="button" variant="outline" size="icon" onClick={handleCopyLink} title="Copiar link">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Por segurança, o SIAGES armazena apenas o hash do token. Clique em <strong>Gerar novo link</strong> para obter e copiar o endereço desta competência (substitui o anterior).
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleRegenerate} disabled={working}>
                {working ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
                {portalUrl ? 'Regenerar novo link' : 'Gerar novo link'}
              </Button>
              {!competencia.token_revoked_at && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={handleRevoke}
                  disabled={working}
                >
                  <Ban className="mr-1.5 h-3.5 w-3.5" />
                  Revogar acesso
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-foreground">
                {hasPendencias ? 'Notificar ajustes solicitados por e-mail' : 'Enviar convite por e-mail'}
              </h4>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="imr-mail-name">Nome do preposto</Label>
                <Input
                  id="imr-mail-name"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Nome do responsável"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="imr-mail-email">E-mail *</Label>
                <Input
                  id="imr-mail-email"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="preposto@empresa.com.br"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="imr-mail-msg">Mensagem adicional (opcional)</Label>
              <Textarea
                id="imr-mail-msg"
                rows={2}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="Orientações complementares ao fornecedor..."
              />
            </div>
            <div className="flex justify-end">
              <Button type="button" onClick={handleSendEmail} disabled={sendingEmail || !portalUrl}>
                {sendingEmail ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Mail className="mr-1.5 h-4 w-4" />}
                {hasPendencias ? 'Enviar aviso de pendências' : 'Enviar link por e-mail'}
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
