import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Motor Determinístico (Camada 1 — 0 tokens) de Compatibilidade em 3 Indicadores
 * e Seleção Modular de Currículo.
 *
 * Princípios (Spec v1.0):
 * - 3 indicadores independentes, transparentes e revisáveis (LGPD Art. 20).
 * - Nunca inventa experiências, resultados ou qualificações.
 * - Suporta nativamente perfis de Primeiro Emprego sem penalizar ausência de experiência formal.
 * - Preserva `atsScore` como alias retrocompatível para a CLI atual.
 */

export const SCORING_VERSION = "2.0.0";
export const SCORING_DISCLAIMER =
  "Estimativa de compatibilidade baseada em critérios textuais e estruturais; não representa probabilidade de contratação nem garantia de aprovação em ATS. Você pode revisar, corrigir e contestar qualquer informação do seu Perfil Mestre (LGPD Art. 20).";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_TAXONOMY_PATH = path.resolve(__dirname, "../../data/taxonomies/logistica.json");

// Termos canônicos classificados como requisitos objetivos (Indicador 2)
const REQUIREMENT_CANONICALS = new Set([
  "ensino superior / mba",
  "inglês avançado",
  "espanhol avançado",
  "cnh b",
  "sap",
  "erp / wms",
  "power bi",
  "excel avançado",
  "sql",
  "microstrategy",
  "salesforce"
]);

export function loadTaxonomy(taxonomyPath = DEFAULT_TAXONOMY_PATH) {
  const abs = path.resolve(taxonomyPath);
  const raw = JSON.parse(fs.readFileSync(abs, "utf-8"));
  return {
    nicheId: raw.niche_id || "default",
    name: raw.name || "Taxonomia Padrão",
    version: raw.version || "1.0.0",
    keywords: raw.keywords || []
  };
}

export function normalizeText(str = "") {
  return String(str)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s\-+/#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textContainsTerm(normalizedText, rawTerm) {
  const term = normalizeText(rawTerm);
  if (!term) return false;
  const rx = new RegExp(`(^|\\s|-)${escapeRegex(term)}($|\\s|-)`, "i");
  return rx.test(normalizedText);
}

/**
 * Infere a jornada do candidato preservando o campo explícito `journey_type`.
 */
export function resolveJourneyType(profile = {}) {
  if (profile.journey_type) return profile.journey_type;
  const hasExperiences = Array.isArray(profile.experiencias) && profile.experiencias.length > 0;
  return hasExperiences ? "specialist_manager" : "first_job";
}

/**
 * Verifica se a vaga contém termos eliminatórios definidos explicitamente pelo candidato.
 */
export function checkExclusions(profile, jobTitle, jobDescription = "") {
  const titleNorm = normalizeText(jobTitle);
  const objetivos = profile.objetivos_alvo || [];
  const excludedTerms = objetivos.flatMap((o) => o.palavras_chave_excluir || []);
  const hits = [];

  for (const term of excludedTerms) {
    if (textContainsTerm(titleNorm, term)) {
      hits.push(term);
    }
  }
  return [...new Set(hits)];
}

/**
 * Extrai termos canônicos presentes em uma descrição de vaga usando a taxonomia do nicho (0 tokens).
 */
export function extractJobKeywords(jobTitle, jobDescription, taxonomy = loadTaxonomy()) {
  const norm = normalizeText(`${jobTitle} ${jobDescription}`);
  const found = [];

  for (const entry of taxonomy.keywords) {
    const terms = [entry.canonical, ...(entry.aliases || [])];
    if (terms.some((t) => textContainsTerm(norm, t))) {
      found.push(entry);
    }
  }
  return found;
}

/**
 * Constrói texto consolidado apenas com informações reais e confirmadas do perfil.
 */
function buildConfirmedProfileCorpus(profile = {}) {
  const parts = [
    profile.objetivo || "",
    JSON.stringify(profile.dados_pessoais || {}),
    JSON.stringify(profile.headlines || []),
    JSON.stringify(profile.blocos_resumo || []),
    JSON.stringify(profile.experiencias || []),
    JSON.stringify(profile.formacao || []),
    JSON.stringify(profile.cursos || []),
    JSON.stringify(profile.projetos || []),
    JSON.stringify(profile.atividades_extracurriculares || []),
    JSON.stringify(profile.competencias_grupos || []),
    JSON.stringify(profile.competencias_comportamentais || [])
  ];
  return normalizeText(parts.join(" "));
}

/**
 * Pontua qualquer bloco modular (tags + texto) contra a vaga.
 */
