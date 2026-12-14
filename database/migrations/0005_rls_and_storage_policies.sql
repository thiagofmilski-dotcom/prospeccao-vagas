-- ============================================================================
-- Migration 0005: Row Level Security (RLS), Proteção Anti-Sequestro e Storage
-- Spec v1.0 (§9.7, §10, §15.3) + Supabase Security Best Practices
--
-- Blindagens aplicadas:
-- 1. Funções SECURITY DEFINER isoladas no schema `private` (não exposto na Data API).
-- 2. `(select auth.uid())` para performance initPlan nas políticas RLS.
-- 3. ENABLE + FORCE ROW LEVEL SECURITY nas 20 tabelas do schema public.
-- 4. Políticas separadas SELECT/INSERT/UPDATE/DELETE com USING + WITH CHECK.
-- 5. Triggers anti-sequestro bloqueando alteração de org_id / candidate_id.
-- 6. Bucket privado `resumes` (public = FALSE) com RLS por `<org_id>/<candidate_id>/...`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Funções auxiliares de autorização no schema `private` (não exposto via RPC)
-- ----------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.app_access_rank(p_level TEXT)
RETURNS INT
LANGUAGE sql
IMMUTABLE
SET search_path = private, pg_temp
AS $$
    SELECT CASE p_level
        WHEN 'read' THEN 1
        WHEN 'write' THEN 2
        WHEN 'manage' THEN 3
        ELSE 99
    END;
$$;

CREATE OR REPLACE FUNCTION private.app_is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
    SELECT CASE
        WHEN (SELECT auth.uid()) IS NULL OR p_org_id IS NULL THEN FALSE
        ELSE EXISTS (
            SELECT 1
            FROM public.organization_memberships m
            WHERE m.org_id = p_org_id
              AND m.user_id = (SELECT auth.uid())
              AND m.status = 'active'
        )
    END;
$$;

