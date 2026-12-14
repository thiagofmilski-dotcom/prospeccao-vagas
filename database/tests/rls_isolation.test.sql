-- ============================================================================
-- Bateria de Testes Negativos e Positivos de Isolamento RLS (Fase 1)
-- Spec v1.0 (§9.7 e §15.3)
--
-- Executa dentro de uma transação isolada (`BEGIN ... ROLLBACK;`) para NÃO
-- deixar nenhum dado de teste no banco após a validação.
-- Se QUALQUER vazamento ou quebra de isolamento ocorrer, dispara RAISE EXCEPTION.
-- ============================================================================

BEGIN;

-- ============================================================================
-- SETUP DE FIXTURES (executado como superuser / postgres antes de simular JWT)
-- ============================================================================
DO $$
DECLARE
    v_org_a         UUID := '11111111-1111-1111-1111-111111111111';
    v_org_b         UUID := '22222222-2222-2222-2222-222222222222';
    v_owner_a       UUID := 'aaaa0001-0000-0000-0000-000000000001';
    v_consult_a     UUID := 'aaaa0002-0000-0000-0000-000000000002'; -- consultor com acesso READ ao Cand A1
    v_consult_a_no  UUID := 'aaaa0003-0000-0000-0000-000000000003'; -- consultor da Org A SEM acesso ao Cand A1
    v_cand_a1_user  UUID := 'aaaa0004-0000-0000-0000-000000000004'; -- usuário titular do Cand A1
    v_owner_b       UUID := 'bbbb0001-0000-0000-0000-000000000001';
    v_cand_b1_user  UUID := 'bbbb0004-0000-0000-0000-000000000004'; -- usuário titular do Cand B1

    v_cand_a1       UUID := 'cccc0001-0000-0000-0000-000000000001';
    v_cand_b1       UUID := 'cccc0002-0000-0000-0000-000000000002';
    v_block_a1      UUID := 'dddd0001-0000-0000-0000-000000000001';
    v_block_b1      UUID := 'dddd0002-0000-0000-0000-000000000002';
    v_resume_a1     UUID := 'eeee0001-0000-0000-0000-000000000001';
    v_resume_b1     UUID := 'eeee0002-0000-0000-0000-000000000002';
    v_job_1         UUID := 'ffff0001-0000-0000-0000-000000000001';
    v_app_a1        UUID := '99990001-0000-0000-0000-000000000001';
BEGIN
    -- Cria usuários fictícios em auth.users (dispara trigger que cria public.profiles)
    INSERT INTO auth.users (id, email, aud, role, encrypted_password, email_confirmed_at, created_at, updated_at)
    VALUES
        (v_owner_a,      'owner.a@rls.test',      'authenticated', 'authenticated', 'x', NOW(), NOW(), NOW()),
        (v_consult_a,    'consult.a@rls.test',    'authenticated', 'authenticated', 'x', NOW(), NOW(), NOW()),
        (v_consult_a_no, 'consult.a2@rls.test',   'authenticated', 'authenticated', 'x', NOW(), NOW(), NOW()),
        (v_cand_a1_user, 'cand.a1@rls.test',      'authenticated', 'authenticated', 'x', NOW(), NOW(), NOW()),
        (v_owner_b,      'owner.b@rls.test',      'authenticated', 'authenticated', 'x', NOW(), NOW(), NOW()),
        (v_cand_b1_user, 'cand.b1@rls.test',      'authenticated', 'authenticated', 'x', NOW(), NOW(), NOW());

    INSERT INTO public.organizations (id, name, slug, plan_type, max_candidates)
    VALUES
        (v_org_a, 'Consultoria Alfa Teste', 'alfa-rls-test', 'agency_b2b', 50),
        (v_org_b, 'Consultoria Beta Teste', 'beta-rls-test', 'agency_b2b', 50);

    INSERT INTO public.organization_memberships (org_id, user_id, role, status)
    VALUES
        (v_org_a, v_owner_a,      'owner',      'active'),
        (v_org_a, v_consult_a,    'consultant', 'active'),
        (v_org_a, v_consult_a_no, 'consultant', 'active'),
        (v_org_a, v_cand_a1_user, 'candidate',  'active'),
        (v_org_b, v_owner_b,      'owner',      'active'),
        (v_org_b, v_cand_b1_user, 'candidate',  'active');

    INSERT INTO public.candidates (id, org_id, user_id, journey_type, full_name, email)
    VALUES
        (v_cand_a1, v_org_a, v_cand_a1_user, 'specialist_manager', 'Candidato Alfa Um', 'cand.a1@rls.test'),
        (v_cand_b1, v_org_b, v_cand_b1_user, 'first_job',          'Candidato Beta Um', 'cand.b1@rls.test');

    -- Concede apenas READ ao consultor A sobre o Candidato A1
    INSERT INTO public.candidate_access (org_id, candidate_id, member_user_id, access_level, granted_by)
    VALUES (v_org_a, v_cand_a1, v_consult_a, 'read', v_owner_a);

    INSERT INTO public.profile_blocks (id, org_id, candidate_id, section, content)
    VALUES
        (v_block_a1, v_org_a, v_cand_a1, 'summary', 'Resumo confidencial do Candidato A1'),
        (v_block_b1, v_org_b, v_cand_b1, 'summary', 'Resumo confidencial do Candidato B1');

    INSERT INTO public.resume_documents (id, org_id, candidate_id, template_id, storage_path)
    VALUES
        (v_resume_a1, v_org_a, v_cand_a1, 'executivo',        v_org_a || '/' || v_cand_a1 || '/cv-a1.pdf'),
        (v_resume_b1, v_org_b, v_cand_b1, 'primeiro-emprego', v_org_b || '/' || v_cand_b1 || '/cv-b1.pdf');

    INSERT INTO public.job_postings (id, platform, external_id, url, normalized_url, company_name, title, description_raw)
    VALUES (v_job_1, 'manual', 'rls-job-1', 'https://exemplo.test/vaga/1', 'https://exemplo.test/vaga/1', 'Empresa X', 'Supervisor', 'Vaga teste');

    INSERT INTO public.applications (id, org_id, candidate_id, job_id, resume_document_id, professional_compatibility_score)
    VALUES (v_app_a1, v_org_a, v_cand_a1, v_job_1, v_resume_a1, 90);

    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES
        ('resumes', v_org_a || '/' || v_cand_a1 || '/cv-a1.pdf', v_cand_a1_user),
        ('resumes', v_org_b || '/' || v_cand_b1 || '/cv-b1.pdf', v_cand_b1_user);
