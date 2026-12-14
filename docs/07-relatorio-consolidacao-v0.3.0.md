# 07 — Relatório Técnico de Consolidação do Repositório (`v0.3.0` → Spec v1.0)

**Data da auditoria:** 2026-12-14  
**Tag congelada de baseline:** `v0.3.0` (commit `355a3f0`)  
**Referência alvo:** `docs/SPEC-v1.0.md` (Especificação Técnica Definitiva v1.0)  
**Regra respeitada:** Nenhum código de produção foi alterado nem a Fase 1 foi iniciada — este relatório consolida o estado real do repositório e apresenta o plano exato de migrations e refatoração para aprovação.

---

## 1. Ambiente, Dependências e Verificação Técnica

| Item | Estado Encontrado | Observação |
| :--- | :--- | :--- |
| **Node.js** | `v26.15.0` (ESM `"type": "module"`) | Excelente — suporta `fetch` nativo e `node --test` nativo |
| **npm** | `11.21.3` (via `npm.cmd` no PowerShell) | Política de execução do PowerShell bloqueia `npm.ps1` (contornável usando `npm.cmd`) |
| **Git** | `2.56.1.windows.2` | Tag `v0.3.0` criada; `origin` sincronizado com GitHub privado |
| **`node_modules` / `package-lock.json`** | **Não existem (`False / False`)** | **Zero dependências npm externas instaladas** — 100% biblioteca padrão Node.js |
| **Sintaxe (`node --check`)** | **10/10 arquivos `.mjs` aprovados (`OK`)** | `packages/engine/*` (5) e `packages/collectors/*` (5) sem erros de sintaxe |
| **Testes automatizados (`tests/`)** | **Não existem ainda** | Apenas execução manual via CLI (`cv:test`, `cv:batch:dry`, `prospect:run`) |
| **Dependências de sistema usadas** | Edge/Chrome headless (`msedge.exe`/`chrome.exe`) e CLI `gsheets` | `cv-renderer.mjs` busca caminhos fixos do Windows; `gdrive` CLI segue bloqueado sem `curl.exe` |

### Resultados dos Comandos CLI Executados na Auditoria
- **`cv:test` (`--no-pdf`):** **PASSOU** — `Score ATS: 100% (26/26 termos)`, `0 tokens`, selecionou headline e blocos sem erro.
- **`cv:batch:dry` (`--no-pdf --sync-sheets --dry-run`):** **PASSOU** — processou 4 vagas, gerou 3 currículos, descartou 1 vaga (`filtro: estágio`), conectou com a planilha real do Google Sheets (`4 linhas prontas, 0 duplicatas`).
- **`prospect:run` (validado em produção na sessão de 2026-12-14):** **PASSOU** — coletou 21 vagas únicas (Gupy: 1, LinkedIn: 10, InfoJobs: 10, Indeed: 0 stub), filtrou 9 cargos de liderança, gerou 8 PDFs sob medida, gravou 8 vagas + 5 linhas de `Auditoria_LinkedIn` no Google Sheets com `0 tokens`.

---

## 2. Mapeamento Completo do Estado Atual (Classificação Obrigatória)

### A. Implementado e Testado
- **`packages/engine/ats-matcher.mjs`:** normalização de texto PT-BR, taxonomia externa (`data/taxonomies/logistica.json` com 34 termos + pesos), filtro de exclusões no título (`checkExclusions`), seleção determinística de headline/resumo/bullets com prevenção de repetição por `grupo`.
- **`packages/engine/cv-renderer.mjs`:** renderização HTML A4 em coluna única (molde *Executivo Clássico*) e geração de PDF selecionável via Edge/Chrome headless no Windows (validado visualmente em 1 página A4).
- **`packages/engine/sheets-sync.mjs`:** integração opcional via `gsheets` CLI com ID determinístico (`SHA-1`), deduplicação por ID e URL, modo `--dry-run`.
- **`packages/engine/cli.mjs`:** modos `generate` (individual) e `batch` (lote) preservados e funcionais.
- **`packages/collectors/gupy.mjs`:** extração de `__NEXT_DATA__` do Portal Gupy com filtro regional (validado em vaga real).
- **`packages/collectors/infojobs.mjs`:** extração de `schema.org/JobPosting` (JSON-LD) de vagas em Curitiba/PR com pausa respeitosa (validado em vaga real).
- **`packages/collectors/linkedin.mjs`:** leitura de listagem pública guest + detalhes com pausa de 1.2s e fallback para HTTP 429 (validado em vagas reais).
- **Backup e governança inicial:** repositório Git + GitHub privado + `.gitignore` protegendo arquivos `*.local.json` e `output/`.

