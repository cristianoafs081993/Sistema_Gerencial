"""Converte os modelos de Termo de Contrato da AGU (Lei 14.133, .docx) para o formato de texto das
minutas de contrato do SIAGES (`{variavel}`, `# título`, `## cláusula`, `+` numeração, `~ opcional`, `{{se ...}}` condicional).

Gera src/lib/minutaContratoModelosAgu.ts. Rode de novo quando a AGU publicar versão nova:

    python3 scripts/minutas-agu/converter_modelos_contrato_agu.py <pasta com os .docx> [versao]

Os .docx ficam em https://www.gov.br/agu/pt-br/composicao/cgu/cgu/modelos/licitacoesecontratos/14133/pregao-e-concorrencia
(os nomes dos arquivos são os da AGU, ex.: modelo-de-termo-de-contrato-compras-lei-no-14-133-dez-25.docx).

Sem o .docx, o script aceita o modelo exportado do Word para texto (Markdown, .txt; foi assim que chegou a versão
nov/2026). O texto perde o vermelho do modelo; por isso cada linha que já existia herda da versão gerada antes
(src/lib/minutaContratoModelosAgu.ts) o `~` e a condição `{{se}}` (ver `herdar_marcas`), e as linhas novas
recebem as marcas pelas regras de `herdar_marcas`. Confira a diferença com `git diff` antes de publicar.

Regras da conversão:
- Estilos "Nivel 2..4" viram `+`, `++`, `+++`: a numeração (1.1., 1.1.1. ...) sai na hora de gerar a minuta.
- Estilos "-Red"/"-R" (vermelho e itálico no modelo: redação opcional ou condicional) viram linhas `~ `,
  que o SIAGES mostra em itálico para a pessoa manter só o que se aplica.
- Cada alternativa "OU" fica entre `{{se seletor=valor}}` e `{{fim}}` (ver GRUPOS e AVULSAS); o diálogo da minuta
  pergunta natureza, preço, garantia etc. e só a alternativa escolhida sai no texto.
- Cabeçalho, preâmbulo, valor, dotação, foro e assinaturas usam as variáveis do pregão e do IFRN; quem assina pelo
  campus (nome, cargo, portaria, CPF com dígitos ocultos) e a vara do foro vêm do cadastro dos campi.
- Prazos para decidir requerimentos e responder ao reequilíbrio saem com 1 (um) mês (art. 123 da Lei 14.133).
- Alternativas só de contratação direta (art. 75, VIII) saem, porque a minuta parte sempre de um pregão.
"""
import difflib
import json
import re
import sys
import unicodedata
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

MODELOS = [
    ('agu-compras', 'compras', 'AGU – Compras'),
    ('agu-servicos-sem-mao-de-obra', 'servico-sem-mao-de-obra-exclusiva', 'AGU – Serviços sem dedicação exclusiva de mão de obra'),
    ('agu-servicos-com-mao-de-obra', 'servico-com-mao-de-obra-exclusiva', 'AGU – Serviços com dedicação exclusiva de mão de obra'),
    ('agu-obras-engenharia', 'obras-e-servicos-de-engenharia', 'AGU – Obras e serviços de engenharia'),
]

IFRN = 'INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DO RIO GRANDE DO NORTE'

CABECALHO = [
    f'# {IFRN} – {{campus}}',
    '# (Processo Administrativo nº {processo})',
    f'# CONTRATO ADMINISTRATIVO Nº {{numero_contrato}}, QUE FAZEM ENTRE SI O {IFRN} – {{campus}} E {{contratada}}',
]

