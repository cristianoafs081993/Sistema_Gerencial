import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, ExternalLink, FileText, Loader2, Send, Undo2, Upload, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { BolsaDespachosDialog } from '@/components/bolsas/BolsaDespachosDialog';
import { PageBreadcrumb } from '@/components/design-system/PageBreadcrumb';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { gerarDespachoOrientadorCoordenacao, type DespachoGerado } from '@/lib/bolsaDespachos';
import {
  BOLSA_COMPETENCIA_SITUACAO_LABEL,
  BOLSA_DOCUMENTO_AVALIACAO_LABEL,
  BOLSA_PARCELA_SITUACAO_LABEL,
  parcelaLabel,
  formatarMoeda,
  type BolsaBolsistaResumo,
  type BolsaCompetencia,
  type BolsaCompetenciaDocumento,
  type BolsaParcela,
  type BolsaProjeto,
} from '@/lib/bolsas';
import { bolsasService } from '@/services/bolsasService';

type Props = { modo: 'coordenacao' | 'orientador' };

const dataCurta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');

export default function BolsaCompetenciaPage({ modo }: Props) {
  const { competenciaId = '' } = useParams();
  const { userCampus } = useAuth();
  const [competencia, setCompetencia] = useState<BolsaCompetencia | null>(null);
  const [projeto, setProjeto] = useState<BolsaProjeto | null>(null);
  const [documentos, setDocumentos] = useState<BolsaCompetenciaDocumento[]>([]);
  const [bolsistas, setBolsistas] = useState<BolsaBolsistaResumo[]>([]);
  const [parcelasDaVez, setParcelasDaVez] = useState<BolsaParcela[]>([]);
  const [podeGerir, setPodeGerir] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [observacao, setObservacao] = useState('');
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [despachos, setDespachos] = useState<DespachoGerado[]>([]);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [documentoEmEnvio, setDocumentoEmEnvio] = useState<BolsaCompetenciaDocumento | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const comp = await bolsasService.obterCompetencia(competenciaId);
      setCompetencia(comp);
      if (!comp) return;
      const [proj, docs, resumo, parcelas, gerir] = await Promise.all([
        bolsasService.obterProjeto(comp.projeto_id),
        bolsasService.listarDocumentos(comp.id),
        bolsasService.listarBolsistasResumo(comp.projeto_id),
        bolsasService.listarParcelas(comp.projeto_id),
        bolsasService.podeGerirProjeto(comp.projeto_id),
      ]);
      const daVez = parcelas.filter((parcela) => parcela.numero === comp.numero && parcela.situacao !== 'cancelada');
      setProjeto(proj);
      setDocumentos(docs);
      setBolsistas(resumo);
      setParcelasDaVez(daVez);
      setPodeGerir(gerir);
      setSelecionados(new Set(daVez.filter((parcela) => parcela.situacao === 'prevista').map((parcela) => parcela.bolsista_id)));
      setObservacao(comp.observacao || '');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar a parcela.');
    } finally {
      setCarregando(false);
    }
  }, [competenciaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const nomes = useMemo(() => new Map(bolsistas.map((bolsista) => [bolsista.id, bolsista])), [bolsistas]);
  const aceitaEnvio = competencia ? ['aberta', 'com_pendencia'].includes(competencia.situacao) : false;
  const podeEnviarArquivo = aceitaEnvio && (modo === 'orientador' || podeGerir);
  const faltando = documentos.filter((doc) => doc.obrigatorio && (!doc.storage_path || ['pendente_envio', 'rejeitado'].includes(doc.avaliacao))).length;

  const executar = async (chave: string, fn: () => Promise<unknown>, sucesso: string) => {
    setOcupado(chave);
    try {
      await fn();
      toast.success(sucesso);
      await carregar();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível concluir.');
    } finally {
      setOcupado(null);
    }
  };

  const escolherArquivo = (doc: BolsaCompetenciaDocumento) => {
    setDocumentoEmEnvio(doc);
    arquivoRef.current?.click();
  };

  const aoEscolherArquivo = async (arquivo: File | undefined) => {
    const doc = documentoEmEnvio;
    if (arquivoRef.current) arquivoRef.current.value = '';
    if (!arquivo || !doc || !projeto) return;
    await executar(doc.id, () => bolsasService.enviarDocumento(doc, projeto, arquivo), `${doc.titulo} enviado.`);
  };

  const abrirPdf = async (doc: BolsaCompetenciaDocumento) => {
    if (!doc.storage_path) return;
    try {
      window.open(await bolsasService.linkDocumento(doc.storage_path), '_blank', 'noopener');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível abrir o PDF.');
    }
  };

  const gerarDespacho = () => {
    if (!projeto || !competencia) return;
    const itens = parcelasDaVez.map((parcela) => ({
      nome: nomes.get(parcela.bolsista_id)?.nome ?? '',
      matricula: nomes.get(parcela.bolsista_id)?.matricula ?? '',
      valor: parcela.valor,
    }));
    if (!itens.length) {
      toast.error('Nenhum bolsista tem bolsa prevista nesta parcela.');
      return;
    }
    setDespachos([gerarDespachoOrientadorCoordenacao({ projeto, parcelas: [competencia.numero], bolsistas: itens, campus: userCampus.nome })]);
  };

  if (carregando && !competencia) return <PageLoadingSkeleton label="Carregando parcela..." />;
  if (!competencia || !projeto) {
    return <p className="text-muted-foreground">Parcela não encontrada ou sem acesso.</p>;
  }

  const raiz = modo === 'orientador' ? { label: 'Meus projetos de bolsa', to: '/bolsas/orientador' } : { label: 'Bolsas', to: '/bolsas' };
  const parcelaTitulo = parcelaLabel(competencia.numero);

  return (
    <div className="space-y-6">
      <PageBreadcrumb
        items={[
          raiz,
          ...(modo === 'coordenacao' ? [{ label: projeto.titulo, to: `/bolsas/projeto/${projeto.id}` }] : [{ label: projeto.titulo }]),
          { label: parcelaTitulo },
        ]}
      />
      <PageHeader
        title={`${projeto.titulo}: ${parcelaTitulo}`}
        description={
          competencia.prazo && aceitaEnvio
            ? `Documentos até ${new Date(`${competencia.prazo}T12:00:00`).toLocaleDateString('pt-BR')}.`
            : BOLSA_COMPETENCIA_SITUACAO_LABEL[competencia.situacao]
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary" className="self-center">{BOLSA_COMPETENCIA_SITUACAO_LABEL[competencia.situacao]}</Badge>
            <Button variant="outline" onClick={gerarDespacho}><FileText className="mr-2 h-4 w-4" /> Despacho à coordenação</Button>
            {aceitaEnvio && (modo === 'orientador' || podeGerir) ? (
              <Button
                disabled={faltando > 0 || ocupado === 'enviar'}
                title={faltando ? `Faltam ${faltando} documento(s) obrigatório(s).` : undefined}
                onClick={() => void executar('enviar', () => bolsasService.enviarCompetencia(competencia.id), 'Documentos enviados para avaliação.')}
              >
                {ocupado === 'enviar' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Enviar para avaliação
              </Button>
            ) : null}
          </div>
        }
      />

      {competencia.situacao === 'com_pendencia' && competencia.observacao ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
          <b>Pendência apontada pela coordenação:</b> {competencia.observacao}
        </div>
      ) : null}

      <input ref={arquivoRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void aoEscolherArquivo(e.target.files?.[0])} />

      <SectionPanel title="Documentos da parcela" description="Envie cada documento em PDF, até 10 MB. Os PDFs são apagados depois de anexados ao SUAP.">
        <div className="space-y-3">
          {documentos.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum documento pedido.</p> : null}
          {documentos.map((doc) => (
            <div key={doc.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-medium">
                    {doc.titulo}
                    {doc.obrigatorio ? null : <span className="ml-1 text-xs text-muted-foreground">(opcional)</span>}
                  </div>
                  {doc.instrucoes ? <div className="text-xs text-muted-foreground">{doc.instrucoes}</div> : null}
                  <div className="mt-1 text-xs text-muted-foreground">
                    {doc.nome_arquivo ? `${doc.nome_arquivo} · enviado em ${dataCurta(doc.enviado_em)}` : 'Nenhum arquivo enviado.'}
                    {doc.anexado_suap_em ? ` · anexado no SUAP em ${dataCurta(doc.anexado_suap_em)}` : ''}
                    {doc.apagado_em ? ' · PDF já apagado do SIAGES' : doc.apagar_em ? ` · PDF guardado até ${dataCurta(doc.apagar_em)}` : ''}
                  </div>
                  {doc.nota ? <div className="mt-1 text-xs text-destructive">Coordenação: {doc.nota}</div> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={doc.avaliacao === 'aprovado' ? 'default' : doc.avaliacao === 'rejeitado' ? 'destructive' : 'secondary'}>
                    {BOLSA_DOCUMENTO_AVALIACAO_LABEL[doc.avaliacao]}
                  </Badge>
                  {doc.storage_path && !doc.apagado_em ? (
                    <Button size="sm" variant="ghost" onClick={() => void abrirPdf(doc)}><ExternalLink className="mr-1 h-4 w-4" /> Abrir</Button>
                  ) : null}
                  {podeEnviarArquivo && doc.avaliacao !== 'aprovado' ? (
                    <Button size="sm" variant="outline" disabled={ocupado === doc.id} onClick={() => escolherArquivo(doc)}>
                      {ocupado === doc.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
                      {doc.storage_path ? 'Trocar PDF' : 'Enviar PDF'}
                    </Button>
                  ) : null}
                </div>
              </div>
              {modo === 'coordenacao' && podeGerir && doc.storage_path ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Textarea
                    rows={1}
                    className="min-h-9 flex-1"
                    placeholder="Motivo da devolução (o orientador vê)"
                    value={notas[doc.id] ?? doc.nota}
                    onChange={(e) => setNotas((atual) => ({ ...atual, [doc.id]: e.target.value }))}
                  />
                  <Button size="sm" variant="outline" onClick={() => void executar(doc.id, () => bolsasService.avaliarDocumento(doc.id, 'aprovado', ''), 'Documento aprovado.')}>
                    <CheckCircle2 className="mr-1 h-4 w-4" /> Aprovar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const nota = (notas[doc.id] ?? '').trim();
                      if (!nota) {
                        toast.error('Escreva o motivo da devolução.');
                        return;
                      }
                      void executar(doc.id, () => bolsasService.avaliarDocumento(doc.id, 'rejeitado', nota), 'Documento devolvido.');
                    }}
                  >
                    <XCircle className="mr-1 h-4 w-4" /> Devolver
                  </Button>
                  {doc.anexar_no_suap ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void executar(doc.id, () => bolsasService.marcarAnexadoNoSuap(doc.id, !doc.anexado_suap_em), doc.anexado_suap_em ? 'Marca de anexado retirada.' : 'Marcado como anexado no SUAP.')
                      }
                    >
                      {doc.anexado_suap_em ? 'Desmarcar anexado no SUAP' : 'Marcar anexado no SUAP'}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </SectionPanel>

      <SectionPanel title="Bolsistas desta parcela" description={modo === 'coordenacao' && podeGerir ? 'Marque quem recebe nesta parcela e aprove para liberar o pagamento.' : undefined}>
        <div className="space-y-2">
          {parcelasDaVez.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma bolsa prevista nesta parcela.</p> : null}
          {parcelasDaVez.map((parcela) => {
            const bolsista = nomes.get(parcela.bolsista_id);
            const marcavel = modo === 'coordenacao' && podeGerir && parcela.situacao === 'prevista';
            return (
              <label key={parcela.id} className="flex items-center gap-3 rounded-md border p-2 text-sm">
                {marcavel ? (
                  <Checkbox
                    checked={selecionados.has(parcela.bolsista_id)}
                    onCheckedChange={(marcado) =>
                      setSelecionados((atual) => {
                        const proximo = new Set(atual);
                        if (marcado) proximo.add(parcela.bolsista_id);
                        else proximo.delete(parcela.bolsista_id);
                        return proximo;
                      })
                    }
                  />
                ) : null}
                <span className="flex-1">{bolsista?.nome ?? 'Bolsista'} <span className="text-xs text-muted-foreground">{bolsista?.matricula}</span></span>
                <span>{formatarMoeda(parcela.valor)}</span>
                <Badge variant="outline">{BOLSA_PARCELA_SITUACAO_LABEL[parcela.situacao]}</Badge>
              </label>
            );
          })}
        </div>
        {modo === 'coordenacao' && podeGerir && competencia.situacao !== 'cancelada' ? (
          <div className="mt-4 space-y-3">
            <Textarea rows={2} placeholder="Pendência para o orientador (ao devolver a parcela)" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={!observacao.trim() || ocupado === 'devolver'}
                onClick={() => void executar('devolver', () => bolsasService.devolverCompetencia(competencia.id, observacao.trim()), 'Parcela devolvida ao orientador.')}
              >
                <Undo2 className="mr-2 h-4 w-4" /> Devolver com pendência
              </Button>
              <Button
                disabled={ocupado === 'aprovar'}
                onClick={() =>
                  void executar(
                    'aprovar',
                    async () => {
                      const liberadas = await bolsasService.aprovarCompetencia(competencia.id, Array.from(selecionados));
                      toast.info(`${liberadas} bolsa(s) liberada(s) para pagamento.`);
                    },
                    'Parcela aprovada.',
                  )
                }
              >
                {ocupado === 'aprovar' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                Aprovar parcela e liberar {selecionados.size} bolsa(s)
              </Button>
            </div>
          </div>
        ) : null}
      </SectionPanel>

      <BolsaDespachosDialog open={despachos.length > 0} onOpenChange={(aberto) => !aberto && setDespachos([])} titulo="Despacho à coordenação" despachos={despachos} />
    </div>
  );
}
