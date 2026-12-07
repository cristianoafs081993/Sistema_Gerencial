import { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  buildClaudeCodeCommand,
  createMcpToken,
  listMcpTokens,
  mcpServerUrl,
  mcpTokenStatus,
  revokeMcpToken,
  type CreatedMcpToken,
  type McpToken,
} from '@/services/mcpTokens';

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString('pt-BR') : '—';
}

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copiado.`);
  } catch {
    toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.');
  }
}

export function McpTokensPanel() {
  const [tokens, setTokens] = useState<McpToken[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('Claude');
  const [validDays, setValidDays] = useState('90');
  const [isBusy, setIsBusy] = useState(false);
  const [created, setCreated] = useState<CreatedMcpToken | null>(null);

  const reload = useCallback(async () => {
    try {
      setTokens(await listMcpTokens());
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar os tokens.');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleCreate = async () => {
    const days = Number(validDays);
    if (!name.trim()) return toast.error('Dê um nome ao token, por exemplo "Claude Code no notebook".');
    if (!Number.isInteger(days) || days < 1 || days > 365) return toast.error('A validade deve ficar entre 1 e 365 dias.');
    setIsBusy(true);
    try {
      setCreated(await createMcpToken(name, days));
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível criar o token.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRevoke = async (token: McpToken) => {
    setIsBusy(true);
    try {
      await revokeMcpToken(token.id);
      if (created?.id === token.id) setCreated(null);
      toast.success(`Token "${token.name}" revogado.`);
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível revogar o token.');
    } finally {
      setIsBusy(false);
    }
  };

  const url = mcpServerUrl();

  return (
    <SectionPanel
      title="Acesso por IA (servidor MCP)"
      description="Tokens pessoais para o Claude consultar o SIAGES em seu nome, somente leitura e com as suas permissões. Toda consulta fica registrada."
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-end">
          <label className="flex-1 space-y-1 text-sm">
            <span className="font-medium">Nome do token</span>
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
          </label>
          <label className="w-full space-y-1 text-sm md:w-40">
            <span className="font-medium">Validade (dias)</span>
            <Input type="number" min={1} max={365} value={validDays} onChange={(event) => setValidDays(event.target.value)} />
          </label>
          <Button type="button" onClick={() => void handleCreate()} disabled={isBusy}>
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            Gerar token
          </Button>
        </div>

        {created ? (
          <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm" data-testid="mcp-created-token">
            <p className="font-medium">Copie agora: este token não será mostrado de novo.</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all rounded bg-background px-2 py-1 text-xs">{created.token}</code>
              <Button type="button" size="sm" variant="outline" onClick={() => void copy(created.token, 'Token')}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-muted-foreground">Para o Claude Code, rode no terminal:</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all rounded bg-background px-2 py-1 text-xs">{buildClaudeCodeCommand(url, created.token)}</code>
              <Button type="button" size="sm" variant="outline" onClick={() => void copy(buildClaudeCodeCommand(url, created.token), 'Comando')}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : null}

        <p className="text-xs text-muted-foreground">
          Endereço do servidor: <code>{url}</code>
        </p>

        {loadError ? <p className="text-sm text-muted-foreground">{loadError}</p> : null}
        {!tokens && !loadError ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando tokens...
          </div>
        ) : null}

        {tokens && tokens.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Início</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expira em</TableHead>
                <TableHead>Último uso</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {tokens.map((token) => {
                const status = mcpTokenStatus(token);
                return (
                  <TableRow key={token.id}>
                    <TableCell>{token.name}</TableCell>
                    <TableCell><code className="text-xs">{token.tokenPrefix}…</code></TableCell>
                    <TableCell>
                      <Badge variant={status === 'ativo' ? 'default' : 'secondary'}>{status}</Badge>
                    </TableCell>
                    <TableCell>{formatDate(token.expiresAt)}</TableCell>
                    <TableCell>{formatDate(token.lastUsedAt)}</TableCell>
                    <TableCell className="text-right">
                      {status === 'ativo' ? (
                        <Button type="button" size="sm" variant="ghost" onClick={() => void handleRevoke(token)} disabled={isBusy}>
                          <Trash2 className="h-4 w-4" /> Revogar
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : null}
        {tokens && tokens.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum token criado.</p> : null}
      </div>
    </SectionPanel>
  );
}
