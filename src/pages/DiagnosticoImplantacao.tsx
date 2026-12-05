import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, ClipboardList, Send } from 'lucide-react';
import { toast } from 'sonner';

import { LoadingState } from '@/components/design-system/LoadingState';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import {
  ESCALA_DOR,
  horasSemanaTarefa,
  MINUTOS_POR_VEZ,
  paletaRespondida,
  VEZES_POR_DIA,
  MAX_FORMATOS,
  MAX_PRIORIDADES,
  OPCOES,
  pendenciasResposta,
  QTD_TAREFAS_REPETITIVAS,
  TAREFA_REPETITIVA_MAX,
  respostaVazia,
  SETORES,
  TAREFAS_DOR,
  TAREFAS_PALETA,
  TEXTO_LIVRE_MAX,
  type Opcao,
  type RespostaDiagnostico,
  type RespostaPaleta,
} from '@/lib/diagnosticoImplantacao';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { cn } from '@/lib/utils';
import { obterMinhaResposta, salvarResposta } from '@/services/diagnosticoImplantacao';

function Chip({ selected, onClick, children, role = 'radio' }: { selected: boolean; onClick: () => void; children: ReactNode; role?: 'radio' | 'checkbox' }) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'min-h-[40px] rounded-full border px-3.5 py-1.5 text-left text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'border-primary bg-accent text-accent-foreground' : 'border-border bg-card text-foreground hover:bg-accent/60',
      )}
    >
      {children}
    </button>
  );
}

function Escolha({ opcoes, valor, onChange, label }: { opcoes: Opcao[]; valor: string | null; onChange: (id: string) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {opcoes.map((opcao) => (
        <Chip key={opcao.id} selected={valor === opcao.id} onClick={() => onChange(opcao.id)}>
          {opcao.label}
        </Chip>
      ))}
    </div>
  );
}

function Multipla({ opcoes, valores, onChange, max, label }: { opcoes: Opcao[]; valores: string[]; onChange: (ids: string[]) => void; max?: number; label: string }) {
  const alternar = (id: string) => {
    if (valores.includes(id)) onChange(valores.filter((v) => v !== id));
    else if (!max || valores.length < max) onChange([...valores, id]);
    else toast.info(`Escolha no máximo ${max}.`);
  };
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {opcoes.map((opcao) => (
        <Chip key={opcao.id} role="checkbox" selected={valores.includes(opcao.id)} onClick={() => alternar(opcao.id)}>
          {opcao.label}
        </Chip>
      ))}
    </div>
  );
}

function Pergunta({ titulo, dica, children }: { titulo: string; dica?: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <p className="text-sm font-bold text-foreground">
        {titulo} {dica ? <span className="font-medium text-muted-foreground">{dica}</span> : null}
      </p>
      {children}
    </div>
  );
}

