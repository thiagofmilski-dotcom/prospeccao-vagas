# 05 — Guia Completo do Código & Glossário Didático

Este documento serve a dois propósitos:
1. **Documentação de Onboarding:** qualquer pessoa (desenvolvedor, sócio ou consultor) que abrir este repositório entende imediatamente o que cada arquivo faz e como o sistema funciona.
2. **Guia de Aprendizado:** explica em linguagem clara **cada termo técnico** e **o porquê de cada decisão** usada até agora, usando analogias práticas do dia a dia de operações e logística.

---

## 1. Mapa Completo de Todos os Arquivos do Projeto

Pense no projeto como um **Centro de Distribuição (CD)** bem endereçado — cada pasta tem uma função clara para nada ficar misturado:

```text
prospeccao-vagas/
├── .gitignore                        # Lista de arquivos que NUNCA sobem para o GitHub (protege dados pessoais)
├── package.json                      # "Ficha técnica" do projeto Node.js (nome, versão e comandos rápidos)
├── README.md                         # Vitrine inicial do repositório no GitHub
│
├── config/                           # CONFIGURAÇÕES (IDs de planilha/integrações)
│   ├── sheets.template.json          # Molde de configuração do Google Sheets (sobe para o GitHub)
│   └── sheets.local.json             # [PRIVADO - NÃO SOBE] ID real da sua planilha no Google Sheets
│
├── data/                             # DADOS (a "matéria-prima" que o motor lê)
│   ├── taxonomies/
│   │   └── logistica.json            # Dicionário de palavras-chave e pesos do nicho (replicável para qualquer área!)
│   ├── perfil-mestre.template.json   # Molde vazio do Perfil Mestre (sobe para o GitHub como exemplo)
│   ├── respostas-padrao.template.json# Molde vazio do Dicionário de Respostas (sobe para o GitHub)
│   ├── exemplo-vaga.txt              # Texto de uma vaga fictícia para testar o motor
│   ├── exemplo-lote-vagas.json       # Lote de exemplo (4 vagas: LinkedIn, Gupy, Indeed, InfoJobs) para testar batch
│   ├── perfil-mestre.local.json      # [PRIVADO - NÃO SOBE] Seus dados reais e 23 blocos dos 4 CVs
│   └── respostas-padrao.local.json   # [PRIVADO - NÃO SOBE] Suas respostas reais (salário, telefone, etc.)
│
├── database/                         # BANCO DE DADOS (o "ERP/WMS" do futuro SaaS)
│   └── schema.sql                    # Planta baixa das 8 tabelas que suportam B2C e B2B
│
├── packages/                         # MOTORES REUTILIZÁVEIS (o "cérebro" da operação)
│   ├── engine/                       # Motor Zero-Token de Compatibilidade, Currículos e Auditoria
│   │   ├── ats-matcher.mjs           # Calcula os 3 indicadores explicáveis (Profissional, Requisitos, Documental) e suporta Primeiro Emprego (0 tokens)
│   │   ├── cv-renderer.mjs           # Renderiza 5 moldes ATS-safe (executivo, moderno, compacto, operacional, primeiro-emprego) em HTML + PDF A4
│   │   ├── sheets-sync.mjs           # Conector opcional que envia vagas/CVs ao Google Sheets sem duplicar linhas
│   │   ├── linkedin-audit.mjs        # Analisa frequência real de palavras-chave do mercado de forma 100% dinâmica (sem hardcodes)
│   │   └── cli.mjs                   # "Painel de comando" (modos generate e batch, com suporte a --template)
│   └── collectors/                   # Coletores de Vagas Reais (0 tokens)
│       ├── gupy.mjs                  # Coleta vagas estruturadas do Portal Gupy (__NEXT_DATA__)
│       ├── linkedin.mjs              # Coleta vagas públicas do LinkedIn Jobs com pausa respeitosa
│       ├── infojobs.mjs              # Coleta vagas do InfoJobs Brasil lendo JSON-LD (schema.org)
│       ├── indeed.mjs                # Adapter preparado para captura assistida/manual
│       └── prospect.mjs              # Orquestrador: coleta em paralelo -> filtra -> audita LinkedIn -> gera PDFs -> Sheets
│
├── tests/                            # TESTES AUTOMATIZADOS (node --test — zero dependências npm)
│   ├── fixtures/profiles.mjs         # Perfis fictícios/anonimizados (Experiente, Operacional, Primeiro Emprego)
│   ├── helpers/pdf-text-extractor.mjs# Extrator real de texto de PDFs (FlateDecode + ToUnicode CMap) sem dependências externas
│   └── unit/                         # Suíte de regressão (ats-matcher, cv-renderer + 5 PDFs + multipágina, cli-regression, linkedin-audit, sheets-sync)
│
├── output/                           # [PRIVADO - NÃO SOBE] Produtos acabados (HTML, PDF e relatório ATS)
│   └── cvs_gerados/                  # Onde cada currículo sob medida é salvo
│
└── docs/                             # MANUAIS & ESTRATÉGIA (documentação viva)
    ├── 01-arquitetura-zero-token.md  # Como o SaaS + Extensão opera sem gastar tokens
    ├── 02-roadmap-fases.md           # Checklist da Fase 0 até a Fase 4
    ├── 03-setup-ambiente-backup.md   # Como instalar o ambiente e configurar backups
    ├── 04-plano-execucao-sem-retrabalho.md # Ordem exata de execução sem reescrever código
    └── 05-guia-codigo-e-glossario.md # Este guia didático completo
```

