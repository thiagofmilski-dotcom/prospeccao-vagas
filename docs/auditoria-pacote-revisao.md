# Pacote de Auditoria Técnica — Projeto Prospecção de Vagas (Zero-Token / B2C + B2B)

> **Contexto rápido:** Repositório em Node.js ESM (`v0.3.0`) com motor determinístico (Camada 1) já funcional gerando currículos PDF ATS-friendly em lote, coletores reais testados (Gupy, LinkedIn Guest, InfoJobs + stub Indeed), auditoria de frequência do LinkedIn e sincronização opcional com Google Sheets. Ainda não há código da Extensão nem do Frontend Web — momento exato para consolidar a especificação técnica definitiva antes de iniciar o Web SaaS (Supabase/PostgreSQL).

---

## 1. Árvore de Diretórios Atual (Arquivos Versionados no Git)

```text
prospeccao-vagas/
├── .gitignore
├── README.md
├── package.json
├── config/
│   └── sheets.template.json
├── data/
│   ├── exemplo-lote-vagas.json
│   ├── exemplo-vaga.txt
│   ├── perfil-mestre.template.json
│   ├── respostas-padrao.template.json
│   └── taxonomies/
│       └── logistica.json
├── database/
│   └── schema.sql
├── docs/
│   ├── 01-arquitetura-zero-token.md
│   ├── 02-roadmap-fases.md
│   ├── 03-setup-ambiente-backup.md
│   ├── 04-plano-execucao-sem-retrabalho.md
│   ├── 05-guia-codigo-e-glossario.md
│   └── 06-produto-ux-moldes-seguranca.md
└── packages/
    ├── collectors/
    │   ├── gupy.mjs
    │   ├── indeed.mjs
    │   ├── infojobs.mjs
    │   ├── linkedin.mjs
    │   └── prospect.mjs
    └── engine/
        ├── ats-matcher.mjs
        ├── cli.mjs
        ├── cv-renderer.mjs
        ├── linkedin-audit.mjs
        └── sheets-sync.mjs
```

*(Arquivos locais privados ignorados pelo `.gitignore`: `data/*.local.json`, `config/*.local.json`, `output/`.)*

---

## 2. Arquivo Integral: `package.json`

```json
{
  "name": "prospeccao-vagas",
  "version": "0.3.0",
  "private": true,
  "type": "module",
  "description": "Plataforma Web SaaS + Extensão de Prospecção de Vagas (Motor Zero-Token B2C/B2B)",
  "scripts": {
    "cv:generate": "node packages/engine/cli.mjs generate",
    "cv:test": "node packages/engine/cli.mjs generate --job data/exemplo-vaga.txt --company \"Operadora Logistica Exemplo\" --role \"Supervisor de Logistica e Supply Chain\" --platform \"LinkedIn\"",
    "cv:batch": "node packages/engine/cli.mjs batch --file data/exemplo-lote-vagas.json",
    "cv:batch:dry": "node packages/engine/cli.mjs batch --file data/exemplo-lote-vagas.json --sync-sheets --dry-run",
    "prospect:run": "node packages/collectors/prospect.mjs --min-score 60 --max-cvs 8 --sync-sheets",
    "prospect:dry": "node packages/collectors/prospect.mjs --min-score 60 --max-cvs 5 --sync-sheets --dry-run"
  }
}
```

---

## 3. Arquivo Integral: `database/schema.sql`