function scoreBlock(block, normJobText, jobKeywordEntries) {
  let score = (block.prioridade_base || 3) * 0.5;
  const tags = block.tags || [];
  const normBlockText = normalizeText(block.texto || block.nome || block.descricao || "");

  for (const tag of tags) {
    if (textContainsTerm(normJobText, tag)) {
      score += 3;
    }
  }

  for (const entry of jobKeywordEntries) {
    const weight = entry.weight || 1.0;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    const hitInTags = tags.some((t) => aliases.some((a) => normalizeText(t).includes(normalizeText(a))));
    const hitInText = aliases.some((a) => textContainsTerm(normBlockText, a));
    if (hitInTags) score += 2.5 * weight;
    if (hitInText) score += 1.5 * weight;
  }

  return score;
}

function pickBestOption(options, normJobText, jobKeywordEntries) {
  if (!Array.isArray(options) || options.length === 0) return null;
  return [...options]
    .map((opt) => ({ opt, score: scoreBlock(opt, normJobText, jobKeywordEntries) }))
    .sort((a, b) => b.score - a.score)[0].opt;
}

function pickTopN(items, n, normJobText, jobKeywordEntries) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const ranked = [...items]
    .map((item) => ({ item, score: scoreBlock(item, normJobText, jobKeywordEntries) }))
    .sort((a, b) => b.score - a.score);

  const chosen = [];
  const usedGroups = new Set();

  for (const { item } of ranked) {
    if (chosen.length >= n) break;
    if (item.grupo && usedGroups.has(item.grupo)) continue;
    chosen.push(item);
    if (item.grupo) usedGroups.add(item.grupo);
  }
  return chosen;
}

/**
 * Indicador 1: Compatibilidade Profissional (0–100).
 * Avalia aderência de competências, área, experiências OU (para Primeiro Emprego)
 * formação, cursos, projetos e atividades extracurriculares sem penalizar falta de experiência formal.
 */
function computeProfessionalCompatibility({
  journeyType,
  profile,
  jobKeywordEntries,
  profileCorpus,
  jobTitle
}) {
  const domainEntries = jobKeywordEntries.filter((e) => !REQUIREMENT_CANONICALS.has(e.canonical));
  const evalEntries = domainEntries.length > 0 ? domainEntries : jobKeywordEntries;

  const positiveFactors = [];
  const gaps = [];
  let totalWeight = 0;
  let matchedWeight = 0;

  for (const entry of evalEntries) {
    const w = entry.weight || 1.0;
    totalWeight += w;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    if (aliases.some((a) => textContainsTerm(profileCorpus, a))) {
      matchedWeight += w;
      positiveFactors.push(`Competência confirmada no perfil: ${entry.canonical}`);
    } else {
      gaps.push(`Competência citada na vaga e ausente no perfil: ${entry.canonical}`);
    }
  }

  let score;
  if (totalWeight > 0) {
    score = Math.round((matchedWeight / totalWeight) * 100);
  } else {
    // Sem termos da taxonomia na descrição: verifica alinhamento por cargos-alvo declarados
    const targetRoles = (profile.objetivos_alvo || []).flatMap((o) => [o.nome, ...(o.cargos_equivalentes || [])]);
    const normTitle = normalizeText(jobTitle);
    const roleHit = targetRoles.some((r) => r && (normTitle.includes(normalizeText(r)) || normalizeText(r).includes(normTitle)));
    score = roleHit ? 80 : 60;
    if (roleHit) positiveFactors.push("Título da vaga alinhado aos objetivos profissionais informados");
    else gaps.push("Descrição curta ou sem termos mapeados na taxonomia atual; revise manualmente a aderência");
  }

  // Primeiro Emprego: valoriza cursos, projetos e atividades sem penalizar ausência de vínculo formal
  if (journeyType === "first_job") {
    const hasLearningEvidence =
      (profile.formacao || []).length > 0 ||
      (profile.cursos || []).length > 0 ||
      (profile.projetos || []).length > 0 ||
      (profile.atividades_extracurriculares || []).length > 0;
    if (hasLearningEvidence) {
      positiveFactors.push("Jornada Primeiro Emprego avaliada por formação, cursos, projetos e atividades (sem penalização por ausência de experiência formal)");
    }
  }

  const criteria = journeyType === "first_job"
    ? [
        "Interseção ponderada entre competências da vaga e formação, cursos, projetos, atividades e competências confirmadas",
        "Ausência de experiência profissional formal não gera penalização automática nesta jornada"
      ]
    : [
        "Interseção ponderada entre competências/atividades da vaga e blocos reais do Perfil Mestre",
        "Pesos definidos na taxonomia profissional versionada"
      ];

  return {
    name: "Compatibilidade Profissional",
    score: Math.max(0, Math.min(100, score)),
    version: SCORING_VERSION,
    criteria,
    positiveFactors,
    gaps
  };
}

