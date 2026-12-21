\# Skill Study — Especificação inicial do projeto



\## 1. Visão geral



Quero desenvolver uma aplicação chamada \*\*Skill Study\*\*, um ambiente visual e interativo para organizar, estudar e conectar conhecimentos, com auxílio de ferramentas de inteligência artificial.



O objetivo é criar uma alternativa mais visual e flexível aos métodos tradicionais de estudo, como livros, apostilas, documentos extensos e anotações convencionais.



A aplicação deve permitir que eu organize assuntos em mapas de conhecimento, explore tópicos, escreva minhas próprias anotações e utilize ferramentas de IA para desenvolver e aprofundar o conteúdo.



O sistema deve ser simples, bonito, rápido e intuitivo. Não quero uma aplicação excessivamente complexa ou cheia de funcionalidades desnecessárias.



A primeira versão será executada localmente no navegador, utilizando `localhost`.



\## 2. Conceito principal



A aplicação será organizada em espaços de conhecimento (\*Workspaces\*).



Exemplos:

\- Inteligência Artificial

\- Programação

\- Eletrônica

\- Sistemas Embarcados

\- Análise de Dados



Cada espaço terá um mapa visual com tópicos e subtópicos conectados.



Exemplo de organização:



Inteligência Artificial

\- Fundamentos

&#x20; - LLMs

&#x20; - Tokens

&#x20; - Context Window

&#x20; - Multimodalidade

\- Conhecimento

&#x20; - RAG

&#x20; - Embeddings

&#x20; - Chunking

\- Integrações

&#x20; - APIs

&#x20; - MCP

&#x20; - Function Calling

\- Sistemas inteligentes

&#x20; - Workflows

&#x20; - Agents

&#x20; - Multi-agents



É importante entender que o mapa não deve ser apenas uma árvore hierárquica.



Um tópico pode se relacionar com vários outros tópicos, inclusive de diferentes categorias ou espaços.



Por exemplo, Embeddings pode estar conectado tanto a RAG quanto a bancos vetoriais.



O sistema deve permitir relações independentes da hierarquia.



\## 3. Interface e experiência do usuário



A interface deve ser moderna, minimalista, visualmente agradável e fácil de utilizar.



Utilizar como referência uma aplicação desktop/web moderna, com tons claros, detalhes em roxo e azul, cantos arredondados e boa organização visual.



A interface deve possuir três regiões principais.



\### 3.1. Barra lateral esquerda



Responsável pela navegação entre espaços de conhecimento.



Deve conter:

\- Nome e identidade visual do Skill Study.

\- Botão para criar novo espaço.

\- Lista de espaços existentes.

\- Seleção do espaço ativo.

\- Configurações.



\### 3.2. Área central — Mapa de conhecimento



Essa será a principal área da aplicação.



Deve permitir:

\- Visualizar tópicos e subtópicos.

\- Criar novos tópicos.

\- Editar e excluir tópicos.

\- Arrastar tópicos livremente.

\- Criar conexões entre tópicos.

\- Expandir e recolher estruturas.

\- Aproximar e afastar o mapa.

\- Navegar pelo mapa.

\- Pesquisar tópicos.



Quero dois modos de organização:



\*\*Modo automático:\*\*

A aplicação organiza os tópicos hierarquicamente, mantendo uma distribuição visual agradável.



\*\*Modo livre:\*\*

Posso movimentar os tópicos manualmente e posicioná-los como desejar.



A troca entre esses modos não deve apagar ou comprometer o conteúdo e as relações existentes.



As posições dos tópicos devem ser persistidas.



\### 3.3. Painel lateral direito — Detalhes do tópico



Ao selecionar um tópico, deve abrir um painel lateral sem ocultar o mapa.



Esse painel deve possuir três abas:



\*\*Conteúdo\*\*

\- Explicação do assunto.

\- Títulos e subtítulos.

\- Listas.

\- Imagens.

\- Exemplos.

\- Tabelas.

\- Blocos de código.

\- Outros elementos úteis para estudo.



\*\*Anotações\*\*

\- Área independente para minhas anotações pessoais.

\- Editor simples e agradável.

\- Possibilidade de formatar o texto.



\*\*Referências\*\*

\- Links externos.

\- Artigos.

\- Documentações.

\- Livros.

\- Vídeos.

\- Outras fontes relacionadas ao assunto.