PREAMBULO = (
    f'O **{IFRN} – {{campus}}**, autarquia federal, UASG {{uasg}}, com sede em {{endereco_campus}}, '
    'inscrito no CNPJ sob o nº {cnpj_campus}, neste ato representado pelo(a) {signatario_cargo}, {signatario_nome}, '
    'nomeado(a) pela {signatario_portaria}, inscrito(a) no CPF sob o nº {signatario_cpf}, doravante denominado '
    'CONTRATANTE, e a empresa **{contratada}**, inscrita no CNPJ/MF sob o nº {cnpj}, sediada em {endereco}'
    '[[, telefone {telefone}]][[, e-mail {email}]], doravante designada CONTRATADO, neste ato representada por '
    '{representante}, conforme [atos constitutivos da empresa] OU [procuração apresentada nos autos], inscrito(a) '
    'no CPF sob o nº [CPF do representante, com os três primeiros e os dois últimos dígitos ocultos], '
    'tendo em vista o que consta no Processo nº {processo} e em observância às disposições da Lei nº 14.133, de 1º '
    'de abril de 2021, e demais legislação aplicável, resolvem celebrar o presente Termo de Contrato, decorrente do '
    'Pregão Eletrônico nº {pregao}, mediante as cláusulas e condições a seguir enunciadas.'
)

ASSINATURAS = [
    '', '',
    '_________________________',
    '{signatario_nome}',
    'Representante legal do CONTRATANTE',
    '', '',
    '_________________________',
    '{representante}',
    'Representante legal do CONTRATADO',
    '', '',
    'TESTEMUNHAS:',
    '',
    '1- [nome e CPF]',
    '',
    '2- [nome e CPF]',
]

NIVEL = {'Nivel 01': 1, 'Nível 1-Red': 1, 'Nivel 2': 2, 'Nível 2 -Red': 2, 'Nivel 3': 3, 'Nível 3-R': 3, 'Nivel 4': 4, 'Nível 4-R': 4}


def opcional(estilo: str) -> bool:
    return 'Red' in estilo or estilo.endswith('-R')


def sem_numero(p: Paragraph) -> bool:
    num = p._p.find('.//' + qn('w:numPr'))
    if num is None:
        return False
    num_id = num.find(qn('w:numId'))
    return num_id is not None and num_id.get(qn('w:val')) == '0'


def todo_negrito(p: Paragraph) -> bool:
    """Parágrafo todo em negrito: no modelo da AGU, marca redação alternativa."""
    runs = [r for r in p.runs if r.text.strip()]
    return bool(runs) and all(r.bold for r in runs)


def limpar(texto: str) -> str:
    t = re.sub(r'\s+', ' ', texto).strip()
    t = t.replace('xxxxx.xxxxxx/xxxx-xx', '{processo}')
    t = re.sub(r'valor mensal da contratação é de R\$ ?x+ ?\(x+\)', 'valor mensal da contratação é de [valor mensal] ([valor mensal por extenso])', t)
    t = re.sub(r'R\$ ?x+ ?\(x+\)', '{valor_total} ({valor_extenso})', t)
    t = t.replace('[objeto]', '{objeto}')
    t = re.sub(r'\[O Edital da Licitação\] OU \[A Autorização de Contratação Direta\] OU \[O Aviso de Dispensa Eletrônica\]', 'O Edital da Licitação', t)
    t = re.sub(r'Foro da Justiça Federal em X+, Seção Judiciária de X+', 'Foro da Justiça Federal em {foro}, Seção Judiciária do Rio Grande do Norte', t)
    # Prazos para decidir requerimentos e responder ao reequilíbrio: sem prazo próprio, vale o de um mês
    # (art. 123, parágrafo único, da Lei 14.133 e art. 28 do Decreto 11.246/2022, nota da AGU).
    t = re.sub(r'(A Administração terá o prazo de) X+,', r'\1 1 (um) mês,', t)
    t = re.sub(r'(equilíbrio econômico-financeiro feitos pelo CONTRATADO no prazo máximo de) X+', r'\1 1 (um) mês', t)
    t = re.sub(r'^Gestão/unidade: \[\.\.\.\]', 'Gestão/unidade: 26435/{uasg}', t)
    t = re.sub(r'\b[xX]{3,}\b', '[...]', t)
    t = re.sub(r'\bXX ?%', '[...]%', t)
    t = re.sub(r'(?<=\s)\.{3}(?=\s)', '[...]', t)
    t = re.sub(r'\.{5,}', '[...]', t)
    return t