END $$;

-- ============================================================================
-- EXECUÇÃO DOS 7 TESTES DE ISOLAMENTO COMO ROLE `authenticated`
-- ============================================================================

SET LOCAL ROLE authenticated;

-- TESTE 1 (NEGATIVO - IDOR): Candidato A1 tenta ler Candidato B1 e Currículo B1 pelo UUID direto
DO $$
DECLARE
    v_count INT;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0004-0000-0000-0000-000000000004', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0004-0000-0000-0000-000000000004","role":"authenticated"}', TRUE);

    SELECT COUNT(*) INTO v_count FROM public.candidates WHERE id = 'cccc0002-0000-0000-0000-000000000002';
    IF v_count <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 1: Candidato A1 leu Candidato B1 via UUID direto!';
    END IF;

    SELECT COUNT(*) INTO v_count FROM public.resume_documents WHERE id = 'eeee0002-0000-0000-0000-000000000002';
    IF v_count <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 1: Candidato A1 leu Currículo B1 via UUID direto!';
    END IF;

    SELECT COUNT(*) INTO v_count FROM public.profile_blocks WHERE id = 'dddd0002-0000-0000-0000-000000000002';
    IF v_count <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 1: Candidato A1 leu Bloco B1 via UUID direto!';
    END IF;
END $$;

-- TESTE 2 (NEGATIVO - CROSS-ORG): Owner e Consultor da Org A tentam ler dados da Org B
DO $$
DECLARE
    v_count INT;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0001-0000-0000-0000-000000000001', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0001-0000-0000-0000-000000000001","role":"authenticated"}', TRUE);

    SELECT COUNT(*) INTO v_count FROM public.candidates WHERE org_id = '22222222-2222-2222-2222-222222222222';
    IF v_count <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 2: Owner da Org A visualizou candidatos da Org B!';
    END IF;

    SELECT COUNT(*) INTO v_count FROM public.resume_documents WHERE org_id = '22222222-2222-2222-2222-222222222222';
    IF v_count <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 2: Owner da Org A visualizou currículos da Org B!';
    END IF;
END $$;

-- TESTE 3 (NEGATIVO - MENOR PRIVILÉGIO INTRA-ORG): Consultor A2 (sem candidate_access) tenta ver Candidato A1
DO $$
DECLARE
    v_count INT;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0003-0000-0000-0000-000000000003', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0003-0000-0000-0000-000000000003","role":"authenticated"}', TRUE);

    SELECT COUNT(*) INTO v_count FROM public.candidates WHERE id = 'cccc0001-0000-0000-0000-000000000001';
    IF v_count <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 3: Consultor sem candidate_access visualizou Candidato A1!';
    END IF;
END $$;

-- TESTE 4 (NEGATIVO - READ-ONLY): Consultor A (apenas READ) consegue LER, mas NÃO consegue EDITAR bloco/currículo de A1
DO $$
DECLARE
    v_count INT;
    v_updated INT;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0002-0000-0000-0000-000000000002', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0002-0000-0000-0000-000000000002","role":"authenticated"}', TRUE);

    SELECT COUNT(*) INTO v_count FROM public.profile_blocks WHERE id = 'dddd0001-0000-0000-0000-000000000001';
    IF v_count <> 1 THEN
        RAISE EXCEPTION 'FALHA TESTE 4: Consultor com READ deveria conseguir ler bloco A1!';
    END IF;

    UPDATE public.profile_blocks
    SET content = 'ALTERACAO INDEVIDA'
    WHERE id = 'dddd0001-0000-0000-0000-000000000001';
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 4: Consultor com acesso READ conseguiu editar bloco A1!';
    END IF;