### B. Implementado, mas Não Testado com Testes Automatizados
- **Regressão automatizada:** nenhuma função de `ats-matcher.mjs`, `cv-renderer.mjs`, `sheets-sync.mjs`, `linkedin-audit.mjs` ou `collectors/*` possui testes unitários em `node --test` com dados fictícios/anonimizados.
- **Cenários de borda (edge cases):** perfis sem experiência (Primeiro Emprego), perfis com `headlines` vazio, descrições de vaga vazias ou sem match na taxonomia.

### C. Parcialmente Implementado (Acoplamentos e Lacunas Encontradas no Código)
1. **`packages/engine/ats-matcher.mjs`:**
   - Ainda retorna **1 único `atsScore`** (precisa evoluir para os **3 indicadores independentes + explicação** conforme Spec §4.4).
   - `pickBestOption([])` quebra se um perfil iniciante não tiver `headlines` ou `blocos_resumo` preenchidos.
   - `checkExclusions()` avalia apenas o título; ainda não há suporte às 4 jornadas (ex.: Primeiro Emprego *quer* estágio/aprendiz).
2. **`packages/engine/cv-renderer.mjs`:**
   - Possui apenas **1 molde** (*Executivo Clássico*); faltam os outros 5 moldes da Spec §6.2 (*Profissional Moderno*, *Compacto*, *Operacional/Administrativo*, *Primeiro Emprego*, *White-Label*).
   - `findBrowserExecutable()` tem caminhos fixos de Windows (precisa de abstração plugável para Linux/Cloud).
3. **`packages/engine/linkedin-audit.mjs`:**
   - Contém **textos hardcoded do caso piloto** nas linhas 46–84 (`"Block Ultra + Atacadão"`, `"Curitiba, RMC, Ponta Grossa"`, `"-50% perdas, ~100 colaboradores"`). Precisa ser 100% dinâmico para qualquer candidato.
4. **`packages/collectors/prospect.mjs`:**
   - Queries de busca, cidades e `isRelevantRole()` estão **hardcoded para Logística/Liderança em Curitiba** (impediria perfis de Primeiro Emprego, Operacional ou outras cidades).
   - Coletores ainda não implementam o contrato comum `JobSource` (`searchJobs`, `getJobDetails`, `normalizeJob`, `validateAccess`, `getSourceStatus`) nem o status formal (`Disponível`, `Experimental`, `Manual`, `Indisponível`).
5. **`database/schema.sql`:**
   - Rascunho inicial de 8 tabelas sem migrations versionadas, sem vínculo com `auth.users(id)`, **sem RLS**, sem `organization_memberships`, sem `candidate_access`, sem versionamento de perfil/documentos e sem auditoria.

### D. Planejado (Spec v1.0), mas Não Implementado
- Camadas `packages/domain/`, `packages/services/`, `packages/shared/`.
- Projeto Supabase configurado + migrations SQL + políticas RLS + testes negativos de isolamento.
- API REST versionada (`apps/api` — `/api/v1/*`) + processamento assíncrono (`processing_jobs`).
- Aplicação Web MVP (`apps/web` — Next.js + TypeScript, 4 jornadas, Central de Privacidade LGPD).
- Importador determinístico de PDF/DOCX e **Tradutor de Experiência Profissional**.
- Camada 2 de IA sob demanda com controle de custos (`ai_usage_logs`).
- Extensão Chrome/Edge Manifest V3 (Fase 5, somente após API + Web).