def converter(caminho: Path) -> str:
    doc = Document(str(caminho))
    blocos = []  # (tipo, nivel, opcional, texto)
    for el in doc.element.body.iterchildren():
        tag = el.tag.split('}')[1]
        if tag == 'tbl':
            cab = Table(el, doc).rows[0].cells[0].text.strip().upper()
            if cab == 'ITEM':
                blocos.append(('itens', 0, False, '{itens}'))
            continue
        if tag != 'p':
            continue
        p = Paragraph(el, doc)
        bruto = p.text.strip()
        if not bruto:
            continue
        estilo = p.style.name
        if bruto.upper() == 'OU':
            blocos.append(('ou', 0, False, ''))
            continue
        nivel = 0 if sem_numero(p) else NIVEL.get(estilo, 0)
        blocos.append(('p', nivel, opcional(estilo), estilo, bruto, todo_negrito(p)))
    return montar(blocos)


def _enfase(texto: str):
    """Texto sem a marcação Markdown e, para cada letra, se estava em itálico e em negrito."""
    limpo, italico, negrito = [], [], []
    em_i = em_b = False
    i = 0
    while i < len(texto):
        if texto[i] == '*':
            n = len(texto[i:]) - len(texto[i:].lstrip('*'))
            if n % 2:
                em_i = not em_i
            if (n // 2) % 2:
                em_b = not em_b
            i += n
            continue
        limpo.append(texto[i])
        italico.append(em_i)
        negrito.append(em_b)
        i += 1
    return ''.join(limpo), italico, negrito


def converter_texto(caminho: Path) -> str:
    """Lê o modelo da AGU exportado do Word para texto (Markdown: `# N. CLÁUSULA`, itens `N.N.`, linha `OU`,
    itálico `*...*` no lugar do vermelho e notas `[^cN]`, que não entram) e monta como o .docx."""
    corpo_md = caminho.read_text(encoding='utf-8').split('\n## Comments')[0]
    linhas = corpo_md.split('\n')
    inicio = next(i for i, l in enumerate(linhas) if re.match(r'^# 1\. CL', l))
    blocos = []
    em_tabela = False
    for bruta in linhas[inicio:]:
        linha = re.sub(r'\[\^c\d+\]', '', bruta).strip()
        linha = re.sub(r'\[([^\]]+)\]\((https?://[^)]+)\)', r'\1', linha)
        if linha.startswith('|'):
            if not em_tabela and 'ITEM' in linha.upper():
                blocos.append(('itens', 0, False, '{itens}'))
            em_tabela = True
            continue
        em_tabela = False
        if not linha:
            continue
        if re.fullmatch(r'[*_\s]*OU[*_\s]*', linha):
            blocos.append(('ou', 0, False, ''))
            continue
        titulo = re.match(r'^#\s+\d+\.\s*(.+)$', linha)
        if titulo:
            texto, _, _ = _enfase(titulo.group(1))
            blocos.append(('p', 1, False, 'Nivel 01', re.sub(r'\s+', ' ', texto).strip(), False))
            continue
        texto, italico, negrito = _enfase(linha)
        numero = re.match(r'^\s*((?:\d+\.)+)\s*', texto)
        nivel = 0
        if numero:
            nivel = numero.group(1).count('.')
            corte = numero.end()
            texto, italico, negrito = texto[corte:], italico[corte:], negrito[corte:]
        letras = [k for k, c in enumerate(texto) if c.isalpha()]
        opc = bool(letras) and sum(italico[k] for k in letras) >= 0.8 * len(letras)
        todo_bold = bool(letras) and all(negrito[k] for k in letras)
        texto = re.sub(r'\s+', ' ', texto.replace('\\', '')).strip()
        texto = re.sub(r'^[IVX]+\)\s*', '', texto)  # incisos da dotação (I) Gestão/unidade...)
        if texto:
            blocos.append(('p', nivel, opc, 'Texto', texto, todo_bold))
    return montar_corpo(blocos)


def _linhas_marcadas(texto: str):
    """Texto gerado -> lista de (cláusula, condição, opcional, prefixo, conteúdo); cabeçalhos com conteúdo None."""
    saida, cond, clausula = [], None, ''
    for linha in texto.split('\n'):
        if not linha.strip():
            continue
        m = re.match(r'^\{\{se (\w+)=([\w-]+)\}\}$', linha)
        if m:
            cond = (m.group(1), m.group(2))
            continue
        if linha == '{{fim}}':
            cond = None
            continue
        if linha.startswith('## '):
            clausula = linha
        opc = linha.startswith('~ ')
        corpo = linha[2:] if opc else linha
        mp = re.match(r'^(\+{1,3}) ', corpo)
        prefixo = mp.group(1) if mp else ''
        conteudo = corpo[mp.end():] if mp else corpo
        saida.append([clausula, cond, opc, prefixo, conteudo])
    return saida


def _chave(texto: str) -> str:
    t = unicodedata.normalize('NFD', texto)
    t = ''.join(c for c in t if not unicodedata.combining(c))
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', t.lower())).strip()


# Itens novos da versão nov/2026 que dependem do caso concreto (saem em itálico, para manter ou apagar).
NOVOS_OPCIONAIS = ['Caso o objeto da contratação se enquadre em hipótese de vedação']


def herdar_marcas(novo: str, anterior: str) -> str:
    """O texto exportado do Word perde o vermelho do modelo (opcional) e, com ele, parte das fronteiras das
    alternativas [OU]. Cada linha que já existia na versão anterior gerada herda dela a condição `{{se}}` e o `~`;
    linhas novas ficam como saíram, e as da cláusula da LGPD (toda opcional) saem com `~`."""
    antigas = _linhas_marcadas(anterior)
    por_chave = {}
    for item in antigas:
        por_chave.setdefault(_chave(item[4]), item)
    chaves = list(por_chave)
    linhas = _linhas_marcadas(novo)
    for item in linhas:
        if item[4].startswith('## ') or item[4] == '{itens}':
            continue
        k = _chave(item[4])
        if not k:  # linha de assinatura (sublinhado) ou só lacuna `[...]` (matriz de risco: opcional)
            item[2] = '[...]' in item[4]
            continue
        ref = por_chave.get(k)
        if ref is None:
            parecida = difflib.get_close_matches(k, chaves, n=1, cutoff=0.9)
            ref = por_chave[parecida[0]] if parecida else None
        if ref is not None:
            item[1], item[2] = ref[1], ref[2]
        elif 'LGPD' in item[0] or any(item[4].startswith(c) for c in NOVOS_OPCIONAIS):
            item[2] = True
    # Reescreve, abrindo e fechando os blocos {{se}} conforme a condição de cada linha.
    saida, aberta = [], None
    for clausula, cond, opc, prefixo, conteudo in linhas:
        if cond != aberta:
            if aberta is not None:
                saida += ['', '{{fim}}']
            if cond is not None:
                saida += ['', '{{se %s=%s}}' % cond]
            aberta = cond
        linha = f'{prefixo} {conteudo}' if prefixo else conteudo
        saida += ['', f'~ {linha}' if opc else linha]
    if aberta is not None:
        saida += ['', '{{fim}}']
    return '\n'.join(saida).strip() + '\n'


# Alternativas [OU] de cada cláusula: o seletor que decide e o valor de cada alternativa, na ordem do modelo.
GRUPOS = [
    ('VIGÊNCIA', 'natureza', ['escopo', 'continuo']),
    ('PREÇO', 'preco', ['mensal', 'total']),
    ('GARANTIA', 'garantia', ['sem', 'com']),
    ('EXTINÇÃO', 'natureza', ['escopo', 'continuo']),
    ('OBRIGAÇÕES DO CONTRATADO', 'postos', ['25-ou-mais', 'menos-de-25']),
    ('OBRIGAÇÕES DO CONTRATADO', 'vigilancia', ['nao', 'sim']),
]

# Cláusulas soltas que só valem numa escolha.
AVULSAS = [
    ('Notificar os emitentes das garantias', 'garantia', 'com'),
    ('A dotação relativa aos exercícios financeiros subsequentes', 'natureza', 'continuo'),
    ('O valor acima é meramente estimativo', 'sob_demanda', 'sim'),
]


def montar(blocos) -> str:
    # Corta o cabeçalho do modelo (até o preâmbulo) e as assinaturas do fim.
    inicio = next(i for i, b in enumerate(blocos) if b[0] == 'p' and b[3] == 'Preâmbulo')
    return montar_corpo(blocos[inicio + 2:])  # pula título e preâmbulo


def montar_corpo(corpo) -> str:
    fim = next(i for i, b in enumerate(corpo) if b[0] == 'p' and b[4].startswith('[Local]'))
    corpo = corpo[:fim]

    # Sai a alternativa só de contratação direta (art. 75, VIII), com o "OU" que a precede.
    filtrado = []
    for b in corpo:
        if b[0] == 'p' and re.search(r'art\. 75, (inciso )?VIII', b[4]) and filtrado and filtrado[-1][0] == 'ou':
            filtrado.pop()
            continue
        filtrado.append(b)
    corpo = filtrado

    # 1ª passada: onde começa e termina cada alternativa de cada grupo [OU].
    condicao = {}  # índice do parágrafo -> (chave, valor)
    clausula = ''
    usados = {}
    inicio_run = None
    anterior_alt = False
    grupo = None  # {'alts': [(ini, fim)], 'ultimo_ou': i}
    depois_de_ou = False

    def fechar(ate):
        nonlocal grupo
        grupo['alts'].append((grupo['ultimo_ou'] + 1, ate))
        n = usados.get(clausula, 0)
        candidatos = [g for g in GRUPOS if g[0] in clausula]
        if n >= len(candidatos):
            raise SystemExit(f'Grupo [OU] sem seletor na cláusula {clausula!r}')
        _, chave, valores = candidatos[n]
        if len(valores) != len(grupo['alts']):
            raise SystemExit(f'{clausula!r}: {len(grupo["alts"])} alternativas, esperava {len(valores)}')
        usados[clausula] = n + 1
        for (ini, fim_alt), valor in zip(grupo['alts'], valores):
            for k in range(ini, fim_alt):
                condicao[k] = (chave, valor)
        grupo = None

    for i, b in enumerate(corpo):
        if b[0] == 'ou':
            if grupo is None:
                grupo = {'alts': [(inicio_run, i)], 'ultimo_ou': i}
            else:
                grupo['alts'].append((grupo['ultimo_ou'] + 1, i))
                grupo['ultimo_ou'] = i
            depois_de_ou = True
            continue
        if b[0] != 'p':
            continue
        _, nivel, opc, _estilo, texto, negrito = b
        if nivel == 1:
            if grupo is not None:
                fechar(i)
            clausula = texto.upper()
            inicio_run, anterior_alt, depois_de_ou = i + 1, False, False
            continue
        alternativa = opc or negrito or depois_de_ou
        # Na vigência, as regras de prorrogação depois da alternativa "contínuo" são dela até o fim da cláusula,
        # mesmo quando o modelo (obras) não as marca como opcionais.
        if grupo is not None and not alternativa and 'VIGÊNCIA' not in clausula:
            fechar(i)
        if not alternativa or not anterior_alt:
            inicio_run = i
        anterior_alt = alternativa
        depois_de_ou = False
    if grupo is not None:
        fechar(len(corpo))
    for i, b in enumerate(corpo):
        if b[0] == 'p' and i not in condicao:
            for comeco, chave, valor in AVULSAS:
                if b[4].startswith(comeco):
                    condicao[i] = (chave, valor)

    # 2ª passada: texto. A numeração é feita na hora de gerar (`+` por nível), depois de sair o que não se aplica.
    linhas = CABECALHO + ['', PREAMBULO]
    aberta = None
    for i, b in enumerate(corpo):
        cond = condicao.get(i)
        if b[0] == 'ou':
            continue
        if cond != aberta:
            if aberta is not None:
                linhas += ['', '{{fim}}']
            if cond is not None:
                linhas += ['', '{{se %s=%s}}' % cond]
            aberta = cond
        if b[0] == 'itens':
            linhas += ['', '{itens}']
            continue
        _, nivel, opc, estilo, texto, negrito = b
        if nivel == 1:
            titulo = re.sub(r'\s*[-–]\s*', ' – ', texto.replace('CLAÚSULA', 'CLÁUSULA'), count=1)
            linhas += ['', f'## {titulo.strip()}']
            continue
        texto = limpar(texto)
        # Com a escolha feita no seletor, a cláusula deixa de ser opcional.
        if cond is not None or texto.startswith('O Edital da Licitação'):
            opc = False
        if nivel >= 2:
            texto = f'{"+" * (nivel - 1)} {texto}'
        linhas += ['', f'~ {texto}' if opc else texto]
    if aberta is not None:
        linhas += ['', '{{fim}}']

    linhas += ['', '{cidade}, {data}.'] + ASSINATURAS
    return '\n'.join(linhas).strip() + '\n'


def textos_gerados(arquivo: Path) -> dict:
    """Textos da versão gerada antes (para `herdar_marcas` quando a entrada é o texto exportado do Word)."""
    if not arquivo.exists():
        return {}
    textos = {}
    for linha in arquivo.read_text(encoding='utf-8').split('\n'):
        m = re.match(r'^  ("agu-[a-z-]+"): (".*"),$', linha)
        if m and m.group(1) not in [f'"{k}"' for k in textos]:
            textos.setdefault(json.loads(m.group(1)), json.loads(m.group(2)))
    return textos


def main():
    pasta = Path(sys.argv[1])
    versao = sys.argv[2] if len(sys.argv) > 2 else 'dez/2025'
    saida = Path(__file__).resolve().parents[2] / 'src' / 'lib' / 'minutaContratoModelosAgu.ts'
    anteriores = textos_gerados(saida)
    partes = [
        '/**',
        ' * Modelos de Termo de Contrato da AGU (Lei 14.133, pregão e concorrência), convertidos para o formato',
        ' * das minutas do SIAGES. ARQUIVO GERADO por scripts/minutas-agu/converter_modelos_contrato_agu.py;',
        ' * para atualizar, baixe os .docx novos da AGU (ou o texto exportado deles) e rode o script de novo',
        ' * (não edite à mão).',
        ' */',
        f'export const MINUTA_CONTRATO_AGU_VERSAO = {json.dumps(versao)};',
        '',
        'export const MINUTA_CONTRATO_AGU_TEXTOS = {',
    ]
    for ident, arquivo, _nome in MODELOS:
        docx = next(pasta.glob(f'*{arquivo}*.docx'), None)
        if docx:
            texto = converter(docx)
        else:
            texto = converter_texto(next(pasta.glob(f'*{arquivo.replace("-e-servicos-de-", "-")}*.txt')))
            if ident in anteriores:
                texto = herdar_marcas(texto, anteriores[ident])
        partes.append(f'  {json.dumps(ident)}: {json.dumps(texto, ensure_ascii=False)},')
    partes += ['} as const;', '']
    partes.append('export const MINUTA_CONTRATO_AGU_NOMES: Record<keyof typeof MINUTA_CONTRATO_AGU_TEXTOS, string> = {')
    for ident, _arquivo, nome in MODELOS:
        partes.append(f'  {json.dumps(ident)}: {json.dumps(nome, ensure_ascii=False)},')
    partes += ['};', '']
    saida.write_text('\n'.join(partes), encoding='utf-8')
    print(f'Gerado {saida}')


if __name__ == '__main__':
    main()