```sql
-- ============================================================================
-- Schema Multi-Tenant (B2C + B2B) — Plataforma de Prospecção de Vagas Zero-Token
-- Compatível com PostgreSQL / Supabase
-- ============================================================================

-- 1. Organizações (B2C = 1 organização pessoal; B2B = consultoria/recolocação com N candidatos)
CREATE TABLE organizations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    plan_type       TEXT NOT NULL CHECK (plan_type IN ('free', 'pro_b2c', 'agency_b2b')),
    max_candidates  INT NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Usuários da plataforma (dono da conta, consultor ou o próprio candidato)
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email           TEXT UNIQUE NOT NULL,
    full_name       TEXT NOT NULL,
    role            TEXT NOT NULL CHECK (role IN ('owner', 'consultant', 'candidate')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Perfis de Candidatos (1 por conta no B2C; N por conta no B2B)
CREATE TABLE candidates (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    full_name           TEXT NOT NULL,
    email               TEXT NOT NULL,
    phone               TEXT,
    location            TEXT,
    linkedin_url        TEXT,
    target_roles        TEXT[] NOT NULL DEFAULT '{}',
    excluded_keywords   TEXT[] NOT NULL DEFAULT '{}',
    work_models         TEXT[] NOT NULL DEFAULT '{Remoto,Híbrido,Presencial}',
    min_salary          NUMERIC(12,2),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Blocos do Perfil Mestre Modular (coração do gerador de currículos Zero-Token)
CREATE TABLE profile_blocks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id    UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    section         TEXT NOT NULL CHECK (section IN (
                        'summary', 'experience', 'bullet', 'skill', 'project', 'education', 'certification'
                    )),
    parent_block_id UUID REFERENCES profile_blocks(id) ON DELETE CASCADE,
    context_title   TEXT,             -- ex.: Empresa / Cargo / Categoria
    period_label    TEXT,             -- ex.: "2022 - Atual"
    content         TEXT NOT NULL,
    skill_tags      TEXT[] NOT NULL DEFAULT '{}', -- palavras-chave para match determinístico
    base_priority   SMALLINT NOT NULL DEFAULT 3 CHECK (base_priority BETWEEN 1 AND 5),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Dicionário de Respostas Padrão (auto-apply Zero-Token)
CREATE TABLE answer_dictionary (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id            UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    platform                TEXT NOT NULL DEFAULT 'all' CHECK (platform IN ('all', 'linkedin', 'indeed', 'gupy', 'infojobs')),
    category                TEXT NOT NULL,
    question_patterns       TEXT[] NOT NULL, -- termos-chave normalizados
    answer_value            TEXT NOT NULL,
    requires_human_confirm  BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Catálogo Global de Vagas (compartilhado entre todos os usuários — economiza scraping)
CREATE TABLE job_postings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform            TEXT NOT NULL CHECK (platform IN ('linkedin', 'indeed', 'gupy', 'infojobs', 'other')),
    external_id         TEXT NOT NULL,
    url                 TEXT NOT NULL,
    company_name        TEXT NOT NULL,
    title               TEXT NOT NULL,
    work_model          TEXT CHECK (work_model IN ('Remoto', 'Híbrido', 'Presencial', 'Não informado')),
    location            TEXT,
    salary_text         TEXT,
    description_raw     TEXT NOT NULL,
    extracted_keywords  TEXT[] NOT NULL DEFAULT '{}', -- extraído sem LLM (NLP/taxonomia)
    posted_at           TIMESTAMPTZ,
    collected_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (platform, external_id)
);

-- 7. Candidaturas & Match por Candidato × Vaga
CREATE TABLE applications (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    candidate_id        UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    job_id              UUID NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
    ats_score           NUMERIC(5,2) NOT NULL DEFAULT 0,
    matched_keywords    TEXT[] NOT NULL DEFAULT '{}',
    missing_keywords    TEXT[] NOT NULL DEFAULT '{}',
    selected_block_ids  UUID[] NOT NULL DEFAULT '{}', -- blocos exatos usados no CV
    cv_storage_path     TEXT,                         -- PDF gerado (Drive / S3 / Supabase Storage)
    status              TEXT NOT NULL DEFAULT 'new' CHECK (status IN (
                            'new', 'cv_generated', 'applied', 'interview', 'offer', 'rejected', 'discarded'
                        )),
    applied_at          TIMESTAMPTZ,
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (candidate_id, job_id)
);

-- 8. Mapeamento Coletivo de Seletores/Campos da Extensão (aprendizado sem tokens)
CREATE TABLE platform_field_mappings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform        TEXT NOT NULL CHECK (platform IN ('linkedin', 'indeed', 'gupy', 'infojobs')),
    field_signature TEXT NOT NULL, -- hash/label normalizado do campo no DOM
    canonical_key   TEXT NOT NULL, -- mapeia para categoria/chave do answer_dictionary
    confidence      NUMERIC(3,2) NOT NULL DEFAULT 1.00,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (platform, field_signature)
);

CREATE INDEX idx_jobs_platform_collected ON job_postings(platform, collected_at DESC);
CREATE INDEX idx_jobs_keywords ON job_postings USING GIN (extracted_keywords);
CREATE INDEX idx_blocks_candidate ON profile_blocks(candidate_id, section) WHERE is_active = TRUE;
CREATE INDEX idx_apps_candidate_status ON applications(candidate_id, status);
```

