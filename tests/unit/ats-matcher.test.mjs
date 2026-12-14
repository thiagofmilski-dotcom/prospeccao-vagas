import test from "node:test";
import assert from "node:assert/strict";
import {
  SCORING_VERSION,
  SCORING_DISCLAIMER,
  loadTaxonomy,
  normalizeText,
  checkExclusions,
  matchAndBuildProfile
} from "../../packages/engine/ats-matcher.mjs";
import {
  EXPERIENCED_PROFILE,
  OPERATIONAL_PROFILE,
  FIRST_JOB_PROFILE
} from "../fixtures/profiles.mjs";

test("normalizeText remove acentos, pontuação e normaliza espaços", () => {
  assert.equal(normalizeText("  Logística & Operações — NF-e / WMS! "), "logistica operacoes nf-e / wms");
});

test("matchAndBuildProfile retorna 3 indicadores independentes com critérios, fatores, gaps, versão e aviso LGPD", () => {
  const taxonomy = loadTaxonomy();
  const desc = `
    Buscamos Supervisor de Logística em Curitiba (Presencial) para liderança de equipe operacional,
    recebimento, expedição, controle de estoque, inventário, melhoria contínua (Lean/PDCA),
    Power BI, Excel Avançado, ERP/WMS e SAP. Requisitos: Ensino Superior Completo, CNH B e Espanhol Avançado.
  `;

  const res = matchAndBuildProfile(EXPERIENCED_PROFILE, "Supervisor de Logística", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "Curitiba - PR" }
  });

  assert.equal(res.scoringVersion, SCORING_VERSION);
  assert.equal(res.disclaimer, SCORING_DISCLAIMER);
  assert.match(res.disclaimer, /não representa probabilidade de contratação/i);
  assert.match(res.disclaimer, /LGPD/i);

  const { professionalCompatibility, requirementsCompatibility, documentQuality } = res.indicators;
  for (const ind of [professionalCompatibility, requirementsCompatibility, documentQuality]) {
    assert.equal(typeof ind.score, "number");
    assert.ok(ind.score >= 0 && ind.score <= 100, `Score fora do intervalo: ${ind.score}`);
    assert.equal(ind.version, SCORING_VERSION);
    assert.ok(Array.isArray(ind.criteria) && ind.criteria.length > 0);
    assert.ok(Array.isArray(ind.positiveFactors));
    assert.ok(Array.isArray(ind.gaps));
  }

  // Perfil experiente atende bem competências de domínio e requisitos
  assert.ok(professionalCompatibility.score >= 85);
  assert.ok(requirementsCompatibility.score >= 80);
  assert.ok(documentQuality.score >= 90);

  // Retrocompatibilidade: atsScore preservado e dedup de bullets por grupo funcional
  assert.equal(typeof res.atsScore, "number");
  const expBullets = res.cvData.experiencias[0].bullets;
  const groups = expBullets.map((b) => b.grupo).filter(Boolean);
  assert.equal(new Set(groups).size, groups.length, "Não deve selecionar dois bullets do mesmo grupo semântico");
});

test("requirementsCompatibility detecta lacunas de requisitos objetivos sem distorcer compatibilidade profissional", () => {
  const taxonomy = loadTaxonomy();
  const desc = `
    Supervisor de Logística para gestão de estoque, recebimento, expedição e melhoria contínua.
    Requisitos obrigatórios: SQL, MicroStrategy, Salesforce e Inglês Avançado.
  `;

  const res = matchAndBuildProfile(EXPERIENCED_PROFILE, "Supervisor de Logística", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "Manaus - AM" }
  });

  // Domínio logístico alto, mas requisitos (SQL, MicroStrategy, Salesforce, Manaus) têm lacunas claras
  assert.ok(res.indicators.professionalCompatibility.score >= 80);
  assert.ok(res.indicators.requirementsCompatibility.score < res.indicators.professionalCompatibility.score);
  assert.ok(res.indicators.requirementsCompatibility.gaps.some((g) => g.includes("sql")));
  assert.ok(res.indicators.requirementsCompatibility.gaps.some((g) => g.includes("Manaus")));
});

test("checkExclusions respeita termos eliminatórios definidos pelo candidato experiente", () => {
  const hits = checkExclusions(EXPERIENCED_PROFILE, "Estágio em Logística", "Apoio em estoque");
  assert.deepEqual(hits, ["estágio"]);
});

test("Primeiro Emprego gera currículo sem experiência formal, sem penalização automática e sem inventar dados", () => {
  const taxonomy = loadTaxonomy();
  const desc = `
    Vaga de Estágio em Logística em Curitiba (Presencial).
    Atividades: apoio em controle de estoque, organização de processos, recebimento e planilhas em Excel.
    Requisitos: cursando graduação ou tecnólogo em Logística ou Administração e facilidade para trabalho em equipe.
  `;

  const res = matchAndBuildProfile(FIRST_JOB_PROFILE, "Estágio em Logística", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "Curitiba - PR" }
  });

  assert.equal(res.journeyType, "first_job");
  assert.equal(res.disqualified, false, "Estágio não deve ser bloqueado para perfil Primeiro Emprego");
  assert.deepEqual(res.cvData.experiencias, [], "Nunca deve inventar experiências profissionais");
  assert.equal(res.cvData.cursos.length, 2);
  assert.equal(res.cvData.projetos.length, 1);
  assert.equal(res.cvData.atividades_extracurriculares.length, 1);

  // Não penaliza automaticamente ausência de experiência formal
  assert.ok(res.indicators.professionalCompatibility.score >= 70, `Prof esperado >= 70, obteve ${res.indicators.professionalCompatibility.score}`);
  assert.ok(res.indicators.documentQuality.score >= 90, `Doc esperado >= 90, obteve ${res.indicators.documentQuality.score}`);
  assert.ok(
    res.indicators.professionalCompatibility.positiveFactors.some((f) => /sem penalização/i.test(f)),
    "Critério transparente de Primeiro Emprego deve aparecer nos fatores positivos"
  );
});

test("Perfil Operacional gera currículo objetivo sem exigir headlines ou blocos_resumo complexos", () => {
  const taxonomy = loadTaxonomy();
  const desc = "Operador Logístico em São José dos Pinhais para recebimento, conferência de notas fiscais, controle de estoque e separação.";

  const res = matchAndBuildProfile(OPERATIONAL_PROFILE, "Operador Logístico", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "São José dos Pinhais - PR" }
  });

  assert.equal(res.journeyType, "operational");
  assert.equal(res.disqualified, false);
  assert.ok(res.indicators.professionalCompatibility.score >= 80);
  assert.ok(res.indicators.documentQuality.score >= 90);
  assert.equal(res.cvData.experiencias.length, 1);
});
