import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Motor Determinístico (Camada 1 — 0 tokens) de Compatibilidade em 3 Indicadores
 * e Seleção Modular de Currículo.
 *
 * Princípios (Spec v1.0):
 * - 3 indicadores independentes, transparentes e revisáveis (LGPD Art. 20).
 * - Qualidade documental 100% independente da vaga analisada.
 * - Tratamento explícito de informações confirmadas vs. não confirmadas no Perfil Mestre.
 * - Distinção entre requisitos atendidos, não encontrados, não confirmados e não avaliáveis.
 * - Suporta Primeiro Emprego sem classificar automaticamente qualquer perfil sem experiências como iniciante.
 * - Preserva `atsScore` como alias retrocompatível para a CLI atual.
 */

export const SCORING_VERSION = "2.1.0";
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
 * Verifica se um bloco/item do Perfil Mestre está confirmado pelo candidato.
 * Itens legados sem o campo explícito continuam considerados confirmados por retrocompatibilidade;
 * itens com `confirmed: false` ou `confirmado: false` são tratados explicitamente como não confirmados.
 */
export function isConfirmedItem(item) {
  if (!item || typeof item !== "object") return true;
  if (item.confirmed === false || item.confirmado === false) return false;
  return true;
}

/**
 * Infere a jornada do candidato sem classificar automaticamente como Primeiro Emprego
 * um profissional experiente que apenas ainda não cadastrou suas experiências.
 */
export function resolveJourneyType(profile = {}) {
  if (profile.journey_type) return profile.journey_type;

  const hasExperiences = Array.isArray(profile.experiencias) && profile.experiencias.some(isConfirmedItem);
  if (hasExperiences) return "specialist_manager";

  // Só infere "first_job" se houver sinalização explícita de objetivo de entrada (estágio/aprendiz/primeiro emprego)
  // e ausência de sinais de senioridade em headlines/resumos
  const targetText = normalizeText(
    [
      profile.objetivo || "",
      ...(profile.objetivos_alvo || []).flatMap((o) => [o.nome || "", ...(o.cargos_equivalentes || [])])
    ].join(" ")
  );
  const seniorText = normalizeText(
    [
      profile.dados_pessoais?.titulo_profissional_base || "",
      ...(profile.headlines || []).map((h) => h.texto || ""),
      ...(profile.blocos_resumo || []).map((r) => r.texto || "")
    ].join(" ")
  );

  const hasFirstJobIntent = /\b(primeiro emprego|jovem aprendiz|aprendiz|estagio|estagiario|estagiaria)\b/.test(targetText);
  const hasSeniorSignals = /\b(supervisor|coordenador|gerente|gestor|diretor|senior|pleno|lider|anos de experiencia)\b/.test(
    `${targetText} ${seniorText}`
  );

  if (hasFirstJobIntent && !hasSeniorSignals) return "first_job";
  if (hasSeniorSignals) return "specialist_manager";
  return "unspecified";
}

/**
 * Verifica exclusões definidas pelo candidato tanto no título quanto na descrição da vaga.
 */
export function checkExclusions(profile, jobTitle = "", jobDescription = "") {
  const titleNorm = normalizeText(jobTitle);
  const descNorm = normalizeText(jobDescription);
  const objetivos = profile.objetivos_alvo || [];
  const excludedTerms = objetivos.flatMap((o) => o.palavras_chave_excluir || []);
  const hits = [];
  const sources = [];

  for (const term of excludedTerms) {
    const inTitle = textContainsTerm(titleNorm, term);
    const inDesc = textContainsTerm(descNorm, term);
    if (inTitle || inDesc) {
      hits.push(term);
      sources.push({
        term,
        foundIn: inTitle && inDesc ? "title_and_description" : (inTitle ? "title" : "description")
      });
    }
  }

  return [...new Set(hits)];
}