---

## 2. Como o Código Funciona por Dentro (Passo a Passo)

Quando executamos o comando de geração de currículo no terminal:

```powershell
node packages/engine/cli.mjs generate --job data/exemplo-vaga.txt --company "Empresa" --role "Supervisor de Logística"
```

Veja a "linha de produção" que roda em menos de 2 segundos e com **0 tokens**:

```text
[1. cli.mjs]
   Recebe os argumentos do comando (--job, --company, --role)
   Lê o arquivo da vaga (.txt) e o seu Perfil Mestre (.json)
        │
        ▼
[2. ats-matcher.mjs]  ──►  Cálculo Zero-Token
   a) Normaliza os textos (tira acentos e letras maiúsculas para comparar igual com igual)
   b) Procura na vaga os termos da nossa Taxonomia (ex.: "power bi", "sap", "pdca", "notas fiscais")
   c) Compara o que a vaga pediu com tudo o que existe no seu Perfil Mestre -> gera o Score ATS (%)
   d) Pontua cada Título, Resumo, Bullet e Competência do seu perfil contra essa vaga
   e) Escolhe os melhores blocos sem repetir tema (regra do campo "grupo")
        │
        ▼
[3. cv-renderer.mjs]  ──►  Montagem Visual + PDF
   a) Encaixa os blocos escolhidos num molde HTML/CSS de 1 página A4 (layout executivo azul)
   b) Aciona o Edge ou Chrome em modo "invisível" (--headless) para imprimir o HTML em PDF real
        │
        ▼
[4. output/cvs_gerados/]
   Salva 3 arquivos prontos:
   • .html     (versão web editável)
   • .pdf      (arquivo final pronto para enviar na vaga)
   • .ats.json (relatório com Score ATS, termos encontrados e gaps)
```

---

## 3. Explicação Detalhada de Cada Arquivo de Código

### `package.json`
- **O que é:** o "cartão de identidade" de qualquer projeto **Node.js**.
- **Por que existe:** diz ao Node.js que usamos o padrão moderno de módulos (`"type": "module"`) e cria atalhos de comando (em `"scripts"`, ex.: `cv:test`) para ninguém precisar decorar comandos gigantes.

### `.gitignore`
- **O que é:** uma lista de regras que diz ao **Git** quais arquivos ele deve **ignorar** na hora de enviar para o GitHub.
- **Por que existe:** segurança e limpeza. Ele impede que `perfil-mestre.local.json` (seu telefone/e-mail/salário) ou arquivos temporários pesados (`node_modules/`, `output/`) vazem para a nuvem por acidente.

### `packages/engine/ats-matcher.mjs`
- **O que é:** o motor de inteligência **determinística** (baseado em regras e matemática, não em IA paga).
- **Peças principais dentro dele:**
  - `TAXONOMY_KEYWORDS`: um dicionário de sinônimos (ex.: ensina ao sistema que `"NF"`, `"NFe"` e `"Nota Fiscal"` significam a mesma coisa: `"notas fiscais"`).
  - `normalizeText()`: limpa o texto removendo acentos e pontuação para que `"Logística"` bata perfeitamente com `"logistica"`.
  - `extractJobKeywords()`: varre a descrição da vaga e lista o que o recrutador está exigindo.
  - `scoreBlock()` + `pickTopN()`: dá uma nota para cada bloco do seu currículo e escolhe os de maior nota, pulando blocos que pertencem ao mesmo `grupo` (para não repetir duas frases parecidas sobre liderança no mesmo cargo).
  - `matchAndBuildProfile()`: junta tudo e devolve o Score ATS, os gaps e a estrutura final do currículo sob medida.