Não quero um sistema de acompanhamento de progresso ou gamificação.



\## 4. Integração com inteligência artificial



Este é um dos pontos mais importantes do projeto.



Não quero depender obrigatoriamente de uma API paga ou de um único fornecedor de IA.



Quero utilizar ferramentas que já possuo, como:

\- Claude Code.

\- ChatGPT.

\- Gemini.



A arquitetura deve permitir que essas ferramentas trabalhem sobre os mesmos arquivos de conhecimento.



\### 4.1. Arquivos como fonte principal de dados



A ideia inicial é utilizar uma estrutura de pastas com arquivos Markdown e JSON.



Os arquivos devem ser a fonte de verdade do conhecimento.



A aplicação deve conseguir ler e modificar esses arquivos.



O Claude Code também deve conseguir trabalhar diretamente nessa estrutura.



ChatGPT e Gemini poderão trabalhar com arquivos disponibilizados a eles, e futuras integrações locais poderão ser consideradas.



Não quero duplicação desnecessária de dados nem dependência de um banco de dados externo.



\### 4.2. Exemplo de utilização



Quero poder abrir o Claude Code na pasta do conhecimento e solicitar:



"Analise meu mapa de Inteligência Artificial. Desenvolva o tópico RAG, explique seus componentes, apresente exemplos práticos e adicione referências aos tópicos relacionados. Preserve minhas anotações pessoais."



O Claude Code deverá:

1\. Ler a estrutura atual do conhecimento.

2\. Identificar o tópico solicitado.

3\. Analisar os tópicos relacionados.

4\. Desenvolver o conteúdo.

5\. Criar sugestões de novas relações, se necessário.

6\. Atualizar os arquivos correspondentes.

7\. Preservar as anotações pessoais.

8\. Respeitar o formato e a estrutura existentes.



Ao atualizar os arquivos, a aplicação deverá refletir as alterações.



\### 4.3. Skill de estudo



Futuramente, quero criar uma Skill para o Claude Code especializada nesse ambiente.



Essa Skill deverá estabelecer regras para:

\- Pesquisar e desenvolver assuntos.

\- Organizar conteúdos didáticos.

\- Criar explicações progressivas.

\- Apresentar exemplos práticos.

\- Identificar pré-requisitos.

\- Criar relações entre tópicos.

\- Adicionar referências confiáveis.

\- Identificar lacunas no conhecimento.

\- Preservar anotações pessoais.

\- Respeitar a estrutura existente.



A Skill deverá trabalhar com o formato de arquivos definido pelo projeto.



A aplicação não precisa implementar essa integração na primeira etapa.



\## 5. Estrutura inicial dos arquivos



A estrutura deve ser simples e facilmente compreendida por ferramentas de IA.



Proposta inicial:



```text

knowledge/

│

├── config.json

│

├── workspaces/

│   │

│   ├── inteligencia-artificial/

│   │   ├── map.json

│   │   └── topics/

│   │       ├── tokens/

│   │       │   ├── content.md

│   │       │   ├── notes.md

│   │       │   └── references.md

│   │       │

│   │       └── rag/

│   │           ├── content.md

│   │           ├── notes.md

│   │           └── references.md

│   │

│   └── programacao/

│       ├── map.json

│       └── topics/

│

└── assets/

```



Essa estrutura é uma proposta inicial e pode ser melhorada tecnicamente, desde que permaneça simples, legível e compatível com ferramentas de IA.



O sistema deve separar:

\- Estrutura do mapa.

\- Conteúdo de estudo.

\- Anotações pessoais.

\- Referências.



A exclusão ou alteração de um conteúdo não deve causar perda de outros dados associados ao tópico.



\## 6. Tecnologias sugeridas



A proposta inicial é:



| Componente | Tecnologia |

|---|---|

| Frontend | React + TypeScript |

| Mapa visual | React Flow |

| Estilização | Tailwind CSS |

| Backend local | Go |

| Conteúdo | Markdown |

| Estrutura | JSON |

| Editor | TipTap |



Essas tecnologias são sugestões, não requisitos inflexíveis.



Antes de implementar, avalie se essa arquitetura é adequada para o escopo.



Evite adicionar tecnologias ou dependências sem necessidade.



O backend deve funcionar localmente e gerenciar a leitura e escrita dos arquivos.