---

## 4. Arquivo Integral: `docs/06-produto-ux-moldes-seguranca.md`

# 06 — Planejamento de Produto: Experiência do Usuário, Cases de Mercado, Moldes de CV e Segurança (LGPD)

Este documento fecha o desenho de produto antes da **Fase 3 (Extensão Chrome/Edge)** e **Fase 4 (Web SaaS)** para garantir fluidez total para o usuário final (B2C) e consultorias (B2B), sem retrabalho e com segurança de nível corporativo.

### 1. Benchmarks de Mercado (Cases Reais para Estudo)

| Plataforma | Link Oficial | O que faz muito bem (o que inspirar) | Brecha no Brasil (nosso diferencial!) |
| :--- | :--- | :--- | :--- |
| **Simplify** | https://simplify.jobs | Extensão Chrome de preenchimento automático (1 clique) super fluida + Job Tracker. | Foco nos EUA (Workday/Greenhouse/Lever); suporte fraco para **Gupy e InfoJobs**; preço em dólar. |
| **Teal HQ** | https://www.tealhq.com | **Perfil Mestre Modular** (você marca/desmarca blocos para montar cada CV) + rastreador de vagas. | Não faz auto-preenchimento de formulários; interface em inglês. |
| **Jobscan** | https://www.jobscan.co | Referência mundial em **Score ATS** e relatório visual de palavras-chave faltantes. | Não prospecta vagas nem preenche formulários; assinatura cara (~US$ 49/mês). |
| **Careerflow** | https://www.careerflow.ai | **Otimizador de LinkedIn** passo a passo + CRM estilo Kanban para candidaturas. | Alto foco em IA paga (custo por usuário) e foco internacional. |
| **Rezi** | https://www.rezi.ai | Biblioteca de **moldes de currículo 100% ATS-Friendly** limpos e elegantes. | Não automatiza prospecção nem aplicação nas plataformas brasileiras. |

**Nosso posicionamento vencedor:** juntar o **Perfil Mestre Modular (Teal)** + **Score ATS instantâneo (Jobscan)** + **Extensão 1-Clique (Simplify)** + **Auditoria de LinkedIn (Careerflow)**, adaptado nativamente para **LinkedIn Brasil, Gupy, Indeed e InfoJobs**, operando com **Motor Zero-Token** (margem altíssima em reais) e suporte **B2B** para consultores de recolocação.

### 2. Jornada Fluida do Novo Usuário (Do Login ao 1º CV em 3 Minutos)

#### Etapa 1 — Login sem Atrito (10 segundos)
- **Login com Google (OAuth 2.0)** ou **Magic Link** (link de entrada enviado por e-mail, sem obrigar o usuário a decorar mais uma senha).
- **Conexão automática com a Extensão:** ao logar no site, a extensão recebe um token de sessão seguro (**JWT** de curta duração) automaticamente — sem o usuário precisar copiar chaves nem fazer login duas vezes.