### E. Bloqueado por Dependência Externa
1. **Projeto Supabase (Fase 1):** depende da criação do projeto no Supabase (gratuito para iniciar) e definição segura de variáveis em `.env` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — apenas no backend, nunca no frontend).
2. **Indeed Brasil (`packages/collectors/indeed.mjs`):** bloqueia consultas HTTP sem navegador (`HTTP 403`) — classificado como **`Manual`** (importação por URL/texto) até eventual integração autorizada ou leitura assistida na Fase 5.
3. **LinkedIn Guest (`packages/collectors/linkedin.mjs`):** aplica rate limit `HTTP 429` em rajadas e possui restrição nos Termos de Uso para automação comercial — classificado como **`Experimental / Manual`** no SaaS comercial (substituir por importação por URL/texto ou integrações autorizadas).
4. **Plugin `gdrive` CLI no Windows local:** bloqueado por ausência de `curl.exe` na versão atual do Windows (não impede o desenvolvimento do SaaS, pois o storage oficial será Supabase Storage e o backup de código está 100% ativo no GitHub).

---

## 3. Comparação Detalhada: `database/schema.sql` Atual vs. Spec v1.0

| Tabela / Requisito | Atual (`schema.sql` v0.3.0) | Alvo (`Spec v1.0`) | Ação Necessária |
| :--- | :--- | :--- | :--- |
| `organizations` | Existe (básica) | Manter + vincular a `organization_subscriptions` | Evoluir |
| `users` | Tabela solta sem `auth.users` | Substituir por `profiles` ligada a `auth.users(id)` | Substituir na migration |
| `organization_memberships` | **Ausente** | Papéis por organização (`owner`, `admin`, `consultant`, `candidate`) | **Criar (Crítica)** |
| `candidates` | Existe (sem `journey_type`) | Adicionar `journey_type` (4 jornadas), `user_id` opcional, `updated_at`, `UNIQUE(org_id, id)` | Evoluir |
| `candidate_access` | **Ausente** | Controle fino de quais consultores acessam quais candidatos | **Criar (Crítica)** |
| `profile_blocks` | Existe (sem proteção cross-candidate no `parent_block_id`) | FK composta `(candidate_id, parent_block_id)`, `origin`, `confirmed_by_candidate`, `updated_at` | Evoluir |
| `candidate_profile_versions` | **Ausente** | Snapshot versionado do Perfil Mestre para histórico/restauração | **Criar (Alta)** |
| `answer_dictionary` | Existe (simples) | Adicionar `answer_type` (`factual`, `preference`, `sensitive`), `expires_at`, `requires_human_confirm` | Evoluir |
| `job_postings` | Existe (sem ciclo de vida) | Adicionar `status`, `normalized_url`, `source_connector_version`, `last_verified_at`, `expires_at`, `updated_at` | Evoluir |
| `applications` | `ats_score` único + `UUID[]` sem FK + sem check `org_id/candidate_id` | FK composta `(org_id, candidate_id)` -> `candidates(org_id, id)`, **3 indicadores + `scoring_version` + `score_explanation` JSONB** | Refatorar |
| `resume_documents` & `resume_document_blocks` | **Ausentes** | Metadados do PDF, molde, versão do perfil/motor + FK real dos blocos usados | **Criar (Alta)** |
| `application_events` | **Ausente** | Linha do tempo de mudanças de status das candidaturas | **Criar** |
| `audit_events` & `consent_records` | **Ausentes** | Trilha de auditoria B2B + registros LGPD (base legal, versão dos termos) | **Criar (Crítica LGPD)** |
| `processing_jobs` & `ai_usage_logs` | **Ausentes** | Controle de tarefas assíncronas + orçamento/custos de IA por organização | **Criar** |
| `subscription_plans` & `organization_subscriptions` | **Ausentes** | Planos (`free`, `pro`, `b2b`, `institutional`) e limites | **Criar** |
| `platform_field_mappings` | Sem governança | Adicionar `connector_version`, `validations_count`, `approval_status`, `reviewed_at` | Evoluir |
| **RLS (`ENABLE ROW LEVEL SECURITY` + Policies)** | **0% implementado** | Habilitado em 100% das tabelas + policies `SELECT/INSERT/UPDATE/DELETE` + testes negativos | **Bloqueador de produção** |

---

## 4. Plano de Migrations (Banco de Dados — Fase 1)

As migrations serão criadas em `database/migrations/` de forma incremental, versionada e idempotente (para aplicar direto no Supabase CLI ou SQL Editor):