/**
 * Indicador 2: Compatibilidade com Requisitos da Vaga (0–100).
 * Verifica requisitos objetivos (formação, idiomas, CNH, sistemas/ferramentas, modalidade, região, exclusões).
 */
function computeRequirementsCompatibility({
  profile,
  jobKeywordEntries,
  profileCorpus,
  jobMeta = {},
  excludedHits = []
}) {
  const reqEntries = jobKeywordEntries.filter((e) => REQUIREMENT_CANONICALS.has(e.canonical));
  const positiveFactors = [];
  const gaps = [];

  let totalChecks = 0;
  let passedChecks = 0;

  for (const entry of reqEntries) {
    totalChecks += 1;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    if (aliases.some((a) => textContainsTerm(profileCorpus, a))) {
      passedChecks += 1;
      positiveFactors.push(`Requisito atendido no perfil: ${entry.canonical}`);
    } else {
      gaps.push(`Requisito não encontrado ou não confirmado no perfil: ${entry.canonical}`);
    }
  }

  // Checagem de modalidade de trabalho quando informada na vaga e no perfil
  const acceptedModels = (profile.objetivos_alvo || []).flatMap((o) => o.modelos_aceitos || []).map(normalizeText);
  if (jobMeta.model && acceptedModels.length > 0) {
    totalChecks += 1;
    if (acceptedModels.includes(normalizeText(jobMeta.model))) {
      passedChecks += 1;
      positiveFactors.push(`Modalidade compatível (${jobMeta.model})`);
    } else {
      gaps.push(`Modalidade da vaga (${jobMeta.model}) fora das preferências cadastradas`);
    }
  }

  // Checagem de região quando informada na vaga e no perfil
  const acceptedRegions = (profile.objetivos_alvo || []).flatMap((o) => o.regioes_aceitas || []).map(normalizeText);
  if (jobMeta.location && acceptedRegions.length > 0) {
    const normLoc = normalizeText(jobMeta.location);
    const isRemoteJob = normalizeText(jobMeta.model || "").includes("remoto") || normLoc.includes("remoto");
    totalChecks += 1;
    if (
      (isRemoteJob && acceptedRegions.includes("remoto")) ||
      acceptedRegions.some((r) => r && normLoc.includes(r))
    ) {
      passedChecks += 1;
      positiveFactors.push(`Localização compatível (${jobMeta.location})`);
    } else {
      gaps.push(`Localização da vaga (${jobMeta.location}) fora das regiões cadastradas`);
    }
  }

  if (excludedHits.length > 0) {
    totalChecks += 1;
    gaps.push(`Vaga bloqueada por filtro de exclusão do candidato: ${excludedHits.join(", ")}`);
  }

  let score;
  if (totalChecks > 0) {
    score = Math.round((passedChecks / totalChecks) * 100);
  } else {
    score = 100;
    positiveFactors.push("Nenhum requisito formal eliminatório adicional detectado no texto da vaga");
  }

  return {
    name: "Compatibilidade com Requisitos da Vaga",
    score: Math.max(0, Math.min(100, score)),
    version: SCORING_VERSION,
    criteria: [
      "Verificação objetiva de formação, idiomas, habilitação/mobilidade e sistemas/ferramentas mencionados",
      "Conferência de modalidade de trabalho, localização e filtros de exclusão definidos pelo candidato"
    ],
    positiveFactors,
    gaps
  };
}

/**
 * Indicador 3: Qualidade Documental (0–100).
 * Avalia estrutura, completude e legibilidade do documento gerado — adaptado à jornada do candidato
 * sem exigir experiência formal ou métricas fictícias de iniciantes.
 */