CREATE OR REPLACE FUNCTION private.app_is_org_admin(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
    SELECT CASE
        WHEN (SELECT auth.uid()) IS NULL OR p_org_id IS NULL THEN FALSE
        ELSE EXISTS (
            SELECT 1
            FROM public.organization_memberships m
            WHERE m.org_id = p_org_id
              AND m.user_id = (SELECT auth.uid())
              AND m.status = 'active'
              AND m.role IN ('owner', 'admin')
        )
    END;
$$;

CREATE OR REPLACE FUNCTION private.app_can_access_candidate(
    p_org_id UUID,
    p_candidate_id UUID,
    p_min_level TEXT DEFAULT 'read'
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
    SELECT CASE
        WHEN (SELECT auth.uid()) IS NULL OR p_org_id IS NULL OR p_candidate_id IS NULL THEN FALSE
        ELSE EXISTS (
            SELECT 1
            FROM public.candidates c
            WHERE c.id = p_candidate_id
              AND c.org_id = p_org_id
              AND (
                  -- (A) Próprio candidato titular
                  c.user_id = (SELECT auth.uid())
                  -- (B) Owner ou Admin ativo da mesma organização
                  OR private.app_is_org_admin(p_org_id)
                  -- (C) Consultor ativo da mesma organização com permissão explícita em candidate_access
                  OR EXISTS (
                      SELECT 1
                      FROM public.candidate_access ca
                      JOIN public.organization_memberships m
                        ON m.org_id = ca.org_id
                       AND m.user_id = ca.member_user_id
                       AND m.status = 'active'
                      WHERE ca.org_id = p_org_id
                        AND ca.candidate_id = p_candidate_id
                        AND ca.member_user_id = (SELECT auth.uid())
                        AND private.app_access_rank(ca.access_level) >= private.app_access_rank(p_min_level)
                  )
              )
        )
    END;
$$;

REVOKE ALL ON FUNCTION private.app_access_rank(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.app_is_org_member(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.app_is_org_admin(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.app_can_access_candidate(UUID, UUID, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.app_access_rank(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION private.app_is_org_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.app_is_org_admin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.app_can_access_candidate(UUID, UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Triggers anti-sequestro (impedem alteração de org_id / candidate_id)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.app_prevent_org_id_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
        RAISE EXCEPTION 'Alteração de org_id é proibida por política de isolamento multi-tenant.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.app_prevent_candidate_reassignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.candidate_id IS DISTINCT FROM OLD.candidate_id THEN
        RAISE EXCEPTION 'Alteração de org_id ou candidate_id é proibida por política de segurança.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lock_org_candidates ON public.candidates;
CREATE TRIGGER trg_lock_org_candidates
    BEFORE UPDATE ON public.candidates
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_org_id_change();

DROP TRIGGER IF EXISTS trg_lock_tenant_profile_blocks ON public.profile_blocks;
CREATE TRIGGER trg_lock_tenant_profile_blocks
    BEFORE UPDATE ON public.profile_blocks
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_candidate_reassignment();

DROP TRIGGER IF EXISTS trg_lock_tenant_profile_versions ON public.candidate_profile_versions;
CREATE TRIGGER trg_lock_tenant_profile_versions
    BEFORE UPDATE ON public.candidate_profile_versions
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_candidate_reassignment();

DROP TRIGGER IF EXISTS trg_lock_tenant_answer_dictionary ON public.answer_dictionary;
CREATE TRIGGER trg_lock_tenant_answer_dictionary
    BEFORE UPDATE ON public.answer_dictionary
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_candidate_reassignment();

DROP TRIGGER IF EXISTS trg_lock_tenant_resume_documents ON public.resume_documents;
CREATE TRIGGER trg_lock_tenant_resume_documents
    BEFORE UPDATE ON public.resume_documents
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_candidate_reassignment();

DROP TRIGGER IF EXISTS trg_lock_tenant_resume_doc_blocks ON public.resume_document_blocks;
CREATE TRIGGER trg_lock_tenant_resume_doc_blocks
    BEFORE UPDATE ON public.resume_document_blocks
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_candidate_reassignment();

DROP TRIGGER IF EXISTS trg_lock_tenant_applications ON public.applications;
CREATE TRIGGER trg_lock_tenant_applications
    BEFORE UPDATE ON public.applications
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_candidate_reassignment();

DROP TRIGGER IF EXISTS trg_lock_tenant_application_events ON public.application_events;
CREATE TRIGGER trg_lock_tenant_application_events
    BEFORE UPDATE ON public.application_events
    FOR EACH ROW EXECUTE FUNCTION private.app_prevent_candidate_reassignment();

-- ----------------------------------------------------------------------------
-- 3. Habilitar e Forçar RLS em TODAS as 20 tabelas do schema public
-- ----------------------------------------------------------------------------

ALTER TABLE public.organizations              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations              FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.profiles                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles                   FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships   FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.candidates                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidates                 FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.candidate_access           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_access           FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.profile_blocks             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_blocks             FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.candidate_profile_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_profile_versions FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.answer_dictionary          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answer_dictionary          FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.resume_documents           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_documents           FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.resume_document_blocks     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_document_blocks     FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.job_postings               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_postings               FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.applications               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications               FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.application_events         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_events         FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.platform_field_mappings    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_field_mappings    FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.audit_events               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events               FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.consent_records            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records            FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs            FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs              FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans         FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.organization_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_subscriptions FORCE  ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. Políticas Explícitas por Operação (SELECT / INSERT / UPDATE / DELETE)
-- ----------------------------------------------------------------------------

-- 4.1. organizations
CREATE POLICY organizations_select ON public.organizations
    FOR SELECT TO authenticated
    USING (private.app_is_org_member(id));

CREATE POLICY organizations_insert ON public.organizations
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT auth.uid()) IS NOT NULL);

CREATE POLICY organizations_update ON public.organizations
    FOR UPDATE TO authenticated
    USING (private.app_is_org_admin(id))
    WITH CHECK (private.app_is_org_admin(id));

CREATE POLICY organizations_delete ON public.organizations
    FOR DELETE TO authenticated
    USING (private.app_is_org_admin(id));

-- 4.2. profiles
CREATE POLICY profiles_select ON public.profiles
    FOR SELECT TO authenticated
    USING (id = (SELECT auth.uid()));

CREATE POLICY profiles_insert ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY profiles_update ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = (SELECT auth.uid()))
    WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY profiles_delete ON public.profiles
    FOR DELETE TO authenticated
    USING (id = (SELECT auth.uid()));

-- 4.3. organization_memberships
CREATE POLICY memberships_select ON public.organization_memberships
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()) OR private.app_is_org_admin(org_id));

CREATE POLICY memberships_insert ON public.organization_memberships
    FOR INSERT TO authenticated
    WITH CHECK (private.app_is_org_admin(org_id));

CREATE POLICY memberships_update ON public.organization_memberships
    FOR UPDATE TO authenticated
    USING (private.app_is_org_admin(org_id))
    WITH CHECK (private.app_is_org_admin(org_id));

CREATE POLICY memberships_delete ON public.organization_memberships
    FOR DELETE TO authenticated
    USING (private.app_is_org_admin(org_id));

-- 4.4. candidates
CREATE POLICY candidates_select ON public.candidates
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, id, 'read'));

CREATE POLICY candidates_insert ON public.candidates
    FOR INSERT TO authenticated
    WITH CHECK (
        private.app_is_org_admin(org_id)
        OR (user_id = (SELECT auth.uid()) AND private.app_is_org_member(org_id))
    );

CREATE POLICY candidates_update ON public.candidates
    FOR UPDATE TO authenticated
    USING (private.app_can_access_candidate(org_id, id, 'write'))
    WITH CHECK (
        private.app_can_access_candidate(org_id, id, 'write')
        AND (user_id = (SELECT auth.uid()) OR private.app_is_org_admin(org_id) OR user_id IS NULL)
    );

CREATE POLICY candidates_delete ON public.candidates
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()) OR private.app_is_org_admin(org_id));