END $$;

-- TESTE 5 (NEGATIVO - ANTI-SEQUESTRO ORG_ID): Candidato A1 tenta alterar seu próprio org_id para Org B
DO $$
DECLARE
    v_blocked BOOLEAN := FALSE;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0004-0000-0000-0000-000000000004', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0004-0000-0000-0000-000000000004","role":"authenticated"}', TRUE);

    BEGIN
        UPDATE public.candidates
        SET org_id = '22222222-2222-2222-2222-222222222222'
        WHERE id = 'cccc0001-0000-0000-0000-000000000001';
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA TESTE 5: Candidato A1 conseguiu alterar seu próprio org_id!';
    END IF;
END $$;

-- TESTE 6 (NEGATIVO - ANTI-SEQUESTRO CANDIDATURA): Candidato A1 tenta alterar candidate_id da candidatura para Cand B1
DO $$
DECLARE
    v_blocked BOOLEAN := FALSE;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0004-0000-0000-0000-000000000004', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0004-0000-0000-0000-000000000004","role":"authenticated"}', TRUE);

    BEGIN
        UPDATE public.applications
        SET candidate_id = 'cccc0002-0000-0000-0000-000000000002'
        WHERE id = '99990001-0000-0000-0000-000000000001';
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA TESTE 6: Candidato A1 conseguiu reatribuir candidate_id da candidatura!';
    END IF;
END $$;

-- TESTE 7 (POSITIVO): Candidato A1 consegue ler e atualizar legitimamente seu próprio bloco
DO $$
DECLARE
    v_updated INT;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0004-0000-0000-0000-000000000004', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0004-0000-0000-0000-000000000004","role":"authenticated"}', TRUE);

    UPDATE public.profile_blocks
    SET content = 'Resumo atualizado legitimamente pelo próprio titular'
    WHERE id = 'dddd0001-0000-0000-0000-000000000001';
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated <> 1 THEN
        RAISE EXCEPTION 'FALHA TESTE 7: Titular não conseguiu atualizar seu próprio bloco!';
    END IF;
END $$;

-- TESTE 8 (NEGATIVO - STORAGE IDOR): Candidato A1 lê seu próprio PDF, mas recebe 0 linhas ao tentar ler PDF de B1
DO $$
DECLARE
    v_own INT;
    v_other INT;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'aaaa0004-0000-0000-0000-000000000004', TRUE);
    PERFORM set_config('request.jwt.claims', '{"sub":"aaaa0004-0000-0000-0000-000000000004","role":"authenticated"}', TRUE);

    SELECT COUNT(*) INTO v_own FROM storage.objects
    WHERE bucket_id = 'resumes' AND name = '11111111-1111-1111-1111-111111111111/cccc0001-0000-0000-0000-000000000001/cv-a1.pdf';

    SELECT COUNT(*) INTO v_other FROM storage.objects
    WHERE bucket_id = 'resumes' AND name = '22222222-2222-2222-2222-222222222222/cccc0002-0000-0000-0000-000000000002/cv-b1.pdf';

    IF v_own <> 1 THEN RAISE EXCEPTION 'FALHA TESTE 8: Titular não leu seu próprio PDF no Storage!'; END IF;
    IF v_other <> 0 THEN RAISE EXCEPTION 'FALHA TESTE 8: Candidato A1 leu PDF de B1 no Storage!'; END IF;
END $$;

-- TESTE 9 (NEGATIVO - ANON): Role anon recebe 0 linhas e é bloqueada no schema private
RESET ROLE;
SET LOCAL ROLE anon;
DO $$
DECLARE
    v_c1 INT;
    v_c2 INT;
    v_denied BOOLEAN := FALSE;
BEGIN
    SELECT COUNT(*) INTO v_c1 FROM public.candidates;
    SELECT COUNT(*) INTO v_c2 FROM storage.objects WHERE bucket_id = 'resumes';
    IF v_c1 <> 0 OR v_c2 <> 0 THEN
        RAISE EXCEPTION 'FALHA TESTE 9: Role anon visualizou dados privados!';
    END IF;

    BEGIN
        PERFORM private.app_can_access_candidate('11111111-1111-1111-1111-111111111111', 'cccc0001-0000-0000-0000-000000000001', 'read');
    EXCEPTION WHEN insufficient_privilege THEN
        v_denied := TRUE;
    END;
    IF NOT v_denied THEN
        RAISE EXCEPTION 'FALHA TESTE 9: Role anon conseguiu executar funcao no schema private!';
    END IF;
END $$;

SELECT 'TODOS OS 9 TESTES DE ISOLAMENTO RLS, STORAGE E ANON PASSARAM COM SUCESSO!' AS resultado_auditoria_rls;

ROLLBACK;
