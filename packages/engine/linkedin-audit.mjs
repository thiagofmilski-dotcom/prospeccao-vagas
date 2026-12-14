import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { extractJobKeywords, loadTaxonomy, normalizeText } from "./ats-matcher.mjs";
import { loadSheetsConfig } from "./sheets-sync.mjs";

/**
 * Motor Zero-Token de Auditoria do LinkedIn (100% dinâmico — sem textos hardcoded).
 * Analisa a frequência real de palavras-chave nas vagas prospectadas
 * e cruza com o Perfil Mestre do candidato para gerar recomendações baseadas em dados.
 */

export const DEFAULT_AUDIT_MESSAGES = {
  sectionHeadline: "Título (Headline)",
  sectionAbout: "Sobre (Resumo)",
  sectionExperiencesPrefix: "Experiências",
  sectionSkills: "Competências (Skills — Top 50)",
  sectionUrl: "URL Personalizada & OpenToWork",
  noHeadlineConfigured: "Título atual não informado no Perfil Mestre",
  noExperiencesConfigured: "Formação, Cursos e Projetos (Primeiro Emprego)",
  summarySuggestionPrefix: "Garantir presença explícita nos 2 primeiros parágrafos dos termos reais mais recorrentes nas vagas analisadas",
  experiencesSuggestionDefault: "Destacar responsabilidades reais, ferramentas utilizadas e resultados confirmados pelo candidato em cada bloco",
  firstJobSuggestionDefault: "Destacar formação, cursos concluídos, projetos acadêmicos/voluntários e competências confirmadas no perfil",
  skillsGapPrefix: "Avaliar inclusão apenas se você realmente possuir domínio nestes termos frequentes: ",
  skillsStrongCoveragePrefix: "Boa cobertura dos termos mais pedidos! Considere fixar no Top 5 do LinkedIn: ",
  openToWorkHintPrefix: "Ativar OpenToWork (somente recrutadores) alinhado aos cargos-alvo cadastrados: ",
  openToWorkReachNote: "Amplia alcance em buscas de recrutadores conforme suas preferências"
};

function deriveProfileMetadata(profile = {}) {
  const dp = profile.dados_pessoais || {};
  const objetivos = profile.objetivos_alvo || [];

  const targetRoles = objetivos
    .flatMap((o) => [o.nome, ...(o.cargos_equivalentes || [])])
    .filter(Boolean);
  const uniqueTargetRoles = [...new Set(targetRoles)];

  const regions = objetivos
    .flatMap((o) => o.regioes_aceitas || [])
    .filter(Boolean);
  const uniqueRegions = regions.length > 0
    ? [...new Set(regions)]
    : (dp.cidade_uf ? [dp.cidade_uf] : []);

  const companies = (profile.experiencias || [])
    .map((e) => e.empresa)
    .filter(Boolean);
  const uniqueCompanies = [...new Set(companies)];

  const primaryHeadline =
    profile.headlines?.[0]?.texto ||
    dp.titulo_profissional_base ||
    uniqueTargetRoles[0] ||
    "";

  const summaryPreview =
    profile.blocos_resumo?.[0]?.texto ||
    profile.objetivo ||
    "";

  return {
    primaryHeadline,
    summaryPreview,
    primaryRoleLabel: uniqueTargetRoles[0] || "Perfil Profissional",
    targetRoles: uniqueTargetRoles,
    regions: uniqueRegions,
    companies: uniqueCompanies,
    linkedinUrl: dp.linkedin_url || "",
    hasExperiences: (profile.experiencias || []).length > 0
  };
}

