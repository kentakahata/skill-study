<!-- skill-study:gerenciado — Este arquivo é mantido pelo app Skill Study e atualizado quando o app muda. Para personalizá-lo, apague esta linha: o app deixará de atualizá-lo. -->

# Base de conhecimento do Skill Study

Esta pasta é a base de estudos de uma pessoa. O app **Skill Study** mostra cada
espaço como um mapa visual e lê/grava exatamente os arquivos descritos aqui.
Ferramentas de IA (Claude Code, ChatGPT, Gemini…) podem ler e alterar esses
arquivos diretamente; o app percebe a mudança e atualiza a tela sozinho.

Leia este arquivo inteiro antes de alterar qualquer coisa.

## Estrutura

```text
knowledge/
├── AGENTS.md                ← este guia
├── config.json
├── assets/                  ← imagens compartilhadas (opcional)
├── workspaces/
│   └── <espaco>/            ← um espaço de conhecimento (ex.: inteligencia-artificial)
│       ├── map.json         ← tópicos, hierarquia e conexões
│       ├── layout.json      ← posições na tela (só o app mexe)
│       └── topics/
│           └── <topico>/
│               ├── content.md      ← conteúdo de estudo
│               ├── notes.md        ← ANOTAÇÕES PESSOAIS (não mexer)
│               ├── references.md   ← fontes e links
│               └── images/         ← imagens do tópico (opcional)
├── .history/                ← versões anteriores dos arquivos (não mexer)
└── .trash/                  ← tópicos excluídos (não mexer)
```

## Regras invioláveis

1. **Nunca altere `notes.md`.** São as anotações pessoais da pessoa. Pode lê-las
   para entender o que ela já sabe, dúvidas e interesses, mas não escreva,
   reformate, mova nem apague. Isso vale mesmo se o pedido parecer exigir.
2. **Nunca apague nem renomeie pastas de tópicos**, e nunca mexa em `.trash/`
   nem em `.history/` (o app guarda ali as versões anteriores sozinho).
   Para remover um tópico, peça à pessoa que o exclua pelo app.
3. **Não mude o `id` de um tópico existente.** Para renomear, mude só `title`.
4. **Não edite `layout.json`.** É o estado visual do app.
5. **Preserve o que já existe.** Ao melhorar `content.md` ou `references.md`,
   mantenha o que estiver correto e acrescente ou reorganize; não descarte o
   trabalho anterior sem motivo. Preserve campos desconhecidos do `map.json`.
6. **Mudanças estruturais propostas pela IA são sugestões:** todo tópico ou
   conexão novos que você criar no `map.json` levam `"suggested": true`. A
   pessoa aceita ou descarta no app. Nunca remova o `suggested` você mesmo.

## `map.json`

```json
{
  "version": 1,
  "name": "Inteligência Artificial",
  "topics": [
    { "id": "conhecimento", "title": "Conhecimento" },
    { "id": "rag", "title": "RAG", "parent": "conhecimento" },
    { "id": "reranking", "title": "Reranking", "parent": "rag", "suggested": true }
  ],
  "links": [
    { "from": "embeddings", "to": "rag", "label": "usado em" },
    { "from": "reranking", "to": "bancos-vetoriais", "label": "reordena resultados de", "suggested": true }
  ]
}
```

- `version`: sempre `1`.
- `name`: nome do espaço, mostrado no centro do mapa.
- `topics`: lista plana. A hierarquia vem de `parent`.
  - `id`: minúsculas sem acento, números e hífens (`^[a-z0-9]+(-[a-z0-9]+)*$`,
    até 80 caracteres), único no espaço. Gere a partir do título:
    "Bancos vetoriais" → `bancos-vetoriais`. É também o nome da pasta.
  - `title`: nome exibido (pode ter acentos e espaços).
  - `parent` (opcional): `id` do tópico pai. Sem `parent`, o tópico é uma
    categoria ligada ao centro do mapa. Não pode haver ciclo.
  - `suggested` (opcional): `true` quando criado por uma IA e ainda não aceito.
- `links`: relações livres entre tópicos (linhas tracejadas), além da hierarquia.
  - `from`, `to`: `id`s existentes, diferentes entre si. Para apontar para outro
    espaço use `"<espaco>:<topico>"` (ainda não desenhado no mapa).
  - `label` (opcional): verbo curto que descreve a relação, lido de `from` para
    `to` ("usa", "depende de", "é um tipo de", "melhora").
  - `suggested` (opcional): igual aos tópicos.
- Não duplique conexões (nem a inversa de uma existente).

Ao adicionar um tópico ao `map.json`, o app cria a pasta dele com
`content.md`, `notes.md` e `references.md`. Você pode criar a pasta e o
`content.md`/`references.md` diretamente; **não crie `notes.md` com conteúdo**.

Escreva JSON válido, com indentação de 2 espaços e UTF-8. Se o arquivo ficar
inválido, o app avisa e continua mostrando a última versão válida.

## `content.md` — conteúdo de estudo

Markdown com GitHub Flavored Markdown (tabelas, listas de tarefas, código).
Estrutura recomendada, adaptando ao assunto:

```markdown
# <Título do tópico>

Resumo de 2–3 frases: o que é e por que importa.

## Pré-requisitos
- **Outro tópico** ou conceitos que convém saber antes.

## Conceito
Explicação progressiva: do intuitivo ao preciso.

## Como funciona
Passos, componentes, diagramas em texto ou tabelas.

## Exemplos práticos
Exemplos concretos e, quando fizer sentido, código comentado.

## Erros comuns e limitações

## Relação com outros tópicos
- **Embeddings** — como se conectam.

## Para aprofundar
Lacunas e próximos assuntos sugeridos.
```

- A primeira linha é `# ` + o título do tópico.
- Imagens: guarde em `topics/<topico>/images/` e use caminho relativo
  (`![Arquitetura](images/arquitetura.png)`), ou em `knowledge/assets/` com
  caminho a partir da raiz (`/assets/diagrama.png`). Formatos: png, jpg, gif,
  webp, svg.
- Escreva no idioma do conteúdo existente (normalmente português do Brasil).

## `references.md` — fontes

Agrupe por tipo; cada item com link e uma linha dizendo por que vale a pena:

```markdown
## Documentação
- [Nome da documentação](https://…) — o que cobre.

## Artigos
- [Título do artigo](https://…) — Autor, ano. Ponto principal.

## Livros
- *Título*, Autor (ano) — capítulos relevantes.

## Vídeos
- [Título](https://…) — canal, duração aproximada.
```

Prefira fontes primárias e confiáveis (documentação oficial, artigos
originais, livros reconhecidos). Não invente links: se não tiver certeza de
que uma URL existe, cite a obra sem link.

## `notes.md` — anotações pessoais

Somente leitura para IAs. Veja a regra 1.

## Validação

Depois de editar `map.json`, confira: JSON válido; `id`s únicos e no formato;
todo `parent`, `from` e `to` existe; nenhum ciclo; nenhum tópico ligado a si
mesmo. Se o app estiver aberto, ele mostra um aviso quando algo está errado.
