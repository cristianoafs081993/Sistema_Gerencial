import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock3, Download, Timer, FlaskConical, Keyboard, MapPin, RefreshCw, Users } from 'lucide-react';
import { toast } from 'sonner';

import { StatCard } from '@/components/StatCard';
import { LoadingState } from '@/components/design-system/LoadingState';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  campusNome,
  diagnosticoParaCsv,
  gerarRespostasExemplo,
  resumirDiagnostico,
  rotulo,
  SETORES,
  type RespostaDiagnostico,
} from '@/lib/diagnosticoImplantacao';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { cn } from '@/lib/utils';
import { listarRespostas } from '@/services/diagnosticoImplantacao';

const TODOS = '__todos__';
const TOTAL_UNIDADES = IFRN_CAMPUSES.length;
const fmt = (valor: number, casas = 1) => valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const pct = (valor: number) => `${Math.round(valor * 100)}%`;

type Linha = { id: string; nome: string; detalhe?: string; valor: number; texto: string };

function Barras({ linhas, maximo, cor = 'bg-brand-sky' }: { linhas: Linha[]; maximo: number; cor?: string }) {
  if (!linhas.length) return <p className="text-sm text-muted-foreground">Sem dados.</p>;
  return (
    <div className="space-y-2.5">
      {linhas.map((linha) => (
        <div key={linha.id} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_3.5rem] items-center gap-3 text-[13px]">
          <div className="min-w-0">
            <p className="font-semibold text-foreground">{linha.nome}</p>
            {linha.detalhe ? <p className="text-xs text-muted-foreground">{linha.detalhe}</p> : null}
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-muted">
            <div className={cn('h-full rounded-full transition-[width]', cor)} style={{ width: `${maximo ? Math.max(2, (linha.valor / maximo) * 100) : 0}%` }} />
          </div>
          <span className="text-right font-mono tabular-nums">{linha.texto}</span>
        </div>
      ))}
    </div>
  );
}