-- 4.5. candidate_access
CREATE POLICY candidate_access_select ON public.candidate_access
    FOR SELECT TO authenticated
    USING (member_user_id = (SELECT auth.uid()) OR private.app_is_org_admin(org_id));

CREATE POLICY candidate_access_insert ON public.candidate_access
    FOR INSERT TO authenticated
    WITH CHECK (private.app_is_org_admin(org_id));

CREATE POLICY candidate_access_update ON public.candidate_access
    FOR UPDATE TO authenticated
    USING (private.app_is_org_admin(org_id))
    WITH CHECK (private.app_is_org_admin(org_id));

CREATE POLICY candidate_access_delete ON public.candidate_access
    FOR DELETE TO authenticated
    USING (private.app_is_org_admin(org_id));

-- 4.6. profile_blocks
CREATE POLICY profile_blocks_select ON public.profile_blocks
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'read'));

CREATE POLICY profile_blocks_insert ON public.profile_blocks
    FOR INSERT TO authenticated
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY profile_blocks_update ON public.profile_blocks
    FOR UPDATE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'))
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY profile_blocks_delete ON public.profile_blocks
    FOR DELETE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'));

-- 4.7. candidate_profile_versions
CREATE POLICY profile_versions_select ON public.candidate_profile_versions
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'read'));

CREATE POLICY profile_versions_insert ON public.candidate_profile_versions
    FOR INSERT TO authenticated
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY profile_versions_update ON public.candidate_profile_versions
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY profile_versions_delete ON public.candidate_profile_versions
    FOR DELETE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'manage'));

-- 4.8. answer_dictionary
CREATE POLICY answer_dict_select ON public.answer_dictionary
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'read'));

CREATE POLICY answer_dict_insert ON public.answer_dictionary
    FOR INSERT TO authenticated
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY answer_dict_update ON public.answer_dictionary
    FOR UPDATE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'))
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY answer_dict_delete ON public.answer_dictionary
    FOR DELETE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'));

-- 4.9. resume_documents
CREATE POLICY resume_docs_select ON public.resume_documents
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'read'));

