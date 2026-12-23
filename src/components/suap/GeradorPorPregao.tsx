import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Search, X } from 'lucide-react';

import { MinutaAtaPainel } from '@/components/licitacoes/MinutaAtaPainel';
import { MinutaContratoButton } from '@/components/licitacoes/MinutaContratoButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatDataCurta, formatMoeda } from '@/lib/atasSaldoView';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { formatarNumeroPregao, lerNumeroPregao, numeroPregaoValido } from '@/lib/pregaoNumero';
import { licitacoesPncpService, type LicitacaoPncpRow } from '@/services/licitacoesPncp';

export type TipoDocumentoPregao = 'ata' | 'contrato';

const TITULOS: Record<TipoDocumentoPregao, string> = { ata: 'Ata de registro de preços', contrato: 'Minuta de contrato' };
const campusNome = (uasg: string | null) => IFRN_CAMPUSES.find((c) => c.codigo === uasg)?.nome ?? uasg ?? '';

type Busca = { uasg: string; numero: string; ano: string };

type Props = {
  tipo: TipoDocumentoPregao;
  processo?: string;
  uasgInicial?: string;
  onVoltar: () => void;
  onFechar: () => void;
};

/** Ata ou contrato dentro do SUAP: a pessoa informa o pregão, confere os dados dele e gera a minuta. Não usa IA. */
export function GeradorPorPregao({ tipo, processo = '', uasgInicial = '', onVoltar, onFechar }: Props) {
  const [uasg, setUasg] = useState(uasgInicial);
  const [numero, setNumero] = useState('');
  const [ano, setAno] = useState(String(new Date().getFullYear()));
  const [busca, setBusca] = useState<Busca | null>(null);
  const [escolhido, setEscolhido] = useState<LicitacaoPncpRow | null>(null);
  const anoRef = useRef<HTMLInputElement>(null);
  const valido = Boolean(uasg) && numeroPregaoValido({ numero, ano });

  const doProcesso = useQuery({
    queryKey: ['gerador-pregao-processo', processo],
    queryFn: () => licitacoesPncpService.buscarPregoesDoProcesso(processo),
    enabled: Boolean(processo),
  });
  const encontrados = useQuery({
    queryKey: ['gerador-pregao-numero', busca],
    queryFn: () => licitacoesPncpService.buscarPregoesPorNumero(busca as Busca),
    enabled: Boolean(busca),
  });
  const detalhe = useQuery({
    queryKey: ['gerador-pregao-detalhe', escolhido?.numeroControlePncp],
    queryFn: () => licitacoesPncpService.getDetalhe((escolhido as LicitacaoPncpRow).numeroControlePncp),
    enabled: Boolean(escolhido),
  });

  const digitarNumero = (texto: string) => {
    const lido = lerNumeroPregao(texto);
    setNumero(lido.numero);
    if (lido.ano) setAno(lido.ano);
    // "/" leva ao ano, como a pessoa escreveria "90006/2026".
    else if (/\d\s*[/-]\s*$/.test(texto)) { anoRef.current?.focus(); anoRef.current?.select(); }
  };

  const buscar = (event: FormEvent) => {
    event.preventDefault();
    if (!valido) return;
    setEscolhido(null);
    setBusca({ uasg, numero, ano });
  };

  const sugeridos = busca ? [] : doProcesso.data ?? [];
  const itens = detalhe.data?.itens ?? [];
  const temVencedor = itens.some((item) => item.resultados.length > 0);

  return (
    <main className="flex h-screen flex-col bg-surface-card font-ui">
      <header className="flex items-center gap-3 border-b border-border px-5 py-4">
        <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={escolhido ? () => setEscolhido(null) : onVoltar}>
          <ArrowLeft className="h-4 w-4" />{escolhido ? 'Outro pregão' : 'Outro documento'}
        </Button>
        <h1 className="text-lg font-semibold text-text-primary">{TITULOS[tipo]}</h1>
        <Button type="button" variant="ghost" size="icon" className="ml-auto" aria-label="Fechar" onClick={onFechar}><X className="h-4 w-4" /></Button>
      </header>

      <div className="mx-auto w-full max-w-2xl flex-1 space-y-5 overflow-y-auto px-5 py-6">
        {!escolhido ? (
          <>
            <form onSubmit={buscar} className="space-y-4 rounded-lg border border-border p-4">
              <p className="text-sm font-medium text-text-primary">Qual pregão deseja utilizar?</p>
              <div className="space-y-1">
                <Label htmlFor="pregao-campus" className="text-xs">Campus que realizou o pregão</Label>
                <Select value={uasg} onValueChange={setUasg}>
                  <SelectTrigger id="pregao-campus"><SelectValue placeholder="Escolha o campus" /></SelectTrigger>
                  <SelectContent>
                    {IFRN_CAMPUSES.map((c) => <SelectItem key={c.codigo} value={c.codigo}>{c.nome} · UASG {c.codigo}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor="pregao-numero" className="text-xs">Número</Label>
                  <Input id="pregao-numero" autoFocus inputMode="numeric" autoComplete="off" placeholder="00000" value={numero} onChange={(e) => digitarNumero(e.target.value)} className="h-12 w-32 text-center font-mono text-2xl tracking-widest" />
                </div>
                <span aria-hidden="true" className="pb-2 text-2xl text-muted-foreground">/</span>
                <div className="space-y-1">
                  <Label htmlFor="pregao-ano" className="text-xs">Ano</Label>
                  <Input id="pregao-ano" ref={anoRef} inputMode="numeric" autoComplete="off" maxLength={4} value={ano} onChange={(e) => setAno(e.target.value.replace(/\D/g, '').slice(0, 4))} className="h-12 w-28 text-center font-mono text-2xl tracking-widest" />
                </div>
                <Button type="submit" className="h-12 gap-2" disabled={!valido || encontrados.isFetching}>
                  {encontrados.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}Buscar
                </Button>
              </div>
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {valido ? <>Pregão <strong className="font-mono text-text-primary">{formatarNumeroPregao(numero, ano)}</strong> · {campusNome(uasg)}</> : 'Digite o número e confira o ano.'}
              </p>
            </form>

            {sugeridos.length ? <ListaPregoes titulo="Pregão deste processo" pregoes={sugeridos} onEscolher={setEscolhido} /> : null}
            {encontrados.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível buscar o pregão. Tente novamente.</p> : null}
            {busca && encontrados.data?.length ? <ListaPregoes titulo="Confira antes de continuar" pregoes={encontrados.data} onEscolher={setEscolhido} /> : null}
            {busca && encontrados.data?.length === 0 ? (
              <p role="alert" className="rounded-lg border border-border p-4 text-sm text-text-primary">
                O pregão {formatarNumeroPregao(busca.numero, busca.ano)} de {campusNome(busca.uasg)} não está no SIAGES. Confira o número, o ano e o campus.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <ResumoPregao pregao={escolhido} />
            {detalhe.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando itens e fornecedores...</p> : null}
            {detalhe.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar os itens do pregão. Tente novamente.</p> : null}
            {detalhe.data && tipo === 'ata' && !escolhido.srp ? <p role="alert" className="text-sm text-text-primary">Este pregão não é de registro de preços, então não gera ata. Use a minuta de contrato.</p>
              : detalhe.data && !temVencedor ? <p role="alert" className="text-sm text-text-primary">O SIAGES ainda não tem os fornecedores vencedores deste pregão. Eles aparecem depois da homologação no PNCP.</p>
                : detalhe.data && tipo === 'ata' ? <MinutaAtaPainel pregao={escolhido} itens={itens} />
                  : detalhe.data ? <MinutaContratoButton pregao={escolhido} itens={itens} abertoInicial /> : null}
          </>
        )}
      </div>
    </main>
  );
}

function ResumoPregao({ pregao }: { pregao: LicitacaoPncpRow }) {
  return (
    <div className="space-y-1 rounded-lg border border-border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="font-mono text-lg text-text-primary">{formatarNumeroPregao(pregao.numeroCompra, pregao.anoCompra)}</strong>
        <span className="text-text-primary">{campusNome(pregao.uasgCodigo)}</span>
        {pregao.srp ? <Badge variant="outline">Registro de preços</Badge> : null}
      </div>
      <p className="text-text-primary">{pregao.objetoCompra ?? 'Objeto não informado'}</p>
      <p className="text-xs text-muted-foreground">
        Processo {pregao.processo ?? 'não informado'} · sessão {formatDataCurta(pregao.dataEncerramentoProposta)}
        {pregao.valorTotalHomologado ? ` · homologado ${formatMoeda(pregao.valorTotalHomologado)}` : ' · sem homologação'}
      </p>
    </div>
  );
}

function ListaPregoes({ titulo, pregoes, onEscolher }: { titulo: string; pregoes: LicitacaoPncpRow[]; onEscolher: (pregao: LicitacaoPncpRow) => void }) {
  return (
    <section aria-label={titulo} className="space-y-2">
      <h2 className="text-sm font-medium text-text-primary">{titulo}</h2>
      {pregoes.map((pregao) => (
        <div key={pregao.numeroControlePncp} className="space-y-2">
          <ResumoPregao pregao={pregao} />
          <Button type="button" onClick={() => onEscolher(pregao)}>Usar o pregão {formatarNumeroPregao(pregao.numeroCompra, pregao.anoCompra)}</Button>
        </div>
      ))}
    </section>
  );
}