function computeDocumentQuality({ journeyType, cvData, matchedKeywords, totalJobKeywords }) {
  let score = 0;
  const positiveFactors = [];
  const gaps = [];
  const dp = cvData.dados_pessoais || {};

  // 1. Identificação e contato completo (25 pts)
  const hasContact = Boolean(dp.nome_completo && dp.email && dp.telefone && dp.cidade_uf);
  if (hasContact) {
    score += 25;
    positiveFactors.push("Cabeçalho completo com nome, cidade, telefone e e-mail");
  } else {
    score += 10;
    gaps.push("Complete os dados básicos de contato (nome, cidade, telefone e e-mail)");
  }

  // 2. Objetivo ou Resumo Profissional claro (20 pts)
  const hasSummaryOrObjective = Boolean((cvData.resumo && cvData.resumo.trim().length >= 30) || (cvData.objetivo && cvData.objetivo.trim().length >= 25));
  if (hasSummaryOrObjective) {
    score += 20;
    positiveFactors.push(journeyType === "first_job" ? "Objetivo profissional claro e direto" : "Resumo profissional estruturado");
  } else {
    gaps.push("Adicione um objetivo ou resumo profissional claro com suas áreas de interesse");
  }

  // 3. Formação Acadêmica (15 pts)
  if ((cvData.formacao || []).length > 0) {
    score += 15;
    positiveFactors.push("Formação acadêmica ou escolaridade informada");
  } else {
    gaps.push("Inclua sua escolaridade ou formação acadêmica");
  }

  // 4. Evidência de prática adaptada à jornada (25 pts)
  const hasExperiences = (cvData.experiencias || []).length > 0;
  const hasFirstJobEvidence =
    (cvData.cursos || []).length > 0 ||
    (cvData.projetos || []).length > 0 ||
    (cvData.atividades_extracurriculares || []).length > 0;

  if (journeyType === "first_job") {
    if (hasFirstJobEvidence || hasExperiences) {
      score += 25;
      positiveFactors.push("Documento valoriza cursos, projetos ou atividades extracurriculares confirmadas");
    } else {
      score += 10;
      gaps.push("Adicione cursos, projetos escolares ou atividades voluntárias que você realmente realizou");
    }
  } else if (hasExperiences) {
    score += 25;
    positiveFactors.push("Experiências profissionais organizadas cronologicamente em tópicos objetivos");
  } else {
    gaps.push("Nenhuma experiência profissional cadastrada para a jornada selecionada");
  }

  // 5. Competências organizadas + aderência textual ao anúncio (15 pts)
  const totalSkills = (cvData.competencias_grupos || []).reduce((acc, g) => acc + (g.itens || []).length, 0);
  if (totalSkills > 0) {
    score += 10;
    positiveFactors.push("Seção de competências estruturada em texto selecionável (coluna única)");
  } else {
    gaps.push("Liste suas competências técnicas ou comportamentais confirmadas");
  }

  if (totalJobKeywords === 0 || matchedKeywords.length > 0) {
    score += 5;
    positiveFactors.push("Vocabulário alinhado aos termos relevantes da oportunidade");
  } else {
    gaps.push("Revise se existem competências reais suas que também aparecem na descrição da vaga");
  }

  return {
    name: "Qualidade Documental",
    score: Math.max(0, Math.min(100, score)),
    version: SCORING_VERSION,
    criteria: [
      "Presença de dados de contato, objetivo/resumo, formação e competências",
      "Adequação das seções à jornada do candidato (sem exigir experiência formal ou métricas fictícias de iniciantes)",
      "Estrutura em coluna única e texto selecionável compatível com extração textual"
    ],
    positiveFactors,
    gaps
  };
}

/**
 * Avalia compatibilidade em 3 indicadores independentes e monta o CV sob medida (0 tokens).
 */
