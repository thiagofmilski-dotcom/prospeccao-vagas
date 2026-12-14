import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Motor Zero-Token de Matching ATS e Seleção Modular de Currículo.
 * 100% determinístico — zero chamadas de LLM, zero consumo de tokens.
 * Suporta taxonomias externas por nicho (ex.: data/taxonomies/logistica.json).
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_TAXONOMY_PATH = path.resolve(__dirname, "../../data/taxonomies/logistica.json");

export function loadTaxonomy(taxonomyPath = DEFAULT_TAXONOMY_PATH) {
  const abs = path.resolve(taxonomyPath);
  const raw = JSON.parse(fs.readFileSync(abs, "utf-8"));
  return {
    nicheId: raw.niche_id || "default",
    name: raw.name || "Taxonomia Padrão",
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
 * Verifica se a vaga contém termos eliminatórios definidos pelo candidato (ex.: estágio, jovem aprendiz).
 */
export function checkExclusions(profile, jobTitle, jobDescription) {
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
 * Pontua qualquer bloco modular (tags + texto) contra a vaga.
 */
function scoreBlock(block, normJobText, jobKeywordEntries) {
  let score = (block.prioridade_base || 3) * 0.5;
  const tags = block.tags || [];
  const normBlockText = normalizeText(block.texto || block.nome || "");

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
  return [...options]
    .map((opt) => ({ opt, score: scoreBlock(opt, normJobText, jobKeywordEntries) }))
    .sort((a, b) => b.score - a.score)[0].opt;
}

function pickTopN(items, n, normJobText, jobKeywordEntries) {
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
 * Avalia aderência ATS ponderada e monta a configuração exata do CV sob medida (0 tokens).
 */
export function matchAndBuildProfile(profile, jobTitle, jobDescription, taxonomy = loadTaxonomy()) {
  const excludedHits = checkExclusions(profile, jobTitle, jobDescription);
  const normJobText = normalizeText(`${jobTitle} ${jobDescription}`);
  const jobKeywordEntries = extractJobKeywords(jobTitle, jobDescription, taxonomy);

  const fullProfileText = normalizeText(JSON.stringify(profile));
  const matchedKeywords = [];
  const missingKeywords = [];
  let totalWeight = 0;
  let matchedWeight = 0;

  for (const entry of jobKeywordEntries) {
    const w = entry.weight || 1.0;
    totalWeight += w;
    const aliases = [entry.canonical, ...(entry.aliases || [])];
    if (aliases.some((a) => textContainsTerm(fullProfileText, a))) {
      matchedKeywords.push(entry.canonical);
      matchedWeight += w;
    } else {
      missingKeywords.push(entry.canonical);
    }
  }

  const atsScore = totalWeight > 0
    ? Math.round((matchedWeight / totalWeight) * 100)
    : 75;

  const selectedHeadline = pickBestOption(profile.headlines, normJobText, jobKeywordEntries);
  const selectedSummary = pickBestOption(profile.blocos_resumo, normJobText, jobKeywordEntries);

  const selectedExperiences = profile.experiencias.map((exp) => {
    if (exp.subcargos) {
      return {
        periodo: exp.periodo,
        empresa: exp.empresa,
        titulo_grupo: exp.titulo_grupo,
        subcargos: exp.subcargos.map((sub) => {
          const titulo = sub.titulo_opcoes
            ? pickBestOption(sub.titulo_opcoes, normJobText, jobKeywordEntries).texto
            : sub.titulo;
          const bullets = pickTopN(sub.bullets, sub.max_bullets || 2, normJobText, jobKeywordEntries);
          return { titulo, bullets };
        })
      };
    }

    const titulo = exp.titulo_principal_opcoes
      ? pickBestOption(exp.titulo_principal_opcoes, normJobText, jobKeywordEntries).texto
      : exp.titulo;
    const bullets = pickTopN(exp.bullets, exp.max_bullets || 2, normJobText, jobKeywordEntries);
    return {
      periodo: exp.periodo,
      empresa: exp.empresa,
      titulo,
      bullets
    };
  });

  const orderedCompetencies = profile.competencias_grupos.map((grupo) => ({
    label: grupo.label,
    itens: [...grupo.itens]
      .map((item) => ({ item, score: scoreBlock(item, normJobText, jobKeywordEntries) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.item.nome)
  }));

  return {
    taxonomyNiche: taxonomy.nicheId,
    excludedHits,
    disqualified: excludedHits.length > 0,
    atsScore,
    totalJobKeywords: jobKeywordEntries.length,
    matchedKeywords,
    missingKeywords,
    cvData: {
      dados_pessoais: profile.dados_pessoais,
      headline: selectedHeadline.texto,
      resumo: selectedSummary.texto,
      experiencias: selectedExperiences,
      formacao: profile.formacao,
      competencias_grupos: orderedCompetencies
    }
  };
}