export function checkExclusionsDetailed(profile, jobTitle = "", jobDescription = "") {
  const titleNorm = normalizeText(jobTitle);
  const descNorm = normalizeText(jobDescription);
  const objetivos = profile.objetivos_alvo || [];
  const excludedTerms = [...new Set(objetivos.flatMap((o) => o.palavras_chave_excluir || []))];
  const matches = [];

  for (const term of excludedTerms) {
    const inTitle = textContainsTerm(titleNorm, term);
    const inDesc = textContainsTerm(descNorm, term);
    if (inTitle || inDesc) {
      matches.push({
        term,
        foundIn: inTitle && inDesc ? "title_and_description" : (inTitle ? "title" : "description")
      });
    }
  }
  return matches;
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
 * Separa os textos do Perfil Mestre em corpus estritamente CONFIRMADO vs. NÃO CONFIRMADO.
 * Dados marcados com `confirmed: false` (ou `confirmado: false`) nunca são promovidos como fatos confirmados.
 */
function buildProfileCorpora(profile = {}) {
  const confirmedParts = [];
  const unconfirmedParts = [];

  function pushItem(item, textExtractor = (x) => JSON.stringify(x)) {
    if (!item) return;
    if (isConfirmedItem(item)) confirmedParts.push(textExtractor(item));
    else unconfirmedParts.push(textExtractor(item));
  }

  if (profile.objetivo) confirmedParts.push(profile.objetivo);
  if (profile.dados_pessoais) {
    const dp = profile.dados_pessoais;
    confirmedParts.push(JSON.stringify(dp));
  }

  for (const h of profile.headlines || []) pushItem(h);
  for (const r of profile.blocos_resumo || []) pushItem(r);

  for (const exp of profile.experiencias || []) {
    if (!isConfirmedItem(exp)) {
      unconfirmedParts.push(JSON.stringify(exp));
      continue;
    }
    confirmedParts.push(exp.empresa || "", exp.titulo || "", exp.titulo_grupo || "");
    for (const opt of exp.titulo_principal_opcoes || []) pushItem(opt);
    for (const b of exp.bullets || []) pushItem(b);
    for (const sub of exp.subcargos || []) {
      if (!isConfirmedItem(sub)) {
        unconfirmedParts.push(JSON.stringify(sub));
        continue;
      }
      confirmedParts.push(sub.titulo || "");
      for (const opt of sub.titulo_opcoes || []) pushItem(opt);
      for (const b of sub.bullets || []) pushItem(b);
    }
  }

  for (const f of profile.formacao || []) pushItem(f);
  for (const c of profile.cursos || []) pushItem(c);
  for (const p of profile.projetos || []) pushItem(p);
  for (const a of profile.atividades_extracurriculares || []) pushItem(a);
  for (const comp of profile.competencias_comportamentais || []) pushItem(comp);

  for (const g of profile.competencias_grupos || []) {
    if (!isConfirmedItem(g)) {
      unconfirmedParts.push(JSON.stringify(g));
      continue;
    }
    for (const it of g.itens || []) pushItem(it);
  }

  // Suporta lista opcional explícita de atributos/requisitos em revisão
  for (const req of profile.requisitos_em_revisao || []) {
    unconfirmedParts.push(typeof req === "string" ? req : JSON.stringify(req));
  }

  return {
    confirmedCorpus: normalizeText(confirmedParts.join(" ")),
    unconfirmedCorpus: normalizeText(unconfirmedParts.join(" "))
  };
}

/**
 * Pontua relevância real contra a vaga separada da prioridade base do bloco.
 */
function scoreBlockDetailed(block, normJobText, jobKeywordEntries) {
  const basePriority = (block.prioridade_base || 3) * 0.5;
  let relevance = 0;
  const tags = block.tags || [];
  const normBlockText = normalizeText(block.texto || block.nome || block.descricao || "");

  for (const tag of tags) {
    if (textContainsTerm(normJobText, tag)) {
      relevance += 3;
    }
  }

  for (const entry of jobKeywordEntries) {
    const weight = entry.weight || 1.0;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    const hitInTags = tags.some((t) => aliases.some((a) => normalizeText(t).includes(normalizeText(a))));
    const hitInText = aliases.some((a) => textContainsTerm(normBlockText, a));
    if (hitInTags) relevance += 2.5 * weight;
    if (hitInText) relevance += 1.5 * weight;
  }

  return { relevance, total: relevance + basePriority };
}

function pickBestOption(options, normJobText, jobKeywordEntries) {
  const confirmed = (options || []).filter(isConfirmedItem);
  if (confirmed.length === 0) return null;
  return confirmed
    .map((opt) => ({ opt, ...scoreBlockDetailed(opt, normJobText, jobKeywordEntries) }))
    .sort((a, b) => b.total - a.total)[0].opt;
}

/**
 * Seleciona até `n` blocos confirmados evitando conteúdo irrelevante quando já existem blocos aderentes à vaga.
 */
function pickTopN(items, n, normJobText, jobKeywordEntries, { minKeep = 1 } = {}) {
  const confirmed = (items || []).filter(isConfirmedItem);
  if (confirmed.length === 0) return [];

  const ranked = confirmed
    .map((item) => ({ item, ...scoreBlockDetailed(item, normJobText, jobKeywordEntries) }))
    .sort((a, b) => b.relevance - a.relevance || b.total - a.total);

  const hasRelevantCandidates = jobKeywordEntries.length > 0 && ranked.some((r) => r.relevance > 0);
  const chosen = [];
  const usedGroups = new Set();

  for (const entry of ranked) {
    if (chosen.length >= n) break;
    if (entry.item.grupo && usedGroups.has(entry.item.grupo)) continue;

    // Se já atendemos o mínimo e existem blocos realmente relevantes, evita inflar com blocos de relevância zero
    if (hasRelevantCandidates && entry.relevance === 0 && chosen.length >= minKeep) {
      continue;
    }

    chosen.push(entry.item);
    if (entry.item.grupo) usedGroups.add(entry.item.grupo);
  }
  return chosen;
}

/**
 * Indicador 1: Compatibilidade Profissional (0–100 ou null quando sem base suficiente).
 */
function computeProfessionalCompatibility({
  journeyType,
  profile,
  jobKeywordEntries,
  confirmedCorpus,
  unconfirmedCorpus,
  jobTitle
}) {
  const domainEntries = jobKeywordEntries.filter((e) => !REQUIREMENT_CANONICALS.has(e.canonical));
  const evalEntries = domainEntries.length > 0 ? domainEntries : jobKeywordEntries;

  const positiveFactors = [];
  const gaps = [];
  const unconfirmedItems = [];
  let totalWeight = 0;
  let matchedWeight = 0;

  for (const entry of evalEntries) {
    const w = entry.weight || 1.0;
    totalWeight += w;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    if (aliases.some((a) => textContainsTerm(confirmedCorpus, a))) {
      matchedWeight += w;
      positiveFactors.push(`Competência confirmada no perfil: ${entry.canonical}`);
    } else if (aliases.some((a) => textContainsTerm(unconfirmedCorpus, a))) {
      unconfirmedItems.push(entry.canonical);
      gaps.push(`Competência citada no perfil, mas ainda não confirmada pelo candidato: ${entry.canonical}`);
    } else {
      gaps.push(`Competência citada na vaga e ausente no perfil: ${entry.canonical}`);
    }
  }

  let score;
  let status = "evaluated";
  if (totalWeight > 0) {
    score = Math.round((matchedWeight / totalWeight) * 100);
  } else {
    const targetRoles = (profile.objetivos_alvo || []).flatMap((o) => [o.nome, ...(o.cargos_equivalentes || [])]);
    const normTitle = normalizeText(jobTitle);
    const roleHit = targetRoles.some((r) => r && (normTitle.includes(normalizeText(r)) || normalizeText(r).includes(normTitle)));
    if (roleHit) {
      score = 70;
      status = "limited_data";
      positiveFactors.push("Título da vaga alinhado aos objetivos profissionais informados (descrição sem termos técnicos suficientes)");
    } else {
      score = null;
      status = "insufficient_data";
      gaps.push("Descrição sem termos mapeados na taxonomia atual; cobertura insuficiente para pontuar compatibilidade profissional");
    }
  }

  if (journeyType === "first_job") {
    const hasLearningEvidence =
      (profile.formacao || []).filter(isConfirmedItem).length > 0 ||
      (profile.cursos || []).filter(isConfirmedItem).length > 0 ||
      (profile.projetos || []).filter(isConfirmedItem).length > 0 ||
      (profile.atividades_extracurriculares || []).filter(isConfirmedItem).length > 0;
    if (hasLearningEvidence) {
      positiveFactors.push("Jornada Primeiro Emprego avaliada por formação, cursos, projetos e atividades (sem penalização por ausência de experiência formal)");
    }
  }

  const criteria = journeyType === "first_job"
    ? [
        "Interseção ponderada entre competências da vaga e formação, cursos, projetos, atividades e competências confirmadas",
        "Ausência de experiência profissional formal não gera penalização automática nesta jornada",
        "Informações marcadas como não confirmadas não entram como atendidas até revisão do candidato"
      ]
    : [
        "Interseção ponderada entre competências/atividades da vaga e blocos confirmados do Perfil Mestre",
        "Pesos definidos na taxonomia profissional versionada",
        "Informações marcadas como não confirmadas não entram como atendidas até revisão do candidato"
      ];

  return {
    name: "Compatibilidade Profissional",
    score: score === null ? null : Math.max(0, Math.min(100, score)),
    status,
    version: SCORING_VERSION,
    criteria,
    positiveFactors,
    gaps,
    unconfirmedItems
  };
}

/**
 * Indicador 2: Compatibilidade com Requisitos da Vaga (0–100 ou null quando não há requisitos avaliáveis).
 * Distingue explicitamente: atendidos (`met`), não confirmados (`unconfirmed`),
 * não encontrados (`notFound`) e não avaliáveis (`notEvaluable`).
 */
function computeRequirementsCompatibility({
  profile,
  jobKeywordEntries,
  confirmedCorpus,
  unconfirmedCorpus,
  jobMeta = {},
  exclusionMatches = []
}) {
  const reqEntries = jobKeywordEntries.filter((e) => REQUIREMENT_CANONICALS.has(e.canonical));
  const met = [];
  const unconfirmed = [];
  const notFound = [];
  const notEvaluable = [];

  for (const entry of reqEntries) {
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    if (aliases.some((a) => textContainsTerm(confirmedCorpus, a))) {
      met.push(`Requisito atendido: ${entry.canonical}`);
    } else if (aliases.some((a) => textContainsTerm(unconfirmedCorpus, a))) {
      unconfirmed.push(`Requisito mencionado no perfil, mas ainda não confirmado: ${entry.canonical}`);
    } else {
      notFound.push(`Requisito não encontrado no perfil: ${entry.canonical}`);
    }
  }

  const acceptedModels = (profile.objetivos_alvo || []).flatMap((o) => o.modelos_aceitos || []).map(normalizeText);
  if (jobMeta.model) {
    if (acceptedModels.length > 0) {
      if (acceptedModels.includes(normalizeText(jobMeta.model))) {
        met.push(`Modalidade compatível (${jobMeta.model})`);
      } else {
        notFound.push(`Modalidade da vaga (${jobMeta.model}) fora das preferências cadastradas`);
      }
    } else {
      notEvaluable.push(`Modalidade (${jobMeta.model}) não avaliável — preferências de modalidade não cadastradas no perfil`);
    }
  } else {
    notEvaluable.push("Modalidade de trabalho não informada nos metadados da vaga");
  }

  const acceptedRegions = (profile.objetivos_alvo || []).flatMap((o) => o.regioes_aceitas || []).map(normalizeText);
  if (jobMeta.location) {
    if (acceptedRegions.length > 0) {
      const normLoc = normalizeText(jobMeta.location);
      const isRemoteJob = normalizeText(jobMeta.model || "").includes("remoto") || normLoc.includes("remoto");
      if (
        (isRemoteJob && acceptedRegions.includes("remoto")) ||
        acceptedRegions.some((r) => r && normLoc.includes(r))
      ) {
        met.push(`Localização compatível (${jobMeta.location})`);
      } else {
        notFound.push(`Localização da vaga (${jobMeta.location}) fora das regiões cadastradas`);
      }
    } else {
      notEvaluable.push(`Localização (${jobMeta.location}) não avaliável — regiões aceitas não cadastradas no perfil`);
    }
  } else {
    notEvaluable.push("Localização não informada nos metadados da vaga");
  }

  for (const ex of exclusionMatches) {
    notFound.push(`Exclusão do candidato encontrada (${ex.foundIn}): ${ex.term}`);
  }

  const totalEvaluable = met.length + unconfirmed.length + notFound.length;
  let score = null;
  let status = "insufficient_data";

  if (totalEvaluable > 0) {
    score = Math.round((met.length / totalEvaluable) * 100);
    status = "evaluated";
  } else {
    notEvaluable.push("Nenhum requisito objetivo identificável foi detectado na vaga para atribuição de nota");
  }

  const gaps = [...unconfirmed, ...notFound];
  if (status === "insufficient_data") {
    gaps.push("Dados insuficientes na vaga para avaliar requisitos objetivos (pontuação não atribuída)");
  }

  return {
    name: "Compatibilidade com Requisitos da Vaga",
    score: score === null ? null : Math.max(0, Math.min(100, score)),
    status,
    version: SCORING_VERSION,
    criteria: [
      "Separação explícita entre requisitos atendidos, não confirmados, não encontrados e não avaliáveis",
      "Pontuação só é atribuída quando há ao menos um requisito objetivo avaliável (nunca atribui 100 por ausência de dados)",
      "Conferência de exclusões tanto no título quanto na descrição da vaga"
    ],
    breakdown: {
      met,
      unconfirmed,
      notFound,
      notEvaluable
    },
    positiveFactors: met,
    gaps
  };
}

/**
 * Indicador 3: Qualidade Documental (0–100).
 * 100% INDEPENDENTE DA VAGA ANALISADA — avalia apenas a completude, clareza e estrutura do currículo gerado.
 */
export function computeDocumentQuality({ journeyType, cvData }) {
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
  const hasSummaryOrObjective = Boolean(
    (cvData.resumo && cvData.resumo.trim().length >= 30) ||
    (cvData.objetivo && cvData.objetivo.trim().length >= 25)
  );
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

  // 4. Evidência prática adaptada à jornada (25 pts)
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
      score += 15;
      positiveFactors.push("Estrutura de Primeiro Emprego válida sem experiência formal");
      gaps.push("Opcional: adicione cursos, projetos escolares ou atividades voluntárias reais que você tenha participado");
    }
  } else if (hasExperiences) {
    score += 25;
    positiveFactors.push("Experiências profissionais organizadas cronologicamente em tópicos objetivos");
  } else {
    gaps.push("Nenhuma experiência profissional cadastrada no Perfil Mestre; cadastre suas experiências ou indique se busca o Primeiro Emprego");
  }

  // 5. Competências confirmadas e clareza estrutural (15 pts — totalmente independente da vaga)
  const totalSkills = (cvData.competencias_grupos || []).reduce((acc, g) => acc + (g.itens || []).length, 0);
  if (totalSkills >= 3) {
    score += 15;
    positiveFactors.push("Seção de competências confirmadas bem estruturada em coluna única selecionável");
  } else if (totalSkills > 0) {
    score += 10;
    positiveFactors.push("Competências confirmadas presentes no documento");
    gaps.push("Considere listar ao menos 3 competências reais (técnicas ou comportamentais) para enriquecer o documento");
  } else {
    gaps.push("Liste suas competências técnicas ou comportamentais confirmadas");
  }

  return {
    name: "Qualidade Documental",
    score: Math.max(0, Math.min(100, score)),
    status: "evaluated",
    version: SCORING_VERSION,
    criteria: [
      "Avaliação estritamente independente da vaga analisada (mesmo currículo gera a mesma nota documental)",
      "Presença de contato, objetivo/resumo, formação, competências confirmadas e seções adequadas à jornada",
      "Estrutura em coluna única e texto selecionável, sem exigir experiência formal ou métricas fictícias de iniciantes"
    ],
    positiveFactors,
    gaps
  };
}