CREATE POLICY resume_docs_insert ON public.resume_documents
    FOR INSERT TO authenticated
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY resume_docs_update ON public.resume_documents
    FOR UPDATE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'))
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY resume_docs_delete ON public.resume_documents
    FOR DELETE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'));

-- 4.10. resume_document_blocks
CREATE POLICY resume_doc_blocks_select ON public.resume_document_blocks
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'read'));

CREATE POLICY resume_doc_blocks_insert ON public.resume_document_blocks
    FOR INSERT TO authenticated
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY resume_doc_blocks_update ON public.resume_document_blocks
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY resume_doc_blocks_delete ON public.resume_document_blocks
    FOR DELETE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'));

-- 4.11. applications
CREATE POLICY applications_select ON public.applications
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'read'));

CREATE POLICY applications_insert ON public.applications
    FOR INSERT TO authenticated
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY applications_update ON public.applications
    FOR UPDATE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'))
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY applications_delete ON public.applications
    FOR DELETE TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'write'));

-- 4.12. application_events
CREATE POLICY app_events_select ON public.application_events
    FOR SELECT TO authenticated
    USING (private.app_can_access_candidate(org_id, candidate_id, 'read'));

CREATE POLICY app_events_insert ON public.application_events
    FOR INSERT TO authenticated
    WITH CHECK (private.app_can_access_candidate(org_id, candidate_id, 'write'));

CREATE POLICY app_events_update ON public.application_events
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY app_events_delete ON public.application_events
    FOR DELETE TO authenticated
    USING (private.app_is_org_admin(org_id));

-- 4.13. job_postings
CREATE POLICY job_postings_select ON public.job_postings
    FOR SELECT TO authenticated
    USING (TRUE);

CREATE POLICY job_postings_insert ON public.job_postings
    FOR INSERT TO authenticated
    WITH CHECK (platform = 'manual');

CREATE POLICY job_postings_update ON public.job_postings
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY job_postings_delete ON public.job_postings
    FOR DELETE TO authenticated
    USING (FALSE);

-- 4.14. platform_field_mappings
CREATE POLICY field_mappings_select ON public.platform_field_mappings
    FOR SELECT TO authenticated
    USING (approval_status = 'approved');

CREATE POLICY field_mappings_insert ON public.platform_field_mappings
    FOR INSERT TO authenticated
    WITH CHECK (FALSE);

CREATE POLICY field_mappings_update ON public.platform_field_mappings
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY field_mappings_delete ON public.platform_field_mappings
    FOR DELETE TO authenticated
    USING (FALSE);

-- 4.15. audit_events
CREATE POLICY audit_events_select ON public.audit_events
    FOR SELECT TO authenticated
    USING (private.app_is_org_admin(org_id));

CREATE POLICY audit_events_insert ON public.audit_events
    FOR INSERT TO authenticated
    WITH CHECK (private.app_is_org_member(org_id) AND actor_user_id = (SELECT auth.uid()));

CREATE POLICY audit_events_update ON public.audit_events
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY audit_events_delete ON public.audit_events
    FOR DELETE TO authenticated
    USING (FALSE);

-- 4.16. consent_records
CREATE POLICY consent_records_select ON public.consent_records
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()) OR private.app_is_org_admin(org_id));

CREATE POLICY consent_records_insert ON public.consent_records
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()) AND private.app_is_org_member(org_id));

CREATE POLICY consent_records_update ON public.consent_records
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY consent_records_delete ON public.consent_records
    FOR DELETE TO authenticated
    USING (FALSE);

-- 4.17. processing_jobs
CREATE POLICY proc_jobs_select ON public.processing_jobs
    FOR SELECT TO authenticated
    USING (private.app_is_org_member(org_id));

CREATE POLICY proc_jobs_insert ON public.processing_jobs
    FOR INSERT TO authenticated
    WITH CHECK (private.app_is_org_member(org_id) AND requested_by_user_id = (SELECT auth.uid()));