export default function DiagnosticoResultados() {
  const [respostas, setRespostas] = useState<RespostaDiagnostico[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [exemplo, setExemplo] = useState(false);
  const [campus, setCampus] = useState(TODOS);
  const [setor, setSetor] = useState(TODOS);
  const respostasExemplo = useMemo(() => gerarRespostasExemplo(), []);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      setRespostas(await listarRespostas());
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Falha ao carregar as respostas.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const base = exemplo ? respostasExemplo : respostas;
  const filtradas = useMemo(
    () => base.filter((r) => (campus === TODOS || r.campus_uasg === campus) && (setor === TODOS || r.setor === setor)),
    [base, campus, setor],
  );
  const resumo = useMemo(() => resumirDiagnostico(filtradas), [filtradas]);
  const n = resumo.total;

  const exportar = () => {
    const blob = new Blob([`\uFEFF${diagnosticoParaCsv(base)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exemplo ? 'diagnostico-siages-exemplo.csv' : 'diagnostico-siages.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const corCelula = (indice: number) => {
    const alfa = Math.min(1, indice / 4);
    return { background: `rgba(30, 136, 229, ${(alfa * 0.85).toFixed(2)})`, color: alfa > 0.55 ? '#fff' : undefined };
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Diagnóstico da implantação"
        description="Respostas do questionário aplicado antes das capacitações: onde dói mais, onde a paleta de comandos rende mais e como cada público prefere aprender."
        actions={
          <div className="flex flex-wrap gap-2">
            {exemplo ? <Badge variant="outline" className="border-warning/40 bg-warning/10 text-warning">Dados de exemplo</Badge> : null}
            <Button type="button" variant="outline" size="sm" onClick={() => setExemplo((v) => !v)}>
              <FlaskConical className="h-4 w-4" />
              {exemplo ? 'Ver respostas reais' : 'Ver com dados de exemplo'}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={exportar} disabled={!base.length}>
              <Download className="h-4 w-4" />
              Exportar CSV
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void carregar()} disabled={carregando} aria-label="Atualizar">
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        }
        toolbar={
          <div className="flex flex-wrap gap-2">
            <Select value={campus} onValueChange={setCampus}>
              <SelectTrigger className="h-9 w-[220px]" aria-label="Filtrar campus"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos os campi</SelectItem>
                {[...IFRN_CAMPUSES].sort((a, b) => a.nome.localeCompare(b.nome)).map((c) => <SelectItem key={c.codigo} value={c.codigo}>{c.nome}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={setor} onValueChange={setSetor}>
              <SelectTrigger className="h-9 w-[260px]" aria-label="Filtrar setor"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos os setores</SelectItem>
                {SETORES.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        }
      />

      {exemplo ? (
        <p className="text-sm text-muted-foreground">Respostas fictícias geradas na própria tela, só para ver como os gráficos ficam. Nada disso foi respondido nem é salvo.</p>
      ) : null}

      {erro && !exemplo ? (
        <SectionPanel className="border-destructive/30 bg-destructive/5">
          <p className="text-sm font-semibold text-destructive">Não foi possível carregar as respostas: {erro}</p>
        </SectionPanel>
      ) : null}

      {carregando && !exemplo ? (
        <LoadingState label="Carregando respostas" />
      ) : n === 0 ? (
        <SectionPanel>
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-foreground">{base.length ? 'Nenhuma resposta com esses filtros.' : 'Ainda não há respostas.'}</p>
            <p className="mt-1 text-sm text-muted-foreground">Compartilhe o link /diagnostico com os servidores, ou veja como fica com os dados de exemplo.</p>
          </div>
        </SectionPanel>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard title="Respostas" value={n} icon={Users} />
            <StatCard title="Unidades com resposta" value={`${resumo.campiComResposta}/${TOTAL_UNIDADES}`} subtitle="campi e Reitoria" icon={MapPin} />
            <StatCard title="Planilhas paralelas" value={`${fmt(resumo.horasPlanilhasMedia)} h`} subtitle="média por semana" icon={Clock3} />
            <StatCard title="Tarefas repetitivas" value={`${fmt(resumo.horasPaletaSemanaMedia)} h`} subtitle="por pessoa por semana, cobertas pela paleta" icon={Timer} />
            <StatCard title="Já usam a paleta" value={pct(resumo.parcelaUsaPaleta)} subtitle="Ctrl+K na extensão" icon={Keyboard} />
          </div>

          <SectionPanel title="Por onde começar: dores mais pesadas" description="Índice de 0 a 4: peso médio da tarefa, contando como zero quem não a faz. Embaixo, a funcionalidade do SIAGES que resolve.">
            <Barras maximo={4} linhas={resumo.dores.map((d) => ({ id: d.id, nome: d.label, detalhe: `SIAGES: ${d.funcionalidade}`, valor: d.indice, texto: fmt(d.indice) }))} />
          </SectionPanel>

          <div className="grid gap-4 xl:grid-cols-2">
            <SectionPanel title="Prioridade declarada" description="Parcela que pôs a tarefa entre as 3 que quer resolver primeiro.">
              <Barras maximo={n} cor="bg-primary" linhas={resumo.prioridades.slice(0, 8).map((p) => ({ id: p.id, nome: p.label, valor: p.total, texto: pct(p.total / n) }))} />
            </SectionPanel>
            <SectionPanel title="Onde a paleta de comandos rende mais" description={`Horas por semana estimadas por pessoa em cada tarefa (vezes por dia × minutos por vez × 5 dias). Somando todos: ${fmt(resumo.horasPaletaSemanaTotal)} h por semana.`}>
              <Barras maximo={Math.max(0.1, ...resumo.paleta.map((p) => p.horasSemana))} cor="bg-brand-cyan" linhas={resumo.paleta.map((p) => ({ id: p.id, nome: p.label, detalhe: `Paleta: ${p.comando} · ${pct(p.parcelaFaz)} fazem`, valor: p.horasSemana, texto: `${fmt(p.horasSemana)} h` }))} />
            </SectionPanel>
          </div>

          <SectionPanel title="Dor por setor" description="Índice de 0 a 4 nas 8 tarefas mais pesadas. Use para montar a trilha de cada público.">
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-1 text-xs">
                <thead>
                  <tr>
                    <th className="p-1.5 text-left font-bold text-muted-foreground">Setor</th>
                    {resumo.topDores.map((t) => <th key={t.id} className="min-w-[88px] p-1.5 text-left align-bottom font-bold text-muted-foreground">{t.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {resumo.porSetor.map((s) => (
                    <tr key={s.id}>
                      <td className="whitespace-nowrap p-1.5 font-semibold">{s.label} <span className="font-normal text-muted-foreground">({s.total})</span></td>
                      {s.indices.map((indice, i) => (
                        <td key={resumo.topDores[i].id} className="rounded-md p-1.5 text-center font-mono tabular-nums" style={corCelula(indice)}>{fmt(indice)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionPanel>

          <div className="grid gap-4 xl:grid-cols-2">
            <SectionPanel title="Respostas por campus">
              <Barras maximo={Math.max(1, ...resumo.porCampus.map((c) => c.total))} linhas={resumo.porCampus.map((c) => ({ id: c.codigo, nome: c.nome, valor: c.total, texto: String(c.total) }))} />
            </SectionPanel>
            <SectionPanel title="Familiaridade com sistemas" description="1 = muita dificuldade, 5 = muito à vontade.">
              <Barras maximo={Math.max(1, ...resumo.familiaridade.map((f) => f.total))} linhas={resumo.familiaridade.map((f) => ({ id: f.id, nome: `Nível ${f.label}`, valor: f.total, texto: String(f.total) }))} />
            </SectionPanel>
            <SectionPanel title="Tempo de serviço">
              <Barras maximo={Math.max(1, ...resumo.tempoServico.map((f) => f.total))} linhas={resumo.tempoServico.map((f) => ({ id: f.id, nome: f.label, valor: f.total, texto: String(f.total) }))} />
            </SectionPanel>
          </div>

          <SectionPanel title="Tarefas repetitivas citadas" description="Resposta aberta: as 3 tarefas repetitivas que mais consomem o tempo de cada pessoa.">
            <div className="grid max-h-[420px] gap-2 overflow-y-auto">
              {filtradas.filter((r) => r.tarefas_repetitivas?.some(Boolean)).slice(0, 60).map((r, i) => (
                <div key={i} className="rounded-lg bg-muted px-3 py-2.5 text-sm">
                  <ol className="list-decimal space-y-0.5 pl-5">
                    {r.tarefas_repetitivas.filter(Boolean).map((t, j) => <li key={j}>{t}</li>)}
                  </ol>
                  <p className="mt-1 text-xs text-muted-foreground">{rotulo(SETORES, r.setor)} · {campusNome(r.campus_uasg)}</p>
                </div>
              ))}
              {!filtradas.some((r) => r.tarefas_repetitivas?.some(Boolean)) ? <p className="text-sm text-muted-foreground">Nenhuma resposta ainda.</p> : null}
            </div>
          </SectionPanel>

          <SectionPanel title="O que querem parar de fazer à mão">
            <div className="grid max-h-[420px] gap-2 overflow-y-auto">
              {filtradas.filter((r) => r.tarefa_manual).slice(0, 60).map((r, i) => (
                <div key={i} className="rounded-lg bg-muted px-3 py-2.5 text-sm">
                  <p>{r.tarefa_manual}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{rotulo(SETORES, r.setor)} · {campusNome(r.campus_uasg)}</p>
                </div>
              ))}
              {!filtradas.some((r) => r.tarefa_manual) ? <p className="text-sm text-muted-foreground">Nenhum relato ainda.</p> : null}
            </div>
          </SectionPanel>
        </>
      )}
    </div>
  );
}
