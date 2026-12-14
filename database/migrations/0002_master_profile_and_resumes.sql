-- ============================================================================
-- Migration 0002: Perfil Mestre Modular, Versionamento, Respostas e Currículos
-- Spec v1.0 (§5, §6, §9.5–§9.6)
-- ============================================================================

-- 1. Blocos do Perfil Mestre Modular
-- FKs compostas impedem:
--   (a) associar bloco a candidato de outra organização;
--   (b) associar `parent_block_id` pertencente a outro candidato!
CREATE TABLE IF NOT EXISTS public.profile_blocks (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id                  UUID NOT NULL,
    candidate_id            UUID NOT NULL,
    section                 TEXT NOT NULL CHECK (section IN (
                                'headline', 'summary', 'experience', 'subrole', 'bullet',
                                'skill', 'course', 'project', 'extracurricular', 'education', 'certification'
                            )),
    parent_block_id         UUID,
    context_title           TEXT,
    period_label            TEXT,
    content                 TEXT NOT NULL,
    skill_tags              TEXT[] NOT NULL DEFAULT '{}',
    semantic_group          TEXT,
    base_priority           SMALLINT NOT NULL DEFAULT 3 CHECK (base_priority BETWEEN 1 AND 5),
    origin                  TEXT NOT NULL DEFAULT 'user'
                            CHECK (origin IN ('user', 'import', 'ai_suggestion', 'consultant')),
    confirmed_by_candidate  BOOLEAN NOT NULL DEFAULT TRUE,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (candidate_id, id),
    CONSTRAINT fk_blocks_candidate
        FOREIGN KEY (org_id, candidate_id)
        REFERENCES public.candidates(org_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_blocks_parent_same_candidate
        FOREIGN KEY (candidate_id, parent_block_id)
        REFERENCES public.profile_blocks(candidate_id, id) ON DELETE CASCADE
);

CREATE TRIGGER trg_profile_blocks_updated_at
    BEFORE UPDATE ON public.profile_blocks
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 2. Histórico Versionado do Perfil Mestre (rastreabilidade e restauração)
CREATE TABLE IF NOT EXISTS public.candidate_profile_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL,
    candidate_id    UUID NOT NULL,
    version_number  INT NOT NULL CHECK (version_number >= 1),
    snapshot_json   JSONB NOT NULL,
    change_summary  TEXT,
    created_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (candidate_id, version_number),
    UNIQUE (org_id, candidate_id, id),
    CONSTRAINT fk_profile_versions_candidate
        FOREIGN KEY (org_id, candidate_id)
        REFERENCES public.candidates(org_id, id) ON DELETE CASCADE
);

-- 3. Dicionário de Respostas do Candidato (com tipagem, validade e confirmação obrigatória)
CREATE TABLE IF NOT EXISTS public.answer_dictionary (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id                  UUID NOT NULL,
    candidate_id            UUID NOT NULL,
    platform                TEXT NOT NULL DEFAULT 'all'
                            CHECK (platform IN ('all', 'linkedin', 'indeed', 'gupy', 'infojobs', 'other')),
    category                TEXT NOT NULL,
    answer_type             TEXT NOT NULL DEFAULT 'factual'
                            CHECK (answer_type IN ('factual', 'preference', 'sensitive')),
    question_patterns       TEXT[] NOT NULL DEFAULT '{}',
    answer_value            TEXT NOT NULL,
    requires_human_confirm  BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at              TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_answer_dict_candidate
        FOREIGN KEY (org_id, candidate_id)
        REFERENCES public.candidates(org_id, id) ON DELETE CASCADE
);

CREATE TRIGGER trg_answer_dictionary_updated_at
    BEFORE UPDATE ON public.answer_dictionary
    FOR EACH ROW EXECUTE FUNCTION public.app_set_updated_at();

-- 4. Documentos de Currículo Gerados (metadados + caminho no Storage privado)
CREATE TABLE IF NOT EXISTS public.resume_documents (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL,
    candidate_id        UUID NOT NULL,
    profile_version_id  UUID,
    template_id         TEXT NOT NULL DEFAULT 'executivo'
                        CHECK (template_id IN (
                            'executivo', 'moderno', 'compacto', 'operacional', 'primeiro-emprego', 'whitelabel'
                        )),
    renderer_version    TEXT NOT NULL DEFAULT '2.1.0',
    storage_bucket      TEXT NOT NULL DEFAULT 'resumes',
    storage_path        TEXT,
    sha256_hash         TEXT,
    created_by          UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, candidate_id, id),
    CONSTRAINT fk_resume_docs_candidate
        FOREIGN KEY (org_id, candidate_id)
        REFERENCES public.candidates(org_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_resume_docs_profile_version
        FOREIGN KEY (org_id, candidate_id, profile_version_id)
        REFERENCES public.candidate_profile_versions(org_id, candidate_id, id) ON DELETE SET NULL
);

-- 5. Rastreabilidade Exata dos Blocos Usados em Cada Currículo (substitui UUID[] sem FK)
CREATE TABLE IF NOT EXISTS public.resume_document_blocks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL,
    candidate_id        UUID NOT NULL,
    resume_document_id  UUID NOT NULL,
    profile_block_id    UUID,
    section             TEXT NOT NULL,
    display_order       INT NOT NULL DEFAULT 0,
    content_snapshot    TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rdb_resume
        FOREIGN KEY (org_id, candidate_id, resume_document_id)
        REFERENCES public.resume_documents(org_id, candidate_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_rdb_block_same_candidate
        FOREIGN KEY (candidate_id, profile_block_id)
        REFERENCES public.profile_blocks(candidate_id, id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_blocks_candidate_active ON public.profile_blocks(org_id, candidate_id, section) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_resume_docs_candidate ON public.resume_documents(org_id, candidate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rdb_resume ON public.resume_document_blocks(resume_document_id, display_order);