#### Etapa 2 — Inserção de Dados & Descoberta Automática de Qualidades (Zero-Token)
O usuário escolhe o caminho mais rápido para ele:
1. **Importação Expressa (60 segundos — Recomendado):** sobe o currículo atual (PDF/DOCX) ou o PDF exportado do LinkedIn (*Mais → Salvar como PDF*). Um extrator determinístico (**0 tokens**) lê texto, separa experiências, datas, formação e competências e monta os cartões editáveis automaticamente.
2. **Assistente Guiado (Wizard em 5 passos):** para quem não tem CV pronto — preenche passo a passo com **chips clicáveis de competências** da sua área (`taxonomies/*.json`) e exemplos prontos de conquistas mensuráveis.
3. **Como o agente identifica qualidades sem gastar tokens:**
   - **Scanner de Taxonomia:** detecta todas as ferramentas, sistemas, idiomas e competências presentes no texto do candidato;
   - **Detector de Força dos Bullets:** verifica se cada realização tem verbo de ação + métrica (`%`, `R$`, tamanho de equipe, prazo) e avisa: *"Adicione um número aqui para aumentar sua nota ATS"*;
   - **Sugestor de Ângulos:** identifica automaticamente especialidades distintas (ex.: *Gestão de Estoque/WMS* vs. *Operações Regionais*) e sugere criar variações de resumo para cada uma.

#### Etapa 3 — Escolha de Moldes de Currículo (Biblioteca ATS-Safe)
O usuário **pode escolher e trocar o molde com 1 clique** (e ver a prévia em tempo real) antes de baixar ou enviar:
1. **Executivo Clássico (Azul Marinho)** — já implementado (`cv-renderer.mjs`). Ideal para Gestão, Logística, Operações, Finanças e Engenharia.
2. **Minimalista Harvard (Preto & Branco Clean)** — máxima sobriedade; favorito para Tecnologia, Consultoria e Vagas Internacionais.
3. **Moderno Compacto (1 Página Densa)** — otimizado para perfis sêniores (8–15 anos) caberem confortavelmente em 1 folha A4.
4. **White-Label B2B** — permite que consultorias de recolocação personalizem cor principal e rodapé sutil.

> **Regra técnica inegociável:** todos os moldes usam apenas CSS trocável sobre o mesmo HTML estruturado em **coluna única com texto selecionável** — garantia de **100% de leitura por robôs ATS** (Gupy, Workday, Kenoby, LinkedIn).

### 3. Segurança da Informação, Privacidade & LGPD (Confiança Total)

Um currículo contém dados pessoais sensíveis (**PII** — nome, telefone, e-mail, cidade, pretensão salarial, histórico profissional). Nossa blindagem segue **6 pilares obrigatórios**:

1. **Zero Acesso a Senhas de Terceiros (Diferencial de Confiança):**
   - **Nunca pedimos nem guardamos** senha do LinkedIn, Gupy, Indeed ou InfoJobs do usuário.
   - A extensão opera localmente dentro da aba onde o próprio usuário já está logado.
2. **Criptografia de Ponta a Ponta:**
   - **Em trânsito:** 100% `HTTPS / TLS 1.3` (ninguém intercepta dados na rede/Wi-Fi).
   - **Em repouso:** banco de dados PostgreSQL (Supabase) e storage de PDFs criptografados com **AES-256**.
3. **Isolamento Matemático no Banco — RLS (*Row Level Security*):**
   - Regra ativada direto no PostgreSQL: cada consulta exige `org_id = usuario_logado.org_id`. Mesmo que ocorra erro na tela, o banco **recusa** retornar dados de outro candidato ou de outra consultoria B2B.
4. **Conformidade Nativa com a LGPD (Lei nº 13.709/2018):**
   - **Consentimento explícito** no cadastro explicando em português simples o uso dos dados;
   - **Não vendemos dados** nem usamos currículos dos clientes para treinar modelos públicos de IA;
   - **Botão "Exportar meus dados"** (baixa tudo em JSON/PDF);
   - **Botão "Excluir conta definitivamente"** (apaga perfil, blocos, respostas e PDFs em cascata — `ON DELETE CASCADE` já previsto no `database/schema.sql`!).
5. **Extensão com Permissões Mínimas (Manifest V3):**
   - A extensão solicita acesso **somente** aos 4 domínios de vagas (`linkedin.com`, `gupy.io`, `indeed.com`, `infojobs.com.br`) — **nunca** pede permissão para ler outros sites (como bancos ou e-mails). Isso acelera a aprovação na Chrome Web Store e transmite segurança imediata ao usuário.
6. **Proteção da Conta do Usuário (Anti-Banimento):**
   - Limites diários configuráveis por plataforma + pausa humana em perguntas abertas inéditas + confirmação visual antes do envio final.
