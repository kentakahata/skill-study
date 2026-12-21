# Skill Study

A visual knowledge management tool for organizing, connecting, and exploring ideas with AI assistance.

Ambiente visual para organizar e estudar conhecimento. Especificação em [PROJECT.md](PROJECT.md).

## Rodar

Requisitos: Go 1.22+ e Node 20+.

Uso normal (um único servidor):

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
└── .trash/             tópicos excluídos (nunca apagados)
```

- O `id` de um tópico é gerado do título na criação e **não muda** ao renomear.
- Campos extras adicionados ao `map.json` são preservados pela interface.
- Uma conexão pode apontar para outro espaço com `"to": "<espaço>:<tópico>"` (ainda não desenhada no mapa).
