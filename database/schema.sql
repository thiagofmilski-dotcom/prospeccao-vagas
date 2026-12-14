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
