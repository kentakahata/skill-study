# Skill Study

A visual knowledge management tool for organizing, connecting, and exploring ideas with AI assistance.

Ambiente visual para organizar e estudar conhecimento. Especificação em [PROJECT.md](PROJECT.md).

## Rodar

Requisitos: Go 1.22+ e Node 20+.

**Com dois cliques (Windows):** crie o atalho "Skill Study" na Área de Trabalho rodando uma vez,
na pasta do projeto:

```powershell
powershell -ExecutionPolicy Bypass -File windows\criar-atalho.ps1
```

O atalho abre o app no navegador, sem janela de terminal; se ele já estiver aberto, só mostra a
página. Para fechar o servidor, use Configurações → Encerrar o app. Depois de atualizar o código,
rode o script de novo. As mensagens do servidor ficam em `bin/skillstudy.log`.

**Pelo terminal** (um único servidor):

```powershell
cd frontend; npm install; npm run build; cd ..
cd backend; go run ./cmd/skillstudy
```

Abra http://localhost:5174.

Desenvolvimento (recarrega o frontend ao salvar), em dois terminais:

```powershell
cd backend; go run ./cmd/skillstudy
```

```powershell
cd frontend; npm run dev
```

Abra http://localhost:5173.

Testes do backend: `cd backend; go test ./...`

## Dados

Tudo fica em `knowledge/` (outra pasta: `go run ./cmd/skillstudy -data <pasta>`).
Essa pasta não vai para o repositório (`.gitignore`): os estudos ficam só no seu PC.
Num clone novo ela é criada vazia na primeira execução.

```text
knowledge/
├── config.json
├── workspaces/<espaço>/
│   ├── map.json        tópicos, hierarquia (parent) e conexões (links)
│   ├── layout.json     modo, posições manuais e tópicos recolhidos (gerado pela interface)
│   └── topics/<tópico>/content.md, notes.md, references.md
├── .history/           versões anteriores dos textos
└── .trash/             tópicos excluídos (nunca apagados)
```

- O `id` de um tópico é gerado do título na criação e **não muda** ao renomear.
- Campos extras adicionados ao `map.json` são preservados pela interface.
- Uma conexão pode apontar para outro espaço com `"to": "<espaço>:<tópico>"` (ainda não desenhada no mapa).

## Buscar, filtrar e navegar

- **Ctrl+K** busca em todos os espaços: títulos, conteúdos, anotações e referências.
- **Alt+←** e **Alt+→** voltam e avançam entre os tópicos visitados.
- No modo Livre, arraste um tópico para qualquer lado: os subtópicos vão junto e, ao passar para o
  outro lado, o ramo se vira. Com **Alt**, só o tópico arrastado se move.
- No topo do mapa, escolha a **mão** (H), que move o mapa, ou a **seta** (V), que seleciona vários
  tópicos ao arrastar uma área. Arraste um deles para mover todos; **Ctrl+clique** inclui ou tira um.
- O botão de filtro do mapa destaca, por exemplo, tópicos sem conteúdo ou com anotações suas.

## Histórico

O ícone de relógio no painel mostra as versões do texto aberto, o que mudou em cada uma e permite
restaurar. Entram no histórico as edições feitas no app (uma versão a cada 10 minutos de edição,
no máximo) e as feitas fora dele, por uma IA por exemplo. São guardadas as 50 versões mais
recentes de cada arquivo. A estrutura do mapa (tópicos e conexões) não tem histórico.

## Exportar e importar

Em Configurações dá para exportar um espaço ou fazer backup de tudo em um `.zip`, com a mesma
estrutura da pasta `knowledge/` (inclui as anotações pessoais; não inclui `.history` nem `.trash`).
Importar um `.zip` sempre cria espaços novos, sem alterar os existentes.

## Usar com IA (Claude Code, ChatGPT, Gemini)

Ao iniciar, o app coloca em `knowledge/` os guias para ferramentas de IA:

- `AGENTS.md` — formato dos arquivos e regras (por exemplo: nunca alterar `notes.md`).
  Para ChatGPT ou Gemini, envie esse arquivo junto com os que quer trabalhar.
- `CLAUDE.md` — lido automaticamente pelo Claude Code (inclui o `AGENTS.md`).
- `.claude/skills/estudar/` — skill de estudo do Claude Code.

Exemplo: abra o Claude Code na pasta `knowledge` e peça
"Desenvolva o tópico RAG do meu mapa de Inteligência Artificial".

Com o app aberto, as alterações feitas pela IA aparecem sozinhas no mapa e no painel.
Tópicos e conexões criados pela IA chegam como **sugestões** (`"suggested": true`,
tracejados no mapa) para você aceitar ou descartar. Se uma edição externa deixar o
`map.json` inválido, o app avisa e mantém a última versão válida.

Os guias são atualizados pelo app enquanto tiverem a linha `skill-study:gerenciado`;
apague essa linha de um guia para personalizá-lo sem que ele seja sobrescrito.
Os modelos ficam em `backend/internal/store/guide/`.