export function buildLinkedInAudit(profile, jobs, taxonomyOrOptions = loadTaxonomy()) {
  let taxonomy = loadTaxonomy();
  let messages = DEFAULT_AUDIT_MESSAGES;

  if (taxonomyOrOptions && Array.isArray(taxonomyOrOptions.keywords)) {
    taxonomy = taxonomyOrOptions;
  } else if (taxonomyOrOptions) {
    if (taxonomyOrOptions.taxonomy) taxonomy = taxonomyOrOptions.taxonomy;
    if (taxonomyOrOptions.messages) messages = { ...DEFAULT_AUDIT_MESSAGES, ...taxonomyOrOptions.messages };
  }

  const meta = deriveProfileMetadata(profile);
  const totalJobs = jobs.length || 1;
  const freqMap = new Map();

  for (const job of jobs) {
    const entries = extractJobKeywords(job.role || "", job.description || "", taxonomy);
    const uniqueCanon = new Set(entries.map((e) => e.canonical));
    for (const term of uniqueCanon) {
      freqMap.set(term, (freqMap.get(term) || 0) + 1);
    }
  }

  const fullProfileText = normalizeText(JSON.stringify(profile));
  const rankedTerms = [...freqMap.entries()]
    .map(([term, count]) => {
      const pct = Math.round((count / totalJobs) * 100);
      const entry = taxonomy.keywords.find((k) => k.canonical === term);
      const aliases = entry ? [entry.canonical, ...(entry.aliases || [])] : [term];
      const inProfile = aliases.some((a) => fullProfileText.includes(normalizeText(a)));
      return { term, count, pct, inProfile };
    })
    .sort((a, b) => b.count - a.count);

  const top10 = rankedTerms.slice(0, 10);
  const gaps = rankedTerms.filter((t) => !t.inProfile && t.pct >= 15);
  const topHeadlineTerms = rankedTerms.slice(0, 5).map((t) => t.term);
  const today = new Date().toISOString().slice(0, 10);

  const expSectionLabel = meta.companies.length > 0
    ? `${messages.sectionExperiencesPrefix} (${meta.companies.slice(0, 3).join(" + ")})`
    : messages.noExperiencesConfigured;

  const expCurrentState = meta.hasExperiences
    ? `${(profile.experiencias || []).length} experiência(s) registrada(s) no Perfil Mestre`
    : `${(profile.cursos || []).length} curso(s) e ${(profile.projetos || []).length} projeto(s) no Perfil Mestre`;

  const expSuggestion = meta.hasExperiences
    ? messages.experiencesSuggestionDefault
    : messages.firstJobSuggestionDefault;

  const summaryCurrentState = meta.summaryPreview
    ? meta.summaryPreview.slice(0, 110) + (meta.summaryPreview.length > 110 ? "..." : "")
    : "Resumo/objetivo ainda não cadastrado no Perfil Mestre";

  const rows = [
    [
      messages.sectionHeadline,
      meta.primaryHeadline || messages.noHeadlineConfigured,
      topHeadlineTerms.join(" | "),
      topHeadlineTerms.length > 0
        ? `${meta.primaryRoleLabel} | ${topHeadlineTerms.slice(0, 4).join(", ")}`
        : meta.primaryRoleLabel,
      `Baseado em ${jobs.length} vaga(s) analisada(s) (${top10.slice(0, 3).map((t) => `${t.term}: ${t.pct}%`).join(", ") || "sem termos mapeados"})`,
      "Em Revisão",
      today
    ],
    [
      messages.sectionAbout,
      summaryCurrentState,
      top10.map((t) => `${t.term} (${t.pct}%)`).join(", "),
      `${messages.summarySuggestionPrefix}${meta.regions.length ? ` (regiões-alvo: ${meta.regions.slice(0, 4).join(", ")})` : ""}.`,
      `Top ${top10.length} termos mapeados no conjunto de vagas`,
      "Pendente",
      today
    ],
    [
      expSectionLabel,
      expCurrentState,
      rankedTerms.slice(0, 8).map((t) => t.term).join(", "),
      expSuggestion,
      `Aderência do perfil atual aos Top ${top10.length}: ${top10.filter((t) => t.inProfile).length}/${top10.length}`,
      "Pendente",
      today
    ],
    [
      messages.sectionSkills,
      "Competências cadastradas no Perfil Mestre / LinkedIn",
      rankedTerms.slice(0, 15).map((t) => t.term).join(", "),
      gaps.length > 0
        ? `${messages.skillsGapPrefix}${gaps.map((g) => `${g.term} (${g.pct}%)`).join(", ")}`
        : `${messages.skillsStrongCoveragePrefix}${rankedTerms.slice(0, 5).map((t) => t.term).join(", ")}`,
      `${rankedTerms.length} competência(s) detectada(s) nas vagas`,
      "Pendente",
      today
    ],
    [
      messages.sectionUrl,
      meta.linkedinUrl || "URL do LinkedIn não informada",
      meta.regions.join(", ") || "Região conforme preferência do candidato",
      meta.targetRoles.length > 0
        ? `${messages.openToWorkHintPrefix}${meta.targetRoles.slice(0, 5).join(", ")}.`
        : "Definir cargos-alvo no Perfil Mestre para orientar filtros do OpenToWork.",
      messages.openToWorkReachNote,
      "Pendente",
      today
    ]
  ];

  return {
    analyzedJobs: jobs.length,
    tokensUsed: 0,
    topTerms: rankedTerms.slice(0, 15),
    gaps,
    sheetRows: rows
  };
}

export function syncLinkedInAuditToSheets(audit, { rootDir, spreadsheetId = null }) {
  const cfg = loadSheetsConfig(rootDir, spreadsheetId);
  if (!cfg.spreadsheet_id) return { ok: false, reason: "spreadsheet_id não configurado" };

  const tmpFile = path.join(os.tmpdir(), `prospeccao_linkedin_audit_${Date.now()}.json`);
  const ops = [
    {
      op: "write",
      range: "Auditoria_LinkedIn!A2:G6",
      data: audit.sheetRows
    }
  ];
  fs.writeFileSync(tmpFile, JSON.stringify(ops, null, 2), "utf-8");

  try {
    const isWin = process.platform === "win32";
    if (isWin) {
      execFileSync("cmd.exe", ["/c", "gsheets", "mutate", "batch", cfg.spreadsheet_id, "-f", tmpFile], { stdio: "pipe", timeout: 25000 });
    } else {
      execFileSync("gsheets", ["mutate", "batch", cfg.spreadsheet_id, "-f", tmpFile], { stdio: "pipe", timeout: 25000 });
    }
    return { ok: true, rowsUpdated: audit.sheetRows.length };
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}
