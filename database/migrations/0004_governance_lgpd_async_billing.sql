-- ============================================================================
-- Migration 0004: Governança, LGPD, Auditoria, Tarefas Assíncronas, IA e Planos
-- Spec v1.0 (§4.3, §9.5, §10, §12, §14)
-- ============================================================================

-- 1. Trilha de Auditoria de Operações (quem acessou/editou/exportou/excluiu cada recurso)
CREATE TABLE IF NOT EXISTS public.audit_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    actor_user_id   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action          TEXT NOT NULL, -- ex.: 'candidate.view', 'resume.generate', 'data.export', 'account.delete'
    resource_type   TEXT NOT NULL, -- ex.: 'candidate', 'profile_block', 'resume_document', 'application'
    resource_id     UUID,
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb, -- NUNCA gravar PII sensível aqui
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Registros de Consentimento e Base Legal (LGPD — Lei nº 13.709/2018)
CREATE TABLE IF NOT EXISTS public.consent_records (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    candidate_id    UUID,
    purpose         TEXT NOT NULL,
    legal_basis     TEXT NOT NULL CHECK (legal_basis IN (
                        'contract_execution', 'consent', 'legitimate_interest', 'legal_obligation'
                    )),
    terms_version   TEXT NOT NULL,
    granted         BOOLEAN NOT NULL DEFAULT TRUE,
    granted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at      TIMESTAMPTZ,
    CONSTRAINT fk_consent_candidate
        FOREIGN KEY (org_id, candidate_id)
        REFERENCES public.candidates(org_id, id) ON DELETE SET NULL
);

-- 3. Controle de Tarefas Assíncronas (idempotente por org_id + idempotency_key)
CREATE TABLE IF NOT EXISTS public.processing_jobs (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id                  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    requested_by_user_id    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    job_type                TEXT NOT NULL CHECK (job_type IN (
                                'job_collection', 'resume_batch', 'document_import',
                                'compatibility_analysis', 'sheets_sync', 'ai_operation'
                            )),
    idempotency_key         TEXT,
    status                  TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
    progress_pct            SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
    attempts                SMALLINT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    payload_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
    result_json             JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message           TEXT,
    started_at              TIMESTAMPTZ,
    completed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, idempotency_key)
);

CREATE TRIGGER trg_processing_jobs_updated_at
    BEFORE UPDATE ON public.processing_jobs
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 4. Controle de Custos e Consumo de IA (Camada 2 sob demanda)
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id             UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    operation           TEXT NOT NULL,
    provider            TEXT NOT NULL,
    model               TEXT NOT NULL,
    prompt_version      TEXT NOT NULL,
    input_tokens        INT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
    output_tokens       INT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
    estimated_cost_usd  NUMERIC(10,6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
    duration_ms         INT NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    status              TEXT NOT NULL CHECK (status IN ('success', 'failed', 'budget_exceeded')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Planos e Assinaturas (B2C Freemium + Profissional + B2B + Institucional)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                    TEXT UNIQUE NOT NULL,
    name                    TEXT NOT NULL,
    max_candidates          INT NOT NULL DEFAULT 1 CHECK (max_candidates >= 1),
    monthly_ai_budget_usd   NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (monthly_ai_budget_usd >= 0),
    features_json           JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_subscriptions (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id                  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    plan_id                 UUID NOT NULL REFERENCES public.subscription_plans(id),
    status                  TEXT NOT NULL DEFAULT 'active'
                            CHECK (status IN ('trialing', 'active', 'past_due', 'canceled')),
    current_period_start    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    current_period_end      TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_org_subscriptions_updated_at
    BEFORE UPDATE ON public.organization_subscriptions
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

CREATE INDEX IF NOT EXISTS idx_audit_org_created ON public.audit_events(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_consents_user ON public.consent_records(user_id, org_id);
CREATE INDEX IF NOT EXISTS idx_proc_jobs_org_status ON public.processing_jobs(org_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_org_month ON public.ai_usage_logs(org_id, created_at DESC);
