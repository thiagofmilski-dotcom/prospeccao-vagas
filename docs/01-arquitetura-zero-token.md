# 01 — Arquitetura Técnica: Web SaaS + Extensão (Motor Zero-Token)

## 1. Visão Geral da Arquitetura

A plataforma é dividida em **3 camadas desacopladas** para suportar tanto o candidato individual (**B2C**) quanto consultorias de carreira / recolocação gerenciando dezenas de candidatos (**B2B**), mantendo **custo de tokens = zero** na operação diária:

```text
[ Painel Web SaaS (Next.js / PWA) ]   <--->   [ API & Motor Zero-Token ]   <--->   [ PostgreSQL / Supabase ]
                 ^                                       ^
                 | (sincroniza perfil, vagas e PDFs)     | (catálogo compartilhado de vagas + mapeamentos)
                 v                                       |
[ Extensão Chrome/Edge (Manifest V3) ]  -----------------+
   └── Executa no navegador logado do usuário (LinkedIn, Indeed, Gupy, InfoJobs)
```

---

## 2. Como o Motor Opera com ZERO Consumo de Tokens

### 2.1. Prospecção de Vagas (0 tokens)
- **Coleta centralizada por plataforma:**
  - **LinkedIn Jobs:** captura assistida pela extensão na sessão do usuário + busca estruturada por filtros salvos (sem robôs de datacenter que causam bloqueio).
  - **Gupy:** endpoints JSON estruturados das páginas de carreira + filtros de busca.
  - **Indeed & InfoJobs:** feeds/buscas estruturadas + parser determinístico de HTML/JSON-LD (`JobPosting` schema.org).
- **Deduplicação global (`platform + external_id`):** uma vaga coletada 1 vez entra no catálogo global (`job_postings`) e é pontuada para todos os candidatos compatíveis sem repetir coleta.

### 2.2. Score ATS & Extração de Requisitos (0 tokens)
- **Normalização textual determinística:** tokenização em português/inglês, remoção de stopwords, stemming/lematização e tabela de sinônimos (ex.: `"Power BI" == "PowerBI"`, `"ISO 9001" == "Gestão da Qualidade"`).
- **Pontuação híbrida sem LLM:**
  - **70% Match de Competências & Requisitos:** interseção ponderada (requisitos obrigatórios têm peso maior que desejáveis) via BM25/TF-IDF.
  - **20% Aderência de Cargo & Senioridade:** similaridade entre título da vaga e cargos-alvo do candidato.
  - **10% Filtros eliminatórios:** modelo de trabalho, localidade, idioma, faixa salarial.
- **Evolução opcional (também 0 tokens pagos):** embeddings locais open-source (ex.: `paraphrase-multilingual-MiniLM-L12-v2`, ~120MB) rodando em CPU fixa para capturar equivalência semântica sem cobrança por token.

### 2.3. Gerador de Currículos Específicos por Vaga (0 tokens)
Em vez de chamar uma API de LLM para cada currículo:
1. O candidato (ou consultor B2B) mantém um **Perfil Mestre Modular** dividido em blocos (`profile_blocks`):
   - 2 a 4 variações de **Resumo Profissional**;
   - **Experiências** com 6 a 12 **Bullets de Realização** cada, marcados com `skill_tags` e `base_priority`;
   - **Skills**, **Projetos**, **Formação** e **Certificações**.
2. Quando surge uma vaga com Score ATS acima do mínimo (ex.: >= 65%):
   - O motor ranqueia cada bloco do candidato contra as `extracted_keywords` da vaga;
   - Seleciona o melhor Resumo + top 3–5 bullets mais aderentes por experiência + skills na ordem exata de relevância da vaga;
   - Renderiza o **PDF ATS-Friendly** (coluna única, texto selecionável, sem tabelas complexas nem gráficos) via **HTML/CSS -> PDF** (`WeasyPrint` ou `Playwright` local / `Typst`).
3. **Resultado:** 50 ou 500 currículos sob medida gerados em segundos, custo marginal zero e **zero alucinação** (todo dado veio do Perfil Mestre aprovado pelo candidato).

### 2.4. Extensão de Navegador — Auto-Apply Seguro (0 tokens)
- **Adapters dedicados por plataforma:**
  1. `adapters/linkedin.ts` — LinkedIn Easy Apply + leitura de vagas + assistente de auditoria de perfil.
  2. `adapters/gupy.ts` — Mapeamento de formulários padronizados da Gupy + preenchimento de histórico e triagem.
  3. `adapters/indeed.ts` — Indeed Apply + upload automático do PDF específico.
  4. `adapters/infojobs.ts` — Inscrição rápida + respostas de triagem.
- **Dicionário de Respostas + Memória Coletiva (`platform_field_mappings`):**
  - Campos conhecidos são preenchidos em milissegundos cruzando o rótulo normalizado do campo com o `answer_dictionary`.
  - Se surgir uma pergunta aberta inédita, a extensão **pausa para o usuário responder 1 vez**, grava a resposta no dicionário e passa a preenchê-la automaticamente nas próximas vagas.
- **Guardrails Anti-Bloqueio:**
  - Execução no navegador e IP reais do usuário;
  - Intervalos humanizados entre ações;
  - Limite diário configurável por plataforma (ex.: máx. 20/dia no LinkedIn);
  - Revisão em 1 clique antes do envio final em vagas estratégicas.

### 2.5. Auditoria e Atualização do Perfil no LinkedIn (0 tokens)
- O motor cruza as últimas 30–50 vagas-alvo do candidato e calcula a **frequência das palavras-chave mais exigidas**;
- Compara contra o Título, Sobre, Experiências e Competências atuais do LinkedIn;
- Gera recomendações objetivas de palavras-chave faltantes e templates otimizados, aplicados pela extensão somente após aprovação do usuário.

---

## 3. Modelagem Multi-Tenant (B2C + B2B)

- **B2C:** cada usuário cria uma `organization` pessoal (`plan_type = 'pro_b2c'`, `max_candidates = 1`).
- **B2B (Consultorias de Carreira / Recolocação):** uma `organization` (`plan_type = 'agency_b2b'`, `max_candidates = 25..200`) pode ter vários consultores (`users`) gerenciando múltiplos `candidates`, cada um com seu Perfil Mestre, planilha/kanban de vagas, relatórios de evolução para o cliente e exportação white-label.

Ver modelagem completa em [`database/schema.sql`](../database/schema.sql).
