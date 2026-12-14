-- ============================================================================
-- Migration 0001: Core Auth, Organizações Multi-Tenant (B2C/B2B) e Candidatos
-- Spec v1.0 (§9.1–§9.6) — Compatível com PostgreSQL 15+ / Supabase Auth
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Schema privado não exposto na Data API (PostgREST) para funções privilegiadas
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Função utilitária para atualizar updated_at automaticamente (search_path travado)
CREATE OR REPLACE FUNCTION public.app_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- 1. Organizações (B2C = organização individual; B2B = consultoria/agência/instituição)
CREATE TABLE IF NOT EXISTS public.organizations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
    slug            TEXT UNIQUE,
    plan_type       TEXT NOT NULL DEFAULT 'free'
                    CHECK (plan_type IN ('free', 'pro_b2c', 'agency_b2b', 'institutional')),
    max_candidates  INT NOT NULL DEFAULT 1 CHECK (max_candidates >= 1),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_organizations_updated_at
    BEFORE UPDATE ON public.organizations
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 2. Perfis vinculados 1:1 ao Supabase Auth (`auth.users(id)`)
-- Não duplica credenciais nem senhas fora do provedor de autenticação.
CREATE TABLE IF NOT EXISTS public.profiles (
    id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email           TEXT NOT NULL,
    full_name       TEXT NOT NULL DEFAULT '',
    avatar_url      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- Auto-criação segura de `public.profiles` quando um novo usuário se cadastra via Supabase Auth
CREATE OR REPLACE FUNCTION private.app_handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.app_handle_new_auth_user() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION private.app_handle_new_auth_user();

-- 3. Vínculos e Papéis por Organização (um usuário pode pertencer a N organizações com papéis distintos)
CREATE TABLE IF NOT EXISTS public.organization_memberships (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'consultant', 'candidate')),
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, user_id)
);

CREATE TRIGGER trg_org_memberships_updated_at
    BEFORE UPDATE ON public.organization_memberships
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 4. Candidatos (1 no B2C; N no B2B)
-- `UNIQUE (org_id, id)` viabiliza chaves estrangeiras compostas impedindo mistura entre organizações.
CREATE TABLE IF NOT EXISTS public.candidates (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id             UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    journey_type        TEXT NOT NULL DEFAULT 'unspecified'
                        CHECK (journey_type IN (
                            'first_job', 'operational', 'specialist_manager', 'executive', 'unspecified'
                        )),
    full_name           TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    email               TEXT NOT NULL,
    phone               TEXT,
    location            TEXT,
    linkedin_url        TEXT,
    objective_text      TEXT,
    target_roles        TEXT[] NOT NULL DEFAULT '{}',
    excluded_keywords   TEXT[] NOT NULL DEFAULT '{}',
    work_models         TEXT[] NOT NULL DEFAULT '{Remoto,Híbrido,Presencial}',
    accepted_regions    TEXT[] NOT NULL DEFAULT '{}',
    min_salary          NUMERIC(12,2),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, id)
);

CREATE TRIGGER trg_candidates_updated_at
    BEFORE UPDATE ON public.candidates
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 5. Controle Granular de Acesso de Consultores a Candidatos (menor privilégio no B2B)
-- Ambas as FKs compostas garantem que consultor e candidato pertençam à MESMA organização!
CREATE TABLE IF NOT EXISTS public.candidate_access (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL,
    candidate_id    UUID NOT NULL,
    member_user_id  UUID NOT NULL,
    access_level    TEXT NOT NULL DEFAULT 'read' CHECK (access_level IN ('read', 'write', 'manage')),
    granted_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, candidate_id, member_user_id),
    CONSTRAINT fk_candidate_access_candidate
        FOREIGN KEY (org_id, candidate_id)
        REFERENCES public.candidates(org_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_candidate_access_member
        FOREIGN KEY (org_id, member_user_id)
        REFERENCES public.organization_memberships(org_id, user_id) ON DELETE CASCADE
);

CREATE TRIGGER trg_candidate_access_updated_at
    BEFORE UPDATE ON public.candidate_access
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

CREATE INDEX IF NOT EXISTS idx_memberships_user_org ON public.organization_memberships(user_id, org_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_candidates_org ON public.candidates(org_id);
CREATE INDEX IF NOT EXISTS idx_candidates_user ON public.candidates(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_candidate_access_member ON public.candidate_access(member_user_id, org_id, candidate_id);
