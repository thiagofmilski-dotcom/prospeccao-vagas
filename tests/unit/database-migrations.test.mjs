import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.resolve(ROOT, "database/migrations");
const RLS_TEST_SQL = path.resolve(ROOT, "database/tests/rls_isolation.test.sql");
const SEED_SQL = path.resolve(ROOT, "database/seeds/0001_subscription_plans.sql");

const EXPECTED_MIGRATIONS = [
  "0001_core_auth_multitenancy.sql",
  "0002_master_profile_and_resumes.sql",
  "0003_jobs_applications_and_scoring.sql",
  "0004_governance_lgpd_async_billing.sql",
  "0005_rls_and_storage_policies.sql"
];

const ALL_PUBLIC_TABLES = [
  "organizations",
  "profiles",
  "organization_memberships",
  "candidates",
  "candidate_access",
  "profile_blocks",
  "candidate_profile_versions",
  "answer_dictionary",
  "resume_documents",
  "resume_document_blocks",
  "job_postings",
  "applications",
  "application_events",
  "platform_field_mappings",
  "audit_events",
  "consent_records",
  "processing_jobs",
  "ai_usage_logs",
  "subscription_plans",
  "organization_subscriptions"
];

test("Migrations 0001..0005 e seed existem na ordem correta", () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  assert.deepEqual(files, EXPECTED_MIGRATIONS);
  assert.ok(fs.existsSync(SEED_SQL), "Seed 0001_subscription_plans.sql deve existir");
  assert.ok(fs.existsSync(RLS_TEST_SQL), "Bateria database/tests/rls_isolation.test.sql deve existir");
});

test("Todas as 20 tabelas do schema public possuem ENABLE + FORCE ROW LEVEL SECURITY e políticas SELECT/INSERT/UPDATE/DELETE", () => {
  const rlsSql = fs.readFileSync(path.join(MIGRATIONS_DIR, "0005_rls_and_storage_policies.sql"), "utf-8");

  for (const table of ALL_PUBLIC_TABLES) {
    assert.match(
      rlsSql,
      new RegExp(`ALTER TABLE public\\.${table}\\s+ENABLE ROW LEVEL SECURITY;`),
      `Falta ENABLE ROW LEVEL SECURITY na tabela ${table}`
    );
    assert.match(
      rlsSql,
      new RegExp(`ALTER TABLE public\\.${table}\\s+FORCE\\s+ROW LEVEL SECURITY;`),
      `Falta FORCE ROW LEVEL SECURITY na tabela ${table}`
    );

    for (const op of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      assert.match(
        rlsSql,
        new RegExp(`ON public\\.${table}\\s+FOR ${op}\\b`),
        `Falta policy explícita FOR ${op} na tabela ${table}`
      );
    }
  }
});

test("Integridade referencial multi-tenant usa chaves estrangeiras compostas e triggers anti-sequestro", () => {
  const m1 = fs.readFileSync(path.join(MIGRATIONS_DIR, "0001_core_auth_multitenancy.sql"), "utf-8");
  const m2 = fs.readFileSync(path.join(MIGRATIONS_DIR, "0002_master_profile_and_resumes.sql"), "utf-8");
  const m3 = fs.readFileSync(path.join(MIGRATIONS_DIR, "0003_jobs_applications_and_scoring.sql"), "utf-8");
  const m5 = fs.readFileSync(path.join(MIGRATIONS_DIR, "0005_rls_and_storage_policies.sql"), "utf-8");

  // Vinculação direta ao Supabase Auth
  assert.match(m1, /REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
  // FKs compostas críticas
  assert.match(m1, /FOREIGN KEY \(org_id, candidate_id\)\s+REFERENCES public\.candidates\(org_id, id\)/);
  assert.match(m1, /FOREIGN KEY \(org_id, member_user_id\)\s+REFERENCES public\.organization_memberships\(org_id, user_id\)/);
  assert.match(m2, /FOREIGN KEY \(candidate_id, parent_block_id\)\s+REFERENCES public\.profile_blocks\(candidate_id, id\)/);
  assert.match(m2, /FOREIGN KEY \(org_id, candidate_id, resume_document_id\)\s+REFERENCES public\.resume_documents\(org_id, candidate_id, id\)/);
  assert.match(m3, /FOREIGN KEY \(org_id, candidate_id, resume_document_id\)\s+REFERENCES public\.resume_documents\(org_id, candidate_id, id\)/);

  // Funções SECURITY DEFINER isoladas no schema private com search_path travado e triggers anti-sequestro
  assert.match(m5, /CREATE SCHEMA IF NOT EXISTS private;/);
  assert.match(m5, /SET search_path = public, private, pg_temp/);
  assert.match(m5, /REVOKE ALL ON FUNCTION private\.app_can_access_candidate/);
  assert.match(m5, /app_prevent_org_id_change/);
  assert.match(m5, /app_prevent_candidate_reassignment/);

  // Storage privado (public = FALSE) com policies por <org_id>/<candidate_id>
  assert.match(m5, /'resumes',\s*'resumes',\s*FALSE/);
  assert.match(m5, /ON storage\.objects\s+FOR SELECT TO authenticated/);
});

test("Bateria SQL de isolamento RLS cobre testes negativos/positivos e executa com BEGIN...ROLLBACK", () => {
  const testSql = fs.readFileSync(RLS_TEST_SQL, "utf-8");
  assert.match(testSql, /^\s*BEGIN;/m);
  assert.match(testSql, /\bROLLBACK;\s*$/m);
  assert.match(testSql, /SET LOCAL ROLE authenticated;/);
  assert.match(testSql, /FALHA TESTE 1/);
  assert.match(testSql, /FALHA TESTE 2/);
  assert.match(testSql, /FALHA TESTE 3/);
  assert.match(testSql, /FALHA TESTE 4/);
  assert.match(testSql, /FALHA TESTE 5/);
  assert.match(testSql, /FALHA TESTE 6/);
  assert.match(testSql, /FALHA TESTE 7/);
});