/**
 * Calcula cobertura e suficiência da análise sobre a descrição da vaga.
 */
function computeAnalysisCoverage({ jobTitle, jobDescription, jobKeywordEntries, indicators }) {
  const descLen = String(jobDescription || "").trim().length;
  const domainTermsCount = jobKeywordEntries.filter((e) => !REQUIREMENT_CANONICALS.has(e.canonical)).length;
  const requirementTermsCount = jobKeywordEntries.filter((e) => REQUIREMENT_CANONICALS.has(e.canonical)).length;
  const extractedTermsCount = jobKeywordEntries.length;

  let sufficiency = "insufficient";
  if (extractedTermsCount >= 6) sufficiency = "high";
  else if (extractedTermsCount >= 3) sufficiency = "medium";
  else if (extractedTermsCount >= 1) sufficiency = "low";

  const evaluableIndicators = Object.entries(indicators)
    .filter(([, ind]) => ind.status === "evaluated")
    .map(([key]) => key);

  const notes = [];
  if (descLen < 60) notes.push("Descrição da vaga muito curta; os resultados de compatibilidade têm cobertura limitada.");
  if (extractedTermsCount === 0) notes.push("Nenhum termo da taxonomia atual foi detectado no anúncio.");
  if (indicators.requirementsCompatibility.status === "insufficient_data") {
    notes.push("Requisitos objetivos não puderam ser pontuados por falta de dados suficientes na vaga.");
  }

  return {
    jobTitleLength: String(jobTitle || "").trim().length,
    jobDescriptionLength: descLen,
    extractedTermsCount,
    domainTermsCount,
    requirementTermsCount,
    sufficiency,
    evaluableIndicators,
    notes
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
  const exclusionMatches = checkExclusionsDetailed(profile, jobTitle, jobDescription);
  const excludedHits = exclusionMatches.map((m) => m.term);
  const normJobText = normalizeText(`${jobTitle} ${jobDescription}`);
  const jobKeywordEntries = extractJobKeywords(jobTitle, jobDescription, taxonomy);
  const { confirmedCorpus, unconfirmedCorpus } = buildProfileCorpora(profile);

  const matchedKeywords = [];
  const missingKeywords = [];
  const unconfirmedKeywords = [];
  let totalWeight = 0;
  let matchedWeight = 0;

  for (const entry of jobKeywordEntries) {
    const w = entry.weight || 1.0;
    totalWeight += w;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    if (aliases.some((a) => textContainsTerm(confirmedCorpus, a))) {
      matchedKeywords.push(entry.canonical);
      matchedWeight += w;
    } else if (aliases.some((a) => textContainsTerm(unconfirmedCorpus, a))) {
      unconfirmedKeywords.push(entry.canonical);
      missingKeywords.push(entry.canonical);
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

  const selectedExperiences = (profile.experiencias || [])
    .filter(isConfirmedItem)
    .map((exp) => {
      if (exp.subcargos) {
        return {
          periodo: exp.periodo,
          empresa: exp.empresa,
          titulo_grupo: exp.titulo_grupo,
          subcargos: exp.subcargos
            .filter(isConfirmedItem)
            .map((sub) => {
              const pickedTitle = sub.titulo_opcoes
                ? pickBestOption(sub.titulo_opcoes, normJobText, jobKeywordEntries)
                : null;
              const titulo = pickedTitle ? pickedTitle.texto : (sub.titulo || "");
              const bullets = pickTopN(sub.bullets || [], sub.max_bullets || 2, normJobText, jobKeywordEntries, { minKeep: 1 });
              return { titulo, bullets };
            })
        };
      }

      const pickedTitle = exp.titulo_principal_opcoes
        ? pickBestOption(exp.titulo_principal_opcoes, normJobText, jobKeywordEntries)
        : null;
      const titulo = pickedTitle ? pickedTitle.texto : (exp.titulo || "");
      const bullets = pickTopN(exp.bullets || [], exp.max_bullets || 2, normJobText, jobKeywordEntries, { minKeep: 1 });
      return {
        periodo: exp.periodo,
        empresa: exp.empresa,
        titulo,
        bullets
      };
    });

  const orderedCompetencies = (profile.competencias_grupos || [])
    .filter(isConfirmedItem)
    .map((grupo) => {
      const confirmedItems = (grupo.itens || []).filter(isConfirmedItem);
      const ranked = confirmedItems
        .map((item) => ({ item, ...scoreBlockDetailed(item, normJobText, jobKeywordEntries) }))
        .sort((a, b) => b.relevance - a.relevance || b.total - a.total);

      const hasRelevant = jobKeywordEntries.length > 0 && ranked.some((r) => r.relevance > 0);
      const filtered = hasRelevant
        ? ranked.filter((r, idx) => r.relevance > 0 || idx < 2).slice(0, 6)
        : ranked.slice(0, 6);

      return {
        label: grupo.label,
        itens: filtered.map((x) => x.item.nome)
      };
    })
    .filter((g) => g.itens.length > 0);

  const orderedProjects = pickTopN(profile.projetos || [], 4, normJobText, jobKeywordEntries, { minKeep: 1 });
  const orderedExtracurriculars = pickTopN(profile.atividades_extracurriculares || [], 4, normJobText, jobKeywordEntries, { minKeep: 1 });

  const cvData = {
    journey_type: journeyType,
    dados_pessoais: profile.dados_pessoais || {},
    headline: selectedHeadlineObj ? selectedHeadlineObj.texto : fallbackHeadline,
    objetivo: profile.objetivo || "",
    resumo: selectedSummaryObj ? selectedSummaryObj.texto : "",
    experiencias: selectedExperiences,
    formacao: (profile.formacao || []).filter(isConfirmedItem),
    cursos: (profile.cursos || []).filter(isConfirmedItem),
    projetos: orderedProjects,
    atividades_extracurriculares: orderedExtracurriculars,
    competencias_grupos: orderedCompetencies
  };

  const professionalCompatibility = computeProfessionalCompatibility({
    journeyType,
    profile,
    jobKeywordEntries,
    confirmedCorpus,
    unconfirmedCorpus,
    jobTitle
  });

  const requirementsCompatibility = computeRequirementsCompatibility({
    profile,
    jobKeywordEntries,
    confirmedCorpus,
    unconfirmedCorpus,
    jobMeta,
    exclusionMatches
  });

  const documentQuality = computeDocumentQuality({
    journeyType,
    cvData
  });

  const indicators = {
    professionalCompatibility,
    requirementsCompatibility,
    documentQuality
  };

  const analysisCoverage = computeAnalysisCoverage({
    jobTitle,
    jobDescription,
    jobKeywordEntries,
    indicators
  });

  // Mantém alias retrocompatível atsScore para CLI / Sheets / Coletores
  const legacyWeightedScore = totalWeight > 0
    ? Math.round((matchedWeight / totalWeight) * 100)
    : (professionalCompatibility.score ?? 0);

  return {
    scoringVersion: SCORING_VERSION,
    disclaimer: SCORING_DISCLAIMER,
    journeyType,
    taxonomyNiche: taxonomy.nicheId,
    taxonomyVersion: taxonomy.version,
    excludedHits,
    exclusionMatches,
    disqualified: excludedHits.length > 0,
    analysisCoverage,
    indicators,
    atsScore: legacyWeightedScore,
    totalJobKeywords: jobKeywordEntries.length,
    matchedKeywords,
    missingKeywords,
    unconfirmedKeywords,
    cvData
  };
}