1. **`0001_core_auth_multitenancy.sql`** — `organizations`, `profiles` (FK `auth.users`), `organization_memberships`, `candidates` (com `journey_type` e `UNIQUE(org_id, id)`), `candidate_access`.
2. **`0002_master_profile_and_resumes.sql`** — `profile_blocks` (com FK composta impedindo `parent_block_id` de outro candidato), `candidate_profile_versions`, `answer_dictionary` (tipado e com confirmação), `resume_documents`, `resume_document_blocks`.
3. **`0003_jobs_applications_and_scoring.sql`** — `job_postings` (com status/expiração/fonte), `applications` (com FK composta `(org_id, candidate_id)` e 3 indicadores explicáveis), `application_events`, `platform_field_mappings` (com governança).
4. **`0004_governance_lgpd_async_billing.sql`** — `audit_events`, `consent_records`, `processing_jobs`, `ai_usage_logs`, `subscription_plans`, `organization_subscriptions`.
5. **`0005_rls_policies.sql`** — funções auxiliares `SECURITY DEFINER` (`is_org_member`, `can_access_candidate`) + `ENABLE ROW LEVEL SECURITY` + políticas separadas (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) em todas as tabelas + regras impedindo troca de `org_id` ou proprietário.
6. **`database/tests/rls_isolation.test.sql`** — bateria obrigatória de testes negativos provando os 5 cenários de isolamento exigidos (candidato A ≠ B, consultor Org A ≠ Org B, membro sem permissão não edita, candidato não altera `org_id`, usuário não sequestra candidatura).

---

## 5. Plano de Implementação por Arquivos (Ordem Segura de Evolução)

### Etapa Imediata — Fechamento da Fase 0 (Sem tocar no banco ainda, 0 dependências externas)
Antes da Fase 1 (Supabase), concluir a blindagem do motor `v0.3.0`:
- `tests/unit/ats-matcher.test.mjs` — testes automatizados (`node --test`) cobrindo normalização, taxonomia, exclusões, grupos sem repetição e perfil de Primeiro Emprego (sem experiência formal).
- `tests/unit/cv-renderer.test.mjs` — testes validando geração HTML segura (escape XSS/HTML) e integridade estrutural.
- `tests/unit/sheets-sync.test.mjs` — testes unitários de `buildJobId()` e `toSheetRow()` (sem tocar na planilha real).
- `packages/engine/ats-matcher.mjs` — evolução para os **3 Indicadores Independentes** (`professional_compatibility`, `requirements_compatibility`, `document_quality`) + `scoreExplanation` + suporte seguro a perfis vazios/iniciantes, mantendo `atsScore` como alias de compatibilidade para a CLI não quebrar.
- `packages/engine/linkedin-audit.mjs` — remover textos hardcoded do piloto Thiago, tornando 100% genérico para qualquer candidato.
- `packages/engine/cv-renderer.mjs` — adicionar os **moldes iniciais** (`executivo`, `moderno`, `compacto`, `operacional`, `primeiro-emprego`) sobre CSS trocável.
- `package.json` — adicionar scripts `"test": "node --test tests/unit/*.test.mjs"` e `"check"`.

### Etapa Seguinte — Fase 1 (Fundação Supabase + RLS + Auditoria)
- Criar migrations `database/migrations/0001..0005.sql` + `database/seeds/0001_plans.sql` + `database/tests/rls_isolation.test.sql`.
- Configurar Storage privado (`resumes` bucket com policy por `org_id/candidate_id`).
- Rodar testes reais de isolamento RLS com 2 organizações fictícias no Supabase.

### Etapa Posterior — Fase 2 (API `/api/v1/` + Serviços + Contrato `JobSource`)
- Extrair `packages/domain/` (validações e entidades) e `packages/services/` (orquestração desacoplada da CLI).
- Padronizar `packages/collectors/` sob o contrato `JobSource` com classificação de status por fonte.
- Criar `apps/api/` (Node.js ESM) expondo `/api/v1/*` consumindo `packages/services/` + `processing_jobs`.

---

## 6. Recomendação de Evolução (Decisão para Aprovação)

1. **Aprovar o fechamento técnico da Fase 0 agora:** criar os testes de regressão nativos (`node --test`), evoluir o motor determinístico para os **3 indicadores explicáveis** + **5 moldes ATS-safe** e remover os hardcodes do `linkedin-audit.mjs` (tudo preservando 100% da CLI atual).
2. **Em paralelo, criar sua conta gratuita no Supabase** (https://supabase.com) para que, assim que aprovarmos o plano acima, já apliquemos as migrations `0001..0005` e validemos o RLS real na **Fase 1**.
