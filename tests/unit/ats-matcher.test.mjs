import test from "node:test";
import assert from "node:assert/strict";
import {
  SCORING_VERSION,
  SCORING_DISCLAIMER,
  loadTaxonomy,
  normalizeText,
  resolveJourneyType,
  checkExclusions,
  checkExclusionsDetailed,
  matchAndBuildProfile
} from "../../packages/engine/ats-matcher.mjs";
import {
  EXPERIENCED_PROFILE,
  OPERATIONAL_PROFILE,
  FIRST_JOB_PROFILE
} from "../fixtures/profiles.mjs";

const taxonomy = loadTaxonomy();

test("normalizeText remove acentos, pontuação e normaliza espaços", () => {
  assert.equal(normalizeText("  Logística & Operações — NF-e / WMS! "), "logistica operacoes nf-e / wms");
});

test("matchAndBuildProfile retorna 3 indicadores independentes, cobertura da análise, versão e aviso LGPD", () => {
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

  assert.equal(res.analysisCoverage.sufficiency, "high");
  assert.ok(res.analysisCoverage.extractedTermsCount >= 6);
  assert.deepEqual(res.analysisCoverage.evaluableIndicators.sort(), [
    "documentQuality",
    "professionalCompatibility",
    "requirementsCompatibility"
  ]);

  const { professionalCompatibility, requirementsCompatibility, documentQuality } = res.indicators;
  assert.ok(professionalCompatibility.score >= 85);
  assert.ok(requirementsCompatibility.score >= 80);
  assert.ok(documentQuality.score >= 90);
  assert.ok(requirementsCompatibility.breakdown.met.length > 0);

  // Retrocompatibilidade: atsScore preservado e dedup de bullets por grupo funcional
  assert.equal(typeof res.atsScore, "number");
  const expBullets = res.cvData.experiencias[0].bullets;
  const groups = expBullets.map((b) => b.grupo).filter(Boolean);
  assert.equal(new Set(groups).size, groups.length, "Não deve selecionar dois bullets do mesmo grupo semântico");
});

test("Obrigatório 1: Profissional experiente sem experiências cadastradas NÃO é classificado como Primeiro Emprego", () => {
  const experiencedWithoutList = {
    candidato_id: "CAND-EXP-INCOMPLETE",
    dados_pessoais: {
      nome_completo: "Roberto Silva Exemplo",
      titulo_profissional_base: "Supervisor de Logística Sênior",
      cidade_uf: "Curitiba – PR",
      telefone: "(41) 99999-1111",
      email: "roberto@exemplo.test"
    },
    objetivos_alvo: [
      { nome: "Supervisor de Logística", cargos_equivalentes: ["Coordenador de Operações"] }
    ],
    blocos_resumo: [
      { id: "R1", texto: "Profissional com 10 anos de experiência em logística, estoque e gestão de equipes.", tags: ["logística", "estoque"] }
    ],
    experiencias: [],
    formacao: [{ periodo: "2015 – 2019", titulo: "Administração", instituicao: "Faculdade Exemplo" }],
    competencias_grupos: [{ label: "Gestão", itens: [{ nome: "Estoque", tags: ["estoque"] }, { nome: "WMS", tags: ["wms"] }, { nome: "KPIs", tags: ["kpi"] }] }]
  };

  assert.notEqual(resolveJourneyType(experiencedWithoutList), "first_job");
  assert.equal(resolveJourneyType(experiencedWithoutList), "specialist_manager");

  // Perfil genérico completamente sem sinais nem experiências vira "unspecified", não "first_job"
  const genericIncomplete = {
    dados_pessoais: { nome_completo: "Pessoa Sem Jornada Definida" },
    experiencias: []
  };
  assert.equal(resolveJourneyType(genericIncomplete), "unspecified");
});

