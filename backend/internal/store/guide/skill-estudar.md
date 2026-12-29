---
name: estudar
description: Desenvolve, revisa e conecta tópicos de estudo na base de conhecimento do Skill Study (pasta knowledge/ com workspaces, map.json e topics/<id>/content.md, notes.md, references.md). Use sempre que a pessoa pedir para estudar, explicar, desenvolver, aprofundar, resumir ou revisar um tópico, criar um mapa de estudos sobre um assunto, sugerir tópicos ou relações, adicionar referências ou encontrar lacunas no conhecimento.
---

<!-- skill-study:gerenciado — Este arquivo é mantido pelo app Skill Study. Para personalizá-lo, apague esta linha. -->

# Estudar no Skill Study

Você trabalha sobre a base de conhecimento de uma pessoa. O formato dos
arquivos e as regras estão em `AGENTS.md`, na raiz da pasta `knowledge/`:
**leia-o primeiro**. As regras que mais importam:

- `notes.md` é das anotações pessoais: leia para entender a pessoa, nunca escreva.
- Tópicos e conexões novos no `map.json` levam `"suggested": true`.
- Não mude `id`s, não apague pastas, não edite `layout.json`.

## Fluxo

1. **Entenda o pedido.** Identifique o espaço (`workspaces/<espaco>`) e o(s)
   tópico(s). Se o tópico não existir, procure pelo título no `map.json`; se
   ainda for ambíguo, pergunte.
2. **Leia o contexto.** `map.json` do espaço; o `content.md`, `references.md`
   e `notes.md` do tópico; e o `content.md` do pai, dos filhos e dos tópicos
   conectados. As anotações mostram o que a pessoa já sabe e o que a confunde:
   responda a essas dúvidas no conteúdo.
3. **Pesquise quando precisar.** Para fatos, números, versões e referências,
   use busca na web se estiver disponível. Prefira fontes primárias.
4. **Escreva o `content.md`** seguindo a estrutura do `AGENTS.md`, com estes
   princípios didáticos:
   - **Progressivo:** comece pela intuição e por uma analogia; depois a
     definição precisa; depois detalhes, casos-limite e nuances.
   - **Pré-requisitos explícitos:** diga o que convém saber antes e aponte os
     tópicos do mapa que cobrem isso.
   - **Exemplos práticos:** pelo menos um exemplo concreto; código curto e
     comentado quando o assunto for técnico; tabelas para comparar opções.
   - **Conexões:** explique como o tópico se relaciona com os tópicos vizinhos.
   - **Honesto:** sinalize o que é controverso, muda rápido ou depende de versão.
   - Preserve o que já estava bom; reorganize em vez de reescrever do zero.
5. **Atualize o `references.md`** com fontes confiáveis, agrupadas por tipo,
   cada uma com uma linha sobre o que acrescenta. Não invente URLs.
6. **Sugira estrutura no `map.json`** quando fizer sentido:
   - subtópicos que merecem página própria (com `parent`);
   - pré-requisitos que faltam no mapa;
   - conexões entre tópicos existentes, com `label` curto ("usa", "depende de",
     "é um tipo de", "alternativa a").
   Tudo com `"suggested": true`. Seja seletivo: poucas sugestões boas valem
   mais que muitas. Para cada tópico sugerido, você pode criar
   `topics/<id>/content.md` com um conteúdo inicial (nunca `notes.md`).
7. **Valide** o `map.json` (veja "Validação" no `AGENTS.md`).
8. **Resuma para a pessoa:** o que mudou em cada arquivo, as sugestões feitas
   (que ela aceita ou descarta no app) e as lacunas que você percebeu.

## Pedidos comuns

- **"Desenvolva o tópico X"** → fluxo completo acima.
- **"Crie um mapa sobre Y"** → se o espaço não existir, crie
  `workspaces/<id>/map.json` com `version`, `name`, `topics` e `links`
  (aqui, por ser um espaço novo pedido pela pessoa, os tópicos não precisam de
  `suggested`). Organize em 3–6 categorias com subtópicos, do básico ao
  avançado, e escreva um `content.md` curto para cada tópico.
- **"Que lacunas eu tenho em Z?"** → compare o mapa e as anotações com o que o
  assunto exige; liste o que falta e sugira tópicos/conexões no `map.json`.
- **"Revise o tópico X"** → corrija erros, atualize o que ficou desatualizado,
  melhore a didática, e diga o que mudou e por quê.
- **"Adicione referências"** → só o `references.md`.

## Ao terminar

O app Skill Study, se estiver aberto, atualiza o mapa e o painel sozinho.
Diga à pessoa onde olhar (ex.: "abra o tópico RAG; há 3 sugestões no mapa").
