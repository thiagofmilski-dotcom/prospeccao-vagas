import test from "node:test";
import assert from "node:assert/strict";
import { buildLinkedInAudit, DEFAULT_AUDIT_MESSAGES } from "../../packages/engine/linkedin-audit.mjs";
import { loadTaxonomy } from "../../packages/engine/ats-matcher.mjs";
import { EXPERIENCED_PROFILE, FIRST_JOB_PROFILE } from "../fixtures/profiles.mjs";

const SAMPLE_JOBS = [
  { role: "Supervisor de Logística", description: "Gestão de estoque, WMS, Power BI, Lean, PDCA e SQL." },
  { role: "Coordenador Operacional", description: "Liderança de equipes, transportes, roteirização, Power BI e SQL." },
  { role: "Líder de Logística", description: "Recebimento, expedição, notas fiscais, inventário e Power BI." }
];

test("buildLinkedInAudit calcula frequência real e não contém textos hardcoded do piloto", () => {
  const taxonomy = loadTaxonomy();
  const audit = buildLinkedInAudit(EXPERIENCED_PROFILE, SAMPLE_JOBS, taxonomy);

  assert.equal(audit.analyzedJobs, 3);
  assert.equal(audit.tokensUsed, 0);
  assert.equal(audit.sheetRows.length, 5);

  const serialized = JSON.stringify(audit.sheetRows);
  for (const forbiddenHardcode of ["Atacadão", "Block Ultra", "Ponta Grossa", "-50% perdas", "Thiago", "~100"]) {
    assert.ok(!serialized.includes(forbiddenHardcode), `Texto hardcoded vazou na auditoria: ${forbiddenHardcode}`);
  }

  // Deve refletir dinamicamente a empresa e regiões do perfil fictício
  assert.ok(serialized.includes("Distribuidora Alfa Exemplo"));
  assert.ok(serialized.includes("Pinhais"));

  // Power BI aparece em 100% das 3 vagas; SQL aparece em 67% e é gap no EXPERIENCED_PROFILE
  const pbi = audit.topTerms.find((t) => t.term === "power bi");
  assert.equal(pbi.pct, 100);
  assert.equal(pbi.inProfile, true);

  const sqlGap = audit.gaps.find((g) => g.term === "sql");
  assert.ok(sqlGap, "SQL deveria ser identificado como gap");
  assert.equal(sqlGap.pct, 67);
});

test("buildLinkedInAudit suporta Primeiro Emprego e mensagens configuráveis", () => {
  const taxonomy = loadTaxonomy();
  const audit = buildLinkedInAudit(FIRST_JOB_PROFILE, SAMPLE_JOBS, {
    taxonomy,
    messages: { sectionHeadline: "Headline Customizada" }
  });

  assert.equal(audit.sheetRows[0][0], "Headline Customizada");
  assert.equal(audit.sheetRows[2][0], DEFAULT_AUDIT_MESSAGES.noExperiencesConfigured);
  assert.ok(audit.sheetRows[2][1].includes("2 curso(s)"));
});