test("Obrigatório 2: Primeiro Emprego COM e SEM cursos e projetos (sem penalizar ausência de experiência e sem inventar dados)", () => {
  const desc = `
    Vaga de Estágio em Logística em Curitiba (Presencial).
    Atividades: apoio em controle de estoque, organização de processos e planilhas em Excel.
  `;

  // A) Com cursos e projetos
  const withEvidence = matchAndBuildProfile(FIRST_JOB_PROFILE, "Estágio em Logística", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "Curitiba - PR" }
  });
  assert.equal(withEvidence.journeyType, "first_job");
  assert.equal(withEvidence.disqualified, false);
  assert.deepEqual(withEvidence.cvData.experiencias, []);
  assert.equal(withEvidence.cvData.cursos.length, 2);
  assert.equal(withEvidence.cvData.projetos.length, 1);
  assert.equal(withEvidence.indicators.documentQuality.score, 100);

  // B) Sem cursos e sem projetos (apenas objetivo, escolaridade e competências confirmadas)
  const firstJobMinimal = structuredClone(FIRST_JOB_PROFILE);
  firstJobMinimal.cursos = [];
  firstJobMinimal.projetos = [];
  firstJobMinimal.atividades_extracurriculares = [];

  const withoutEvidence = matchAndBuildProfile(firstJobMinimal, "Estágio em Logística", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "Curitiba - PR" }
  });
  assert.equal(withoutEvidence.journeyType, "first_job");
  assert.deepEqual(withoutEvidence.cvData.experiencias, []);
  assert.deepEqual(withoutEvidence.cvData.cursos, []);
  assert.deepEqual(withoutEvidence.cvData.projetos, []);
  // Continua com nota documental saudável (90/100) sem penalizar duramente falta de experiência formal
  assert.ok(withoutEvidence.indicators.documentQuality.score >= 85);
  assert.ok(withoutEvidence.indicators.documentQuality.score < withEvidence.indicators.documentQuality.score);
});

test("Obrigatório 3: Qualidade documental de um currículo bem estruturado é 100% independente da vaga analisada", () => {
  const vagaLogistica = matchAndBuildProfile(
    EXPERIENCED_PROFILE,
    "Supervisor de Logística",
    "Gestão de estoque, recebimento, expedição, WMS, Power BI e Lean/PDCA.",
    taxonomy
  );
  const vagaSemRelacao = matchAndBuildProfile(
    EXPERIENCED_PROFILE,
    "Médico Veterinário",
    "Atendimento clínico de pequenos animais, cirurgias e vacinação.",
    taxonomy
  );
  const vagaVazia = matchAndBuildProfile(EXPERIENCED_PROFILE, "Oportunidade Geral", "", taxonomy);

  assert.equal(
    vagaLogistica.indicators.documentQuality.score,
    vagaSemRelacao.indicators.documentQuality.score,
    "Qualidade documental não pode mudar entre vagas diferentes"
  );
  assert.equal(
    vagaLogistica.indicators.documentQuality.score,
    vagaVazia.indicators.documentQuality.score,
    "Qualidade documental não pode mudar mesmo com descrição vazia"
  );
});

test("Obrigatório 4: Vaga sem requisitos identificáveis NÃO recebe 100 pontos e sinaliza dados insuficientes", () => {
  const res = matchAndBuildProfile(
    EXPERIENCED_PROFILE,
    "Profissional Multifuncional",
    "Procuramos alguém proativo para integrar nosso time em projetos variados.",
    taxonomy
  );

  assert.equal(res.indicators.requirementsCompatibility.score, null);
  assert.equal(res.indicators.requirementsCompatibility.status, "insufficient_data");
  assert.ok(res.indicators.requirementsCompatibility.breakdown.notEvaluable.length > 0);
  assert.equal(res.analysisCoverage.sufficiency, "insufficient");
  assert.ok(!res.analysisCoverage.evaluableIndicators.includes("requirementsCompatibility"));
});

