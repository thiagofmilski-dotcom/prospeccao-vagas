-- ============================================================================
-- Migration 0003: Catálogo de Vagas, Candidaturas (3 Indicadores) e Eventos
-- Spec v1.0 (§4.4, §7, §9.5–§9.6)
-- ============================================================================

-- 1. Catálogo de Oportunidades (com ciclo de vida, origem e controle de expiração)
CREATE TABLE IF NOT EXISTS public.job_postings (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform                    TEXT NOT NULL CHECK (platform IN (
                                    'linkedin', 'indeed', 'gupy', 'infojobs', 'company_portal', 'manual', 'other'
                                )),
    external_id                 TEXT NOT NULL,
    url                         TEXT NOT NULL,
    normalized_url              TEXT NOT NULL,
    source_connector_version    TEXT NOT NULL DEFAULT '1.0.0',
    company_name                TEXT NOT NULL,
    title                       TEXT NOT NULL,
    work_model                  TEXT CHECK (work_model IN ('Remoto', 'Híbrido', 'Presencial', 'Não informado')),
    location                    TEXT,
    salary_text                 TEXT,
    description_raw             TEXT NOT NULL,
    extracted_keywords          TEXT[] NOT NULL DEFAULT '{}',
    status                      TEXT NOT NULL DEFAULT 'active'
                                CHECK (status IN ('active', 'closed', 'expired', 'unavailable', 'unverified')),
    posted_at                   TIMESTAMPTZ,
    last_verified_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at                  TIMESTAMPTZ,
    collected_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (platform, external_id)
);

CREATE TRIGGER trg_job_postings_updated_at
    BEFORE UPDATE ON public.job_postings
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 2. Candidaturas com os 3 Indicadores Independentes e Explicação (LGPD Art. 20)
-- FK composta `(org_id, candidate_id)` garante integridade entre organização e candidato.
-- FK composta `(org_id, candidate_id, resume_document_id)` impede vincular currículo de terceiros!
CREATE TABLE IF NOT EXISTS public.applications (
    id                                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id                              UUID NOT NULL,
    candidate_id                        UUID NOT NULL,
    job_id                              UUID NOT NULL REFERENCES public.job_postings(id) ON DELETE CASCADE,
    resume_document_id                  UUID,
    professional_compatibility_score    NUMERIC(5,2) CHECK (professional_compatibility_score BETWEEN 0 AND 100),
    requirements_compatibility_score    NUMERIC(5,2) CHECK (requirements_compatibility_score BETWEEN 0 AND 100),
    document_quality_score              NUMERIC(5,2) CHECK (document_quality_score BETWEEN 0 AND 100),
    legacy_ats_score                    NUMERIC(5,2) CHECK (legacy_ats_score BETWEEN 0 AND 100),
    scoring_version                     TEXT NOT NULL DEFAULT '2.1.0',
    score_explanation                   JSONB NOT NULL DEFAULT '{}'::jsonb,
    matched_keywords                    TEXT[] NOT NULL DEFAULT '{}',
    missing_keywords                    TEXT[] NOT NULL DEFAULT '{}',
    unconfirmed_keywords                TEXT[] NOT NULL DEFAULT '{}',
    status                              TEXT NOT NULL DEFAULT 'new' CHECK (status IN (
                                            'new', 'cv_generated', 'applied', 'interview', 'offer', 'rejected', 'discarded'
                                        )),
    applied_at                          TIMESTAMPTZ,
    notes                               TEXT,
    created_at                          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (candidate_id, job_id),
    UNIQUE (org_id, candidate_id, id),
    CONSTRAINT fk_applications_candidate
        FOREIGN KEY (org_id, candidate_id)
        REFERENCES public.candidates(org_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_applications_resume
        FOREIGN KEY (org_id, candidate_id, resume_document_id)
        REFERENCES public.resume_documents(org_id, candidate_id, id) ON DELETE SET NULL
);

CREATE TRIGGER trg_applications_updated_at
    BEFORE UPDATE ON public.applications
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 3. Histórico de Eventos das Candidaturas (linha do tempo de mudanças de status)
CREATE TABLE IF NOT EXISTS public.application_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL,
    candidate_id    UUID NOT NULL,
    application_id  UUID NOT NULL,
    event_type      TEXT NOT NULL CHECK (event_type IN (
                        'created', 'resume_attached', 'status_changed', 'note_added', 'interview_scheduled'
                    )),
    from_status     TEXT,
    to_status       TEXT,
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
    actor_user_id   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_app_events_application
        FOREIGN KEY (org_id, candidate_id, application_id)
        REFERENCES public.applications(org_id, candidate_id, id) ON DELETE CASCADE
);

-- 4. Mapeamento Coletivo de Formulários (governança antes de aprovação global)
CREATE TABLE IF NOT EXISTS public.platform_field_mappings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform            TEXT NOT NULL CHECK (platform IN ('linkedin', 'indeed', 'gupy', 'infojobs')),
    field_signature     TEXT NOT NULL,
    canonical_key       TEXT NOT NULL,
    connector_version   TEXT NOT NULL DEFAULT '1.0.0',
    source_origin       TEXT NOT NULL DEFAULT 'manual' CHECK (source_origin IN ('manual', 'extension', 'admin')),
    validations_count   INT NOT NULL DEFAULT 0 CHECK (validations_count >= 0),
    approval_status     TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    reviewed_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at         TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (platform, field_signature)
);

CREATE INDEX IF NOT EXISTS idx_jobs_platform_status ON public.job_postings(platform, status, collected_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_normalized_url ON public.job_postings(normalized_url);
CREATE INDEX IF NOT EXISTS idx_jobs_keywords ON public.job_postings USING GIN (extracted_keywords);
CREATE INDEX IF NOT EXISTS idx_apps_org_candidate_status ON public.applications(org_id, candidate_id, status);
CREATE INDEX IF NOT EXISTS idx_app_events_app ON public.application_events(application_id, created_at DESC);
