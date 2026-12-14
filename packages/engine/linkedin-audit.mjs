import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { extractJobKeywords, loadTaxonomy, normalizeText } from "./ats-matcher.mjs";
import { loadSheetsConfig } from "./sheets-sync.mjs";

/**
 * Motor Zero-Token de Auditoria do LinkedIn.
 * Analisa a frequência real de palavras-chave nas vagas prospectadas
 * e cruza com o Perfil Mestre para gerar recomendações objetivas baseadas em dados.
 */

export function buildLinkedInAudit(profile, jobs, taxonomy = loadTaxonomy()) {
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

  const rows = [
    [
      "Título (Headline)",
      profile.headlines?.[0]?.texto || "",
      topHeadlineTerms.join(" | "),
      `Supervisor / Gestor de Logística & Operações | ${topHeadlineTerms.slice(0, 4).join(", ")}`,
      `Baseado em ${jobs.length} vagas reais (${top10.slice(0, 3).map((t) => `${t.term}: ${t.pct}%`).join(", ")})`,
      "Em Revisão",
      new Date().toISOString().slice(0, 10)
    ],
    [
      "Sobre (Resumo)",
      "Resumo atual focado em 8 anos de Logística/Operações",
      top10.map((t) => `${t.term} (${t.pct}%)`).join(", "),
      "Garantir presença explícita nos 2 primeiros parágrafos dos Top 10 termos exigidos nas vagas de Curitiba/PR + métricas (-50% perdas, ~100 colaboradores).",
      `Top 10 termos cobrem ${top10.length} competências-chave`,
      "Pendente",
      new Date().toISOString().slice(0, 10)
    ],
    [
      "Experiências (Block Ultra + Atacadão)",
      "Bullets quantificados nos 4 CVs salvos",
      rankedTerms.slice(0, 8).map((t) => t.term).join(", "),
      "Manter métricas visíveis em cada cargo (equipe ~100, -50% perdas, 4 promoções, ERP/WMS Save/Rub/Bling, SAP Ariba, Power BI).",
      `Aderência do perfil atual aos Top 10: ${top10.filter((t) => t.inProfile).length}/${top10.length}`,
      "Pendente",
      new Date().toISOString().slice(0, 10)
    ],
    [
      "Competências (Skills — Top 50)",
      "Skills cadastradas no LinkedIn",
      rankedTerms.slice(0, 15).map((t) => t.term).join(", "),
      gaps.length > 0
        ? `Adicionar/destacar termos com gap nas vagas: ${gaps.map((g) => `${g.term} (${g.pct}%)`).join(", ")}`
        : "Excelente cobertura! Fixar no Top 5 do LinkedIn: " + rankedTerms.slice(0, 5).map((t) => t.term).join(", "),
      `${rankedTerms.length} competências detectadas no mercado`,
      "Pendente",
      new Date().toISOString().slice(0, 10)
    ],
    [
      "URL Personalizada & OpenToWork",
      profile.dados_pessoais?.linkedin_url || "",
      "Curitiba, RMC, Ponta Grossa, Remoto",
      "Ativar OpenToWork (somente recrutadores) com cargos: Supervisor de Logística, Supervisor Operacional, Líder de Logística, Coordenador de Logística.",
      "Amplia alcance em buscas de recrutadores",
      "Pendente",
      new Date().toISOString().slice(0, 10)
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