export function matchAndBuildProfile(profile, jobTitle, jobDescription, taxonomyOrOptions = loadTaxonomy()) {
  let taxonomy;
  let jobMeta = {};
  if (taxonomyOrOptions && Array.isArray(taxonomyOrOptions.keywords)) {
    taxonomy = taxonomyOrOptions;
  } else if (taxonomyOrOptions && taxonomyOrOptions.taxonomy) {
    taxonomy = taxonomyOrOptions.taxonomy;
    jobMeta = taxonomyOrOptions.jobMeta || {};
  } else {
    taxonomy = loadTaxonomy();
    jobMeta = taxonomyOrOptions?.jobMeta || {};
  }

  const journeyType = resolveJourneyType(profile);
  const excludedHits = checkExclusions(profile, jobTitle, jobDescription);
  const normJobText = normalizeText(`${jobTitle} ${jobDescription}`);
  const jobKeywordEntries = extractJobKeywords(jobTitle, jobDescription, taxonomy);
  const profileCorpus = buildConfirmedProfileCorpus(profile);

  const matchedKeywords = [];
  const missingKeywords = [];
  let totalWeight = 0;
  let matchedWeight = 0;

  for (const entry of jobKeywordEntries) {
    const w = entry.weight || 1.0;
    totalWeight += w;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    if (aliases.some((a) => textContainsTerm(profileCorpus, a))) {
      matchedKeywords.push(entry.canonical);
      matchedWeight += w;
    } else {
      missingKeywords.push(entry.canonical);
    }
  }

  const selectedHeadlineObj = pickBestOption(profile.headlines || [], normJobText, jobKeywordEntries);
  const selectedSummaryObj = pickBestOption(profile.blocos_resumo || [], normJobText, jobKeywordEntries);

  const fallbackHeadline =
    profile.dados_pessoais?.titulo_profissional_base ||
    profile.objetivos_alvo?.[0]?.nome ||
    "";

  const selectedExperiences = (profile.experiencias || []).map((exp) => {
    if (exp.subcargos) {
      return {
        periodo: exp.periodo,
        empresa: exp.empresa,
        titulo_grupo: exp.titulo_grupo,
        subcargos: exp.subcargos.map((sub) => {
          const pickedTitle = sub.titulo_opcoes
            ? pickBestOption(sub.titulo_opcoes, normJobText, jobKeywordEntries)
            : null;
          const titulo = pickedTitle ? pickedTitle.texto : (sub.titulo || "");
          const bullets = pickTopN(sub.bullets || [], sub.max_bullets || 2, normJobText, jobKeywordEntries);
          return { titulo, bullets };
        })
      };
    }

    const pickedTitle = exp.titulo_principal_opcoes
      ? pickBestOption(exp.titulo_principal_opcoes, normJobText, jobKeywordEntries)
      : null;
    const titulo = pickedTitle ? pickedTitle.texto : (exp.titulo || "");
    const bullets = pickTopN(exp.bullets || [], exp.max_bullets || 2, normJobText, jobKeywordEntries);
    return {
      periodo: exp.periodo,
      empresa: exp.empresa,
      titulo,
      bullets
    };
  });

  const orderedCompetencies = (profile.competencias_grupos || []).map((grupo) => ({
    label: grupo.label,
    itens: [...(grupo.itens || [])]
      .map((item) => ({ item, score: scoreBlock(item, normJobText, jobKeywordEntries) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.item.nome)
  }));

  const orderedProjects = pickTopN(profile.projetos || [], 4, normJobText, jobKeywordEntries);
  const orderedExtracurriculars = pickTopN(profile.atividades_extracurriculares || [], 4, normJobText, jobKeywordEntries);

  const cvData = {
    journey_type: journeyType,
    dados_pessoais: profile.dados_pessoais || {},
    headline: selectedHeadlineObj ? selectedHeadlineObj.texto : fallbackHeadline,
    objetivo: profile.objetivo || "",
    resumo: selectedSummaryObj ? selectedSummaryObj.texto : "",
    experiencias: selectedExperiences,
    formacao: profile.formacao || [],
    cursos: profile.cursos || [],
    projetos: orderedProjects,
    atividades_extracurriculares: orderedExtracurriculars,
    competencias_grupos: orderedCompetencies
  };

  const professionalCompatibility = computeProfessionalCompatibility({
    journeyType,
    profile,
    jobKeywordEntries,
    profileCorpus,
    jobTitle
  });

  const requirementsCompatibility = computeRequirementsCompatibility({
    profile,
    jobKeywordEntries,
    profileCorpus,
    jobMeta,
    excludedHits
  });

  const documentQuality = computeDocumentQuality({
    journeyType,
    cvData,
    matchedKeywords,
    totalJobKeywords: jobKeywordEntries.length
  });

  // Mantém alias retrocompatível atsScore baseado no match ponderado global
  const legacyWeightedScore = totalWeight > 0
    ? Math.round((matchedWeight / totalWeight) * 100)
    : professionalCompatibility.score;

  return {
    scoringVersion: SCORING_VERSION,
    disclaimer: SCORING_DISCLAIMER,
    journeyType,
    taxonomyNiche: taxonomy.nicheId,
    taxonomyVersion: taxonomy.version,
    excludedHits,
    disqualified: excludedHits.length > 0,
    // 3 Indicadores Independentes (Spec v1.0 §4.4)
    indicators: {
      professionalCompatibility,
      requirementsCompatibility,
      documentQuality
    },
    // Campos retrocompatíveis preservados para CLI / Sheets / Coletores
    atsScore: legacyWeightedScore,
    totalJobKeywords: jobKeywordEntries.length,
    matchedKeywords,
    missingKeywords,
    cvData
  };
}