test("Obrigatório 5: Requisito mencionado no perfil mas NÃO confirmado aparece em unconfirmed e não entra no CV", () => {
  const profileWithDraft = structuredClone(EXPERIENCED_PROFILE);
  profileWithDraft.competencias_grupos.push({
    label: "Sistemas em Revisão",
    itens: [
      { nome: "SQL Avançado", tags: ["sql"], confirmed: false },
      { nome: "Salesforce CRM", tags: ["salesforce"], confirmado: false }
    ]
  });

  const desc = "Supervisor de Logística. Requisitos obrigatórios: Power BI, SQL e Salesforce.";
  const res = matchAndBuildProfile(profileWithDraft, "Supervisor de Logística", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "Curitiba - PR" }
  });

  const req = res.indicators.requirementsCompatibility;
  assert.ok(req.breakdown.met.some((m) => m.includes("power bi")));
  assert.ok(req.breakdown.unconfirmed.some((u) => u.includes("sql")), "SQL não confirmado deve ir para breakdown.unconfirmed");
  assert.ok(req.breakdown.unconfirmed.some((u) => u.includes("salesforce")), "Salesforce não confirmado deve ir para breakdown.unconfirmed");
  assert.ok(req.score < 100, "Itens não confirmados não podem contar como requisitos atendidos");

  // Garante que itens não confirmados NÃO vazam para o cvData gerado
  const cvSerialized = JSON.stringify(res.cvData);
  assert.ok(!cvSerialized.includes("SQL Avançado"), "Item confirmed:false não pode aparecer no currículo gerado");
  assert.ok(!cvSerialized.includes("Salesforce CRM"), "Item confirmado:false não pode aparecer no currículo gerado");
});

test("Obrigatório 6: Exclusão encontrada na DESCRIÇÃO da vaga (mesmo quando não está no título)", () => {
  const descWithExclusion = "Vaga operacional em Curitiba. Esta oportunidade é exclusiva para programa de jovem aprendiz e estágio supervisionado.";

  const hits = checkExclusions(EXPERIENCED_PROFILE, "Apoio em Operações Logísticas", descWithExclusion);
  assert.ok(hits.includes("estágio"));
  assert.ok(hits.includes("jovem aprendiz"));

  const detailed = checkExclusionsDetailed(EXPERIENCED_PROFILE, "Apoio em Operações Logísticas", descWithExclusion);
  assert.ok(detailed.every((d) => d.foundIn === "description"));

  const res = matchAndBuildProfile(EXPERIENCED_PROFILE, "Apoio em Operações Logísticas", descWithExclusion, taxonomy);
  assert.equal(res.disqualified, true);
  assert.ok(res.indicators.requirementsCompatibility.breakdown.notFound.some((n) => n.includes("description")));
});

test("Seleção de blocos prioriza relevância real e evita preencher com bullets de relevância zero", () => {
  const profileWithFiller = structuredClone(EXPERIENCED_PROFILE);
  profileWithFiller.experiencias[0].max_bullets = 2;
  profileWithFiller.experiencias[0].bullets = [
    { id: "REL", tags: ["power bi", "pdca"], prioridade_base: 3, texto: "Criação de painéis em Power BI e melhoria contínua com PDCA." },
    { id: "IRREL", tags: ["jardinagem", "paisagismo"], prioridade_base: 5, texto: "Organização de eventos sociais e decoração de áreas comuns." }
  ];

  const res = matchAndBuildProfile(profileWithFiller, "Supervisor de Processos", "Vaga focada em Power BI e ciclos PDCA.", taxonomy);
  const chosenIds = res.cvData.experiencias[0].bullets.map((b) => b.id);
  assert.deepEqual(chosenIds, ["REL"], "Não deve incluir bullet irrelevante quando já existe bloco aderente");
});

test("Perfil Operacional gera currículo objetivo sem exigir headlines ou blocos_resumo complexos", () => {
  const desc = "Operador Logístico em São José dos Pinhais para recebimento, conferência de notas fiscais, controle de estoque e separação.";

  const res = matchAndBuildProfile(OPERATIONAL_PROFILE, "Operador Logístico", desc, {
    taxonomy,
    jobMeta: { model: "Presencial", location: "São José dos Pinhais - PR" }
  });

  assert.equal(res.journeyType, "operational");
  assert.equal(res.disqualified, false);
  assert.ok(res.indicators.professionalCompatibility.score >= 80);
  assert.ok(res.indicators.documentQuality.score >= 90);
});