### `packages/engine/cv-renderer.mjs`
- **O que é:** a "gráfica digital" do projeto.
- **Peças principais dentro dele:**
  - `esc()`: protege o HTML caso algum texto tenha símbolos especiais como `&` ou `<` (evita quebrar o layout).
  - `renderCvHtml()`: monta o código HTML + CSS da folha A4 com as mesmas cores, fontes e margens dos seus 4 currículos validados.
  - `findBrowserExecutable()` + `renderPdfFromHtml()`: encontra o Microsoft Edge ou Google Chrome já instalado no Windows e usa o próprio motor de impressão do navegador (`--headless --print-to-pdf`) para gerar um PDF profissional de texto selecionável — **sem pagar API e sem instalar bibliotecas pesadas**.

### `packages/engine/cli.mjs`
- **O que é:** a interface de linha de comando (**CLI**).
- **Por que existe:** recebe os parâmetros digitados no terminal, chama o `ats-matcher.mjs`, passa o resultado para o `cv-renderer.mjs`, grava os arquivos em `output/cvs_gerados/` e imprime o resumo colorido/limpo na tela.

### `database/schema.sql`
- **O que é:** a especificação das 8 tabelas do futuro banco de dados **PostgreSQL** (como o Supabase).
- **Por que já criamos agora:** para garantir que tudo o que construímos hoje (JSON, planilhas e motor) já siga exatamente os mesmos campos (`organizations`, `candidates`, `profile_blocks`, `job_postings`, `applications`), eliminando retrabalho quando o sistema virar um Web SaaS comercial com vários clientes (B2C e B2B).

---

## 4. Glossário Técnico (De Programação para Linguagem do Dia a Dia)