CREATE POLICY proc_jobs_update ON public.processing_jobs
    FOR UPDATE TO authenticated
    USING (private.app_is_org_admin(org_id))
    WITH CHECK (private.app_is_org_admin(org_id));

CREATE POLICY proc_jobs_delete ON public.processing_jobs
    FOR DELETE TO authenticated
    USING (private.app_is_org_admin(org_id));

-- 4.18. ai_usage_logs
CREATE POLICY ai_usage_select ON public.ai_usage_logs
    FOR SELECT TO authenticated
    USING (private.app_is_org_admin(org_id));

CREATE POLICY ai_usage_insert ON public.ai_usage_logs
    FOR INSERT TO authenticated
    WITH CHECK (FALSE);

CREATE POLICY ai_usage_update ON public.ai_usage_logs
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY ai_usage_delete ON public.ai_usage_logs
    FOR DELETE TO authenticated
    USING (FALSE);

-- 4.19. subscription_plans & organization_subscriptions
CREATE POLICY plans_select ON public.subscription_plans
    FOR SELECT TO authenticated
    USING (is_active = TRUE);

CREATE POLICY plans_insert ON public.subscription_plans
    FOR INSERT TO authenticated
    WITH CHECK (FALSE);

CREATE POLICY plans_update ON public.subscription_plans
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY plans_delete ON public.subscription_plans
    FOR DELETE TO authenticated
    USING (FALSE);

CREATE POLICY org_subs_select ON public.organization_subscriptions
    FOR SELECT TO authenticated
    USING (private.app_is_org_member(org_id));

CREATE POLICY org_subs_insert ON public.organization_subscriptions
    FOR INSERT TO authenticated
    WITH CHECK (FALSE);

CREATE POLICY org_subs_update ON public.organization_subscriptions
    FOR UPDATE TO authenticated
    USING (FALSE)
    WITH CHECK (FALSE);

CREATE POLICY org_subs_delete ON public.organization_subscriptions
    FOR DELETE TO authenticated
    USING (FALSE);

-- ----------------------------------------------------------------------------
-- 5. Storage Privado para Currículos (`resumes`) com RLS por caminho
-- Convenção obrigatória: `<org_id>/<candidate_id>/<arquivo>.pdf`
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'resumes',
    'resumes',
    FALSE,
    10485760,
    ARRAY['application/pdf', 'text/html']
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS resumes_storage_select ON storage.objects;
CREATE POLICY resumes_storage_select ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'resumes'
        AND array_length(storage.foldername(name), 1) >= 2
        AND private.app_can_access_candidate(
            (storage.foldername(name))[1]::uuid,
            (storage.foldername(name))[2]::uuid,
            'read'
        )
    );

DROP POLICY IF EXISTS resumes_storage_insert ON storage.objects;
CREATE POLICY resumes_storage_insert ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'resumes'
        AND array_length(storage.foldername(name), 1) >= 2
        AND private.app_can_access_candidate(
            (storage.foldername(name))[1]::uuid,
            (storage.foldername(name))[2]::uuid,
            'write'
        )
    );

DROP POLICY IF EXISTS resumes_storage_update ON storage.objects;
CREATE POLICY resumes_storage_update ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id = 'resumes'
        AND array_length(storage.foldername(name), 1) >= 2
        AND private.app_can_access_candidate(
            (storage.foldername(name))[1]::uuid,
            (storage.foldername(name))[2]::uuid,
            'write'
        )
    )
    WITH CHECK (
        bucket_id = 'resumes'
        AND array_length(storage.foldername(name), 1) >= 2
        AND private.app_can_access_candidate(
            (storage.foldername(name))[1]::uuid,
            (storage.foldername(name))[2]::uuid,
            'write'
        )
    );

DROP POLICY IF EXISTS resumes_storage_delete ON storage.objects;
CREATE POLICY resumes_storage_delete ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'resumes'
        AND array_length(storage.foldername(name), 1) >= 2
        AND private.app_can_access_candidate(
            (storage.foldername(name))[1]::uuid,
            (storage.foldername(name))[2]::uuid,
            'write'
        )
    );