function Matriz({ tarefas, escala, valores, onChange }: { tarefas: { id: string; label: string }[]; escala: readonly string[]; valores: Record<string, number>; onChange: (id: string, valor: number) => void }) {
  return (
    <div className="divide-y divide-border">
      {tarefas.map((tarefa) => (
        <div key={tarefa.id} className="space-y-2 py-3.5 first:pt-0">
          <p className="text-sm font-semibold text-foreground">{tarefa.label}</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tarefa.label}>
            {escala.map((rotulo, indice) => (
              <Chip key={rotulo} selected={valores[tarefa.id] === indice} onClick={() => onChange(tarefa.id, indice)}>
                {rotulo}
              </Chip>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function MatrizPaleta({ valores, onChange }: { valores: Record<string, RespostaPaleta>; onChange: (id: string, valor: RespostaPaleta) => void }) {
  return (
    <div className="divide-y divide-border">
      {TAREFAS_PALETA.map((tarefa) => {
        const item = valores[tarefa.id];
        const faz = (item?.vezes ?? 0) > 0;
        const horas = horasSemanaTarefa(item);
        return (
          <div key={tarefa.id} className="space-y-2.5 py-4 first:pt-0">
            <p className="text-sm font-semibold text-foreground">{tarefa.label}</p>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">Quantas vezes por dia, em média?</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`${tarefa.label}: vezes por dia`}>
                {VEZES_POR_DIA.map((opcao, indice) => (
                  <Chip key={opcao.label} selected={item?.vezes === indice} onClick={() => onChange(tarefa.id, { vezes: indice, minutos: indice === 0 ? null : item?.minutos ?? null })}>
                    {opcao.label}
                  </Chip>
                ))}
              </div>
            </div>
            {faz ? (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground">Quanto tempo leva cada vez?</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`${tarefa.label}: minutos por vez`}>
                  {MINUTOS_POR_VEZ.map((opcao, indice) => (
                    <Chip key={opcao.label} selected={item?.minutos === indice} onClick={() => onChange(tarefa.id, { vezes: item?.vezes ?? 1, minutos: indice })}>
                      {opcao.label}
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}
            {horas > 0 ? (
              <p className="text-xs text-muted-foreground">
                Cerca de <span className="font-mono font-semibold text-foreground">{horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h</span> por semana.
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

const etapa = (n: number) => `${n} de 5`;

export default function DiagnosticoImplantacao() {
  const { user, userCampus } = useAuth();
  const [resposta, setResposta] = useState<RespostaDiagnostico>(() => respostaVazia(userCampus?.codigo ?? ''));
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [enviadoEm, setEnviadoEm] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let ativo = true;
    obterMinhaResposta(user.id)
      .then((salva) => {
        if (!ativo || !salva) return;
        const { id: _id, user_id: _u, user_email: _e, created_at: _c, updated_at, ...campos } = salva;
        const repetitivas = [...(campos.tarefas_repetitivas ?? []), '', '', ''].slice(0, QTD_TAREFAS_REPETITIVAS);
        setResposta({ ...respostaVazia(), ...campos, dores: campos.dores ?? {}, paleta: campos.paleta ?? {}, tarefas_repetitivas: repetitivas });
        setEnviadoEm(updated_at);
      })
      .catch(() => undefined)
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, [user?.id]);

  const set = <K extends keyof RespostaDiagnostico>(campo: K, valor: RespostaDiagnostico[K]) => setResposta((atual) => ({ ...atual, [campo]: valor }));
  const faltas = useMemo(() => pendenciasResposta(resposta), [resposta]);
  const respondidas = TAREFAS_DOR.filter((t) => resposta.dores[t.id] != null).length + TAREFAS_PALETA.filter((t) => paletaRespondida(resposta.paleta[t.id])).length;

  const enviar = async () => {
    if (faltas.length) {
      toast.error(`Falta responder: ${faltas.join(', ')}.`);
      return;
    }
    setEnviando(true);
    try {
      const salva = await salvarResposta(resposta);
      setEnviadoEm(salva.updated_at);
      toast.success('Respostas enviadas. Obrigado!');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar suas respostas.');
    } finally {
      setEnviando(false);
    }
  };

  if (carregando) return <LoadingState label="Carregando o questionário" />;

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="Implantação do SIAGES"
        title="Diagnóstico: onde dói mais no seu trabalho?"
        description="Leva cerca de 6 minutos. Suas respostas definem por onde a capacitação vai começar no seu campus. Não existe resposta certa: marque como é hoje."
      />

      {enviadoEm ? (
        <SectionPanel className="border-success/30 bg-success/5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            <p className="text-sm font-semibold text-foreground">
              Você já respondeu em {new Date(enviadoEm).toLocaleString('pt-BR')}. Se quiser mudar algo, ajuste abaixo e envie de novo.
            </p>
          </div>
        </SectionPanel>
      ) : null}

      <SectionPanel title="Sobre você" description={etapa(1)}>
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="diag-campus">Campus</Label>
              <Select value={resposta.campus_uasg} onValueChange={(v) => set('campus_uasg', v)}>
                <SelectTrigger id="diag-campus"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {[...IFRN_CAMPUSES].sort((a, b) => a.nome.localeCompare(b.nome)).map((campus) => (
                    <SelectItem key={campus.codigo} value={campus.codigo}>
                      {campus.nome}{campus.aliases?.length ? ` (inclui ${campus.aliases.join(', ')})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="diag-setor">Setor ou função principal</Label>
              <Select value={resposta.setor} onValueChange={(v) => set('setor', v)}>
                <SelectTrigger id="diag-setor"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {SETORES.map((setor) => <SelectItem key={setor.id} value={setor.id}>{setor.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Pergunta titulo="Tempo de serviço público">
            <Escolha label="Tempo de serviço" opcoes={OPCOES.tempoServico} valor={resposta.tempo_servico} onChange={(v) => set('tempo_servico', v)} />
          </Pergunta>
          <Pergunta titulo="Como você se sente usando sistemas e ferramentas digitais?" dica="1 = tenho bastante dificuldade, 5 = muito à vontade">
            <Escolha label="Familiaridade" opcoes={OPCOES.familiaridade} valor={resposta.familiaridade == null ? null : String(resposta.familiaridade)} onChange={(v) => set('familiaridade', Number(v))} />
          </Pergunta>
          <Pergunta titulo="Você usa atalhos de teclado no dia a dia (Ctrl+C, Ctrl+F e similares)?">
            <Escolha label="Atalhos de teclado" opcoes={OPCOES.atalhos} valor={resposta.atalhos} onChange={(v) => set('atalhos', v)} />
          </Pergunta>
        </div>
      </SectionPanel>

      <SectionPanel title="Quanto cada tarefa pesa hoje" description={`${etapa(2)} · Pense em tempo gasto, retrabalho e dificuldade para achar a informação.`}>
        <Matriz tarefas={TAREFAS_DOR} escala={ESCALA_DOR} valores={resposta.dores} onChange={(id, v) => set('dores', { ...resposta.dores, [id]: v })} />
      </SectionPanel>

      <SectionPanel
        title="Tarefas repetitivas no SUAP e no SIAFI"
        description={`${etapa(3)} · Estime quantas vezes por dia você faz cada uma e quanto tempo leva. Muitas viram um comando de poucos toques na paleta da extensão do SIAGES (Ctrl+K).`}
      >
        <div className="mb-5 space-y-2.5 rounded-lg border border-border bg-muted/40 p-4">
          <p className="text-sm font-bold text-foreground">Quais são as 3 tarefas repetitivas que mais consomem seu tempo?</p>
          <p className="text-xs text-muted-foreground">Escreva com suas palavras, uma em cada campo. Podem ser do SUAP, do SIAFI ou de qualquer outro sistema.</p>
          {Array.from({ length: QTD_TAREFAS_REPETITIVAS }, (_, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-right font-mono text-sm font-semibold text-primary">{i + 1}.</span>
              <Input
                aria-label={`Tarefa repetitiva ${i + 1}`}
                maxLength={TAREFA_REPETITIVA_MAX}
                value={resposta.tarefas_repetitivas[i] ?? ''}
                onChange={(e) => {
                  const lista = [...resposta.tarefas_repetitivas];
                  lista[i] = e.target.value;
                  set('tarefas_repetitivas', lista);
                }}
                placeholder={['Ex.: anexar documentos nos processos do SUAP', 'Ex.: preencher deduções no SIAFI', 'Ex.: encaminhar processos com despacho'][i]}
              />
            </div>
          ))}
        </div>
        <MatrizPaleta valores={resposta.paleta} onChange={(id, v) => set('paleta', { ...resposta.paleta, [id]: v })} />
      </SectionPanel>

      <SectionPanel title="Como você trabalha hoje" description={etapa(4)}>
        <div className="space-y-5">
          <Pergunta titulo="Escolha as 3 tarefas que você mais gostaria de resolver primeiro" dica={`${resposta.prioridades.length} de ${MAX_PRIORIDADES}`}>
            <Multipla label="Prioridades" opcoes={TAREFAS_DOR} valores={resposta.prioridades} onChange={(v) => set('prioridades', v)} max={MAX_PRIORIDADES} />
          </Pergunta>
          <Pergunta titulo="Onde você busca as informações hoje?" dica="marque todas que usa">
            <Multipla label="Fontes" opcoes={OPCOES.fontes} valores={resposta.fontes} onChange={(v) => set('fontes', v)} />
          </Pergunta>
          <Pergunta titulo="Horas por semana mantendo planilhas ou controles paralelos">
            <Escolha label="Horas em planilhas" opcoes={OPCOES.horasPlanilhas} valor={resposta.horas_planilhas} onChange={(v) => set('horas_planilhas', v)} />
          </Pergunta>
          <Pergunta titulo="Qual sua relação atual com o SIAGES?">
            <Escolha label="Relação com o SIAGES" opcoes={OPCOES.relacaoSiages} valor={resposta.relacao_siages} onChange={(v) => set('relacao_siages', v)} />
          </Pergunta>
          <Pergunta titulo="E com a extensão do SIAGES no navegador?">
            <Escolha label="Relação com a extensão" opcoes={OPCOES.relacaoExtensao} valor={resposta.relacao_extensao} onChange={(v) => set('relacao_extensao', v)} />
          </Pergunta>
        </div>
      </SectionPanel>

      <SectionPanel title="Como prefere aprender" description={etapa(5)}>
        <div className="space-y-5">
          <Pergunta titulo="Formatos que funcionam para você" dica={`até ${MAX_FORMATOS}`}>
            <Multipla label="Formatos" opcoes={OPCOES.formatos} valores={resposta.formatos} onChange={(v) => set('formatos', v)} max={MAX_FORMATOS} />
          </Pergunta>
          <Pergunta titulo="Melhor turno para encontros ao vivo">
            <Escolha label="Turno" opcoes={OPCOES.turno} valor={resposta.turno} onChange={(v) => set('turno', v)} />
          </Pergunta>
          <Pergunta titulo="Tempo que consegue dedicar por semana nas primeiras semanas">
            <Escolha label="Dedicação" opcoes={OPCOES.dedicacao} valor={resposta.dedicacao} onChange={(v) => set('dedicacao', v)} />
          </Pergunta>
          <div className="space-y-2">
            <Label htmlFor="diag-manual">Que tarefa você mais gostaria de nunca mais fazer à mão?</Label>
            <Textarea id="diag-manual" maxLength={TEXTO_LIVRE_MAX} value={resposta.tarefa_manual ?? ''} onChange={(e) => set('tarefa_manual', e.target.value)} placeholder="Ex.: montar a planilha de saldo dos contratos toda semana" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="diag-obs">Algo mais que a equipe deveria saber? <span className="font-medium text-muted-foreground">(opcional)</span></Label>
            <Textarea id="diag-obs" maxLength={TEXTO_LIVRE_MAX} value={resposta.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} />
          </div>
        </div>
      </SectionPanel>

      <SectionPanel>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            <ClipboardList className="mr-1.5 inline h-4 w-4 text-primary" />
            {respondidas} de {TAREFAS_DOR.length + TAREFAS_PALETA.length} tarefas respondidas.
            {faltas.length ? ` Falta: ${faltas.join(', ')}.` : ' Tudo pronto para enviar.'}
          </p>
          <Button type="button" onClick={() => void enviar()} disabled={enviando}>
            <Send className="h-4 w-4" />
            {enviadoEm ? 'Atualizar respostas' : 'Enviar respostas'}
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          As respostas servem só para planejar a implantação do SIAGES. A equipe olha os resultados por campus e setor; ninguém é avaliado por elas.
        </p>
      </SectionPanel>
    </div>
  );
}
