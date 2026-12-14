# 08 — Guia da Fase 1: Supabase, Migrations e Teste Real de Isolamento RLS

> **Regra de ouro da Spec v1.0 (§18 #8):** o RLS só é considerado **homologado em produção** depois que as migrations `0001..0005` e a bateria de testes negativos `rls_isolation.test.sql` rodarem **ao vivo em um banco PostgreSQL/Supabase real** com 100% de aprovação.

---

## 1. O que foi construído na Fase 1 (Arquivos SQL Versionados)

```text
database/
├── migrations/
│   ├── 0001_core_auth_multitenancy.sql       # organizations, profiles (auth.users), memberships, candidates, candidate_access
│   ├── 0002_master_profile_and_resumes.sql   # profile_blocks (FK composta!), versions, answer_dictionary, resume_documents, resume_document_blocks
│   ├── 0003_jobs_applications_and_scoring.sql# job_postings, applications (3 indicadores + LGPD Art. 20), application_events, field_mappings
│   ├── 0004_governance_lgpd_async_billing.sql# audit_events, consent_records, processing_jobs, ai_usage_logs, subscription_plans, subscriptions
│   └── 0005_rls_and_storage_policies.sql     # RLS + FORCE RLS nas 20 tabelas, policies SELECT/INSERT/UPDATE/DELETE, triggers anti-sequestro e Storage privado `resumes`
├── seeds/
│   └── 0001_subscription_plans.sql           # 4 planos iniciais (free, pro_b2c, agency_b2b, institutional)
└── tests/
    └── rls_isolation.test.sql                # 7 testes reais (6 negativos + 1 positivo) em transação BEGIN...ROLLBACK
```

---

## 2. Como o Isolamento de Segurança Funciona por Dentro (Mini-Aula)

1. **IDOR bloqueado na raiz (mudar o ID na URL não funciona):**
   - Mesmo que o Usuário A troque o UUID na URL para tentar baixar o currículo do Usuário B (`/resumes/eeee0002-...`), o banco executa `app_can_access_candidate(org_id, candidate_id, 'read')` conferindo o crachá autenticado (`auth.uid()`). Se não for o titular, nem Owner/Admin da mesma organização, nem Consultor com linha explícita em `candidate_access`, o PostgreSQL devolve **0 linhas** (como se o registro nem existisse).
2. **Menor Privilégio dentro da mesma Consultoria B2B:**
   - Um consultor da Consultoria Alfa **não vê automaticamente** todos os 200 candidatos da consultoria — só vê aqueles atribuídos a ele na tabela `candidate_access`, e respeitando o nível (`read`, `write` ou `manage`).
3. **Dupla Blindagem (RLS + Chaves Estrangeiras Compostas + Triggers):**
   - `FOREIGN KEY (org_id, candidate_id)` impede gravar uma candidatura ligando o candidato de uma empresa à organização de outra.
   - `FOREIGN KEY (candidate_id, parent_block_id)` impede um bloco de currículo apontar para um bloco de outro candidato.
   - Triggers `app_prevent_org_id_change` e `app_prevent_candidate_reassignment` bloqueiam qualquer tentativa de "sequestrar" um registro trocando `org_id` ou `candidate_id`.
4. **Storage Privado (`resumes`):**
   - O bucket `resumes` é criado com `public = FALSE`. Cada PDF é salvo em `<org_id>/<candidate_id>/<arquivo>.pdf` e o próprio Supabase Storage valida `app_can_access_candidate(...)` antes de entregar o arquivo.

---

## 3. Passo a Passo para Executar e Validar ao Vivo no Supabase (5 minutos)

1. Acesse https://supabase.com e crie um projeto gratuito (ex.: `prospeccao-vagas-dev`, região **South America — São Paulo**).
2. No menu esquerdo do Supabase, abra **SQL Editor** → **New query**.
3. Execute as migrations **na ordem exata** (uma por vez, clicando em **Run**):
   1. `database/migrations/0001_core_auth_multitenancy.sql`
   2. `database/migrations/0002_master_profile_and_resumes.sql`
   3. `database/migrations/0003_jobs_applications_and_scoring.sql`
   4. `database/migrations/0004_governance_lgpd_async_billing.sql`
   5. `database/migrations/0005_rls_and_storage_policies.sql`
   6. `database/seeds/0001_subscription_plans.sql`
4. **Rode o Primeiro Grande Teste de Segurança:**
   - Cole o conteúdo integral de `database/tests/rls_isolation.test.sql` no SQL Editor e clique em **Run**.
   - **Resultado esperado:**
     `TODOS OS 7 TESTES DE ISOLAMENTO RLS PASSARAM COM SUCESSO!`
   - Como o script termina em `ROLLBACK;`, nenhum dado fictício fica no seu banco após o teste.

*(Opcional: se você instalar o plugin oficial do **Supabase** no Antigravity pelo cartão no chat, eu mesmo consigo aplicar as migrations e executar `rls_isolation.test.sql` diretamente no seu projeto Supabase com sua autorização!)*