A aplicação deve conseguir detectar alterações externas feitas nos arquivos, por exemplo, pelo Claude Code, e atualizar sua interface.



\## 7. Diretrizes de design



Quero uma aplicação com aparência profissional, limpa e agradável.



Referências visuais:

\- Interface semelhante a ferramentas modernas de produtividade.

\- Área de mapa ampla.

\- Painel lateral discreto.

\- Sidebar simples.

\- Ícones consistentes.

\- Tipografia legível.

\- Espaçamento adequado.

\- Poucas cores, com roxo como destaque.

\- Animações discretas e funcionais.



Evitar:

\- Excesso de botões.

\- Menus complexos.

\- Muitas informações simultâneas.

\- Interface com aparência de sistema administrativo.

\- Elementos decorativos desnecessários.



Priorizar a experiência de estudo e navegação.



\## 8. Plano de desenvolvimento



O projeto deverá ser implementado por etapas.



\*\*Não desenvolver todas as funcionalidades de uma vez.\*\*



Cada etapa deve ser funcional e validada antes de avançar.



\### Etapa 1 — Estrutura visual e mapa



Objetivo: construir a base funcional da aplicação.



Implementar:

\- Inicialização da aplicação local.

\- Layout principal.

\- Sidebar.

\- Criação e seleção de espaços.

\- Área central com mapa.

\- Criação, edição e exclusão de tópicos.

\- Conexões entre tópicos.

\- Movimentação dos nós.

\- Organização automática e manual.

\- Salvamento e carregamento dos dados.

\- Persistência das posições dos tópicos.



Nesta etapa, utilizar conteúdos de exemplo para validar a interface.



Não implementar inteligência artificial ainda.



\### Etapa 2 — Ambiente de estudos



Implementar:

\- Painel lateral.

\- Conteúdo dos tópicos.

\- Editor visual.

\- Anotações pessoais.

\- Referências.

\- Formatação de conteúdo.

\- Salvamento automático.



\### Etapa 3 — Integração com ferramentas de IA



Implementar:

\- Padrão definitivo de arquivos.

\- Documentação para utilização por ferramentas de IA.

\- Skill de estudo para Claude Code.

\- Regras de criação e edição de conteúdo.

\- Sugestões de tópicos e relações.

\- Atualização da interface após alterações externas.



\### Etapa 4 — Melhorias



Implementar conforme necessidade:

\- Busca global.

\- Filtros.

\- Histórico de alterações.

\- Importação e exportação.

\- Melhorias de navegação.



\### Etapa 5 — Recursos avançados



Somente se houver necessidade:

\- Integração direta com APIs.

\- Pesquisa em PDFs.

\- RAG.

\- Busca semântica.

\- Modelos locais.

\- Outras integrações.



\## 9. Regras importantes para o desenvolvimento



1\. Priorizar simplicidade e boa experiência de utilização.

2\. Não implementar funcionalidades que não foram solicitadas sem justificar sua necessidade.

3\. Não antecipar etapas futuras.

4\. Manter o código organizado e modular.

5\. Evitar complexidade arquitetural prematura.

6\. Preservar a compatibilidade dos arquivos de conhecimento.

7\. Nunca sobrescrever anotações pessoais automaticamente.

8\. Não depender de serviços externos para executar a aplicação básica.

9\. Manter os dados localmente.

10\. Priorizar uma interface visual de qualidade.



\## 10. Primeira tarefa



Antes de começar a desenvolver:



1\. Analise esta especificação.

2\. Avalie a arquitetura proposta.

3\. Identifique possíveis problemas técnicos.

4\. Sugira ajustes somente quando forem realmente necessários.

5\. Apresente uma estrutura inicial do projeto.

6\. Divida a primeira etapa em tarefas pequenas e verificáveis.



Depois disso, comece a implementar exclusivamente a \*\*Etapa 1 — Estrutura visual e mapa\*\*.



Não avance para as etapas seguintes sem minha autorização.



Quero acompanhar o desenvolvimento, testar cada parte e ajustar a experiência conforme utilizo a aplicação.



\*\*Objetivo final:\*\* criar um ambiente pessoal de conhecimento, visual, interativo e independente de fornecedor de IA, no qual eu possa aprender, organizar ideias, conectar assuntos e desenvolver meu conhecimento com auxílio de diferentes ferramentas de inteligência artificial.