| Termo Técnico | O que significa na prática | Analogia de Logística / Operações |
| :--- | :--- | :--- |
| **Repositório (Repo)** | A pasta oficial do projeto controlada pelo Git. | O arquivo mestre / planta do armazém. |
| **Git** | Programa instalado no seu PC que grava o histórico de cada mudança feita no código. | Um "inventário com histórico": você vê quem mudou o quê, quando mudou, e pode desfazer erros. |
| **GitHub** | Site na nuvem onde guardamos uma cópia segura do seu repositório Git. | O cofre/backup na matriz em nuvem (se o SSD queimar, o código está intacto lá). |
| **Commit** | Um "ponto de salvamento" com descrição do que foi feito. | Fechar um lote/palete com etiqueta de conferência. |
| **Push / Pull** | `Push` = enviar seus commits do PC para o GitHub. `Pull` = baixar novidades do GitHub para o PC. | `Push` = Expedição para a nuvem; `Pull` = Recebimento da nuvem. |
| **Branch (`main`)** | Linha do tempo do código. `main` é a versão principal/oficial. | Pista principal de produção (podemos criar pistas paralelas para testar sem parar a principal). |
| **Node.js** | Motor que permite rodar código JavaScript diretamente no computador ou servidor (fora do navegador). | O motor elétrico que faz a esteira rodar. |
| **`.mjs`** | Arquivo JavaScript que usa o padrão moderno de módulos (`import` / `export`), permitindo dividir o código em peças limpas. | Peças modulares encaixáveis. |
| **JSON (`.json`)** | Formato de texto leve para guardar dados estruturados em pares `"chave": "valor"`. | Uma ficha cadastral padronizada que qualquer sistema entende instantaneamente. |
| **SQL / Schema** | Linguagem e "planta baixa" para organizar tabelas em um banco de dados relacional. | O endereçamento de ruas, prédios e posições no WMS. |
| **CLI** | *Command-Line Interface* — programa operado por comandos de texto no terminal. | Painel técnico direto na máquina antes de colocar a tela bonita (interface web). |
| **API** | Ponte de comunicação padronizada entre dois sistemas (ex.: Extensão falando com o servidor). | A doca de integração entre dois galpões (regras claras de entrada e saída). |
| **ATS** | *Applicant Tracking System* — software usado por empresas (como Gupy, Workday, Kenoby) para ler currículos e filtrar candidatos por palavras-chave. | A triagem automática de pedidos por código de barras. |
| **Zero-Token / Determinístico** | Código que sempre produz a resposta certa usando regras lógicas e dicionários, sem precisar consultar uma IA paga (que cobra por palavra/"token"). | Processo padronizado por POP/sistema (custo fixo baixíssimo e previsível). |
| **Headless Browser** | Abrir o Chrome/Edge em segundo plano (sem janela visível) para automatizar uma tarefa, como gerar PDF. | Impressora automática operando nos bastidores. |
| **Multi-Tenant (B2C + B2B)** | Arquitetura onde um único software atende vários clientes isolados (`organizations`), podendo cada cliente gerenciar 1 candidato (B2C) ou 50 candidatos (B2B). | Um condomínio logístico onde cada empresa tem seu próprio módulo isolado no mesmo prédio. |
| **Monorepo** | Guardar todas as peças do produto (motor, site, extensão, banco) organizadas dentro de um mesmo repositório. | Centralizar operações sob a mesma gestão para evitar desencontro de versões. |
| **Extensão Manifest V3** | Padrão atual e oficial do Google Chrome e Microsoft Edge para criar extensões seguras que interagem com páginas abertas no navegador. | Um assistente que trabalha ao seu lado na sua própria mesa. |
| **SaaS / PWA** | **SaaS** = Software vendido como assinatura online. **PWA** = Site que se comporta e pode ser instalado como aplicativo no celular sem passar pelas lojas Apple/Google. | Serviço por assinatura mensal acessível de qualquer lugar. |
| **Regex (Expressão Regular)** | Padrão de busca inteligente em textos (usamos no `ats-matcher.mjs` para achar palavras exatas sem confundir pedaços de palavras). | Filtro avançado de conferência. |
| **Desacoplamento** | Separar dados/regras do código principal (ex.: tirar as palavras de Logística do código e colocar em `data/taxonomies/logistica.json`). | Em vez de construir uma fábrica só para 1 produto, você troca apenas o molde e produz qualquer item (qualquer profissão no SaaS!). |
| **Batch (Processamento em Lote)** | Executar uma tarefa sobre dezenas ou centenas de itens de uma só vez em vez de 1 por 1. | Processar um romaneio inteiro de 50 pedidos de uma vez na expedição. |
| **Deduplicação & Hash (SHA-1)** | Gerar um "código de barras" único (`VAG-XXXXXXXX`) a partir do link/título da vaga para nunca cadastrar a mesma vaga duas vezes. | Conferência de código de barras para impedir entrada duplicada no estoque. |
| **Idempotência** | Garantia de que rodar o mesmo comando 2 ou 10 vezes produz sempre o mesmo resultado limpo (sem criar linhas repetidas na planilha). | Conferir a mesma NF duas vezes no sistema e o WMS avisar "já lançada" em vez de dobrar o estoque. |
| **Dry-Run (Simulação)** | Modo de teste (`--dry-run`) que valida tudo contra o sistema real, mas **sem gravar** nada ainda. | Ensaio de inventário antes de fechar o balanço oficial. |
| **Coletor / Parser Estruturado** | Programa que lê páginas públicas (como Gupy, InfoJobs e LinkedIn) e extrai apenas os campos úteis (Empresa, Cargo, Salário, Descrição) sem usar IA. | Triagem automática que lê a etiqueta de cada caixa e joga direto no WMS. |
| **JSON-LD (`schema.org`)** | Bloco de dados invisível que sites como o InfoJobs deixam pronto para o Google ler (título, empresa, salário e descrição organizados). | Código de barras padronizado GS1 na caixa — qualquer leitor entende na hora. |
| **Rate Limiting (Pausa Respeitosa)** | Colocar pequenas pausas (`sleep`) entre consultas para não sobrecarregar o site de vagas e evitar bloqueios (`HTTP 429`). | Respeitar a velocidade da doca para não formar fila nem travar o pátio. |
| **`Promise.all` (Paralelismo)** | Rodar vários coletores (Gupy + LinkedIn + InfoJobs) **ao mesmo tempo** em vez de esperar um terminar para começar o outro. | Abrir 3 docas recebendo caminhões simultaneamente em vez de 1 só. |
| **Orquestrador (`prospect.mjs`)** | Arquivo maestro que coordena todas as peças na ordem certa: coleta → deduplica → audita LinkedIn → gera PDFs → atualiza planilha. | O supervisor de operações conectando Recebimento, Estoque e Expedição. |
| **Git Tag (`v0.3.0`)** | Etiqueta permanente cravada em um commit específico para marcar uma versão fechada ("foto congelada" do código). | Lacre numerado fechando um lote aprovado para poder voltar exatamente àquele ponto se precisar. |
| **Teste de Regressão (`node --test`)** | Robô de conferência que testa automaticamente o código toda vez que fazemos uma melhoria, garantindo que nada que já funcionava quebrou. | Checklist automático de qualidade na saída da linha de produção antes de expedir. |
| **Hardcoded (Fixo no Código)** | Quando um dado específico (como o nome de uma empresa ou cidade) fica escrito direto dentro do código em vez de vir de um cadastro/banco. | Gravar o endereço de um único cliente direto na impressora de etiquetas em vez de puxar do pedido. |
| **Migration (Migração SQL)** | Arquivos SQL numerados (`0001_...`, `0002_...`) que evoluem o banco de dados passo a passo com histórico, sem apagar dados antigos. | Ordem de serviço numerada para reformar o armazém setor por setor sem parar a operação. |
| **Chave Estrangeira Composta (FK)** | Regra do banco que exige que dois campos batam juntos (ex.: `org_id + candidate_id`), impedindo misturar dados de empresas diferentes. | Conferência dupla de CNPJ + Número do Pedido antes de liberar a carga. |
