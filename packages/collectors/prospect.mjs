import fs from "node:fs";
import path from "node:path";
import { collectGupy } from "./gupy.mjs";
import { collectLinkedIn } from "./linkedin.mjs";
import { collectInfoJobs } from "./infojobs.mjs";
import { collectIndeed } from "./indeed.mjs";
import { loadTaxonomy, matchAndBuildProfile, normalizeText } from "../engine/ats-matcher.mjs";
import { renderCvHtml, renderPdfFromHtml } from "../engine/cv-renderer.mjs";
import { buildJobId, loadSheetsConfig, syncJobsToSheets } from "../engine/sheets-sync.mjs";
import { buildLinkedInAudit, syncLinkedInAuditToSheets } from "../engine/linkedin-audit.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      args[key] = val;
    }
  }
  return args;
}

function slugify(str = "") {
  return String(str)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Garante relevância mínima de cargo (evita vagas totalmente fora da área logística/operacional/gestão).
 */
function isRelevantRole(role = "") {
  const r = normalizeText(role);
  const relevantStems = [
    "logistic", "operac", "supply", "estoque", "almoxarif", "armaz",
    "expedi", "transport", "distribuic", "frota", "patio", "doca",
    "inventario", "processo", "melhoria", "administrativ", "supriment", "comercial"
  ];
  const levelStems = ["supervisor", "lider", "coordenador", "gestor", "gerente", "especialista", "analista senior", "encarregado"];
  return relevantStems.some((s) => r.includes(s)) && levelStems.some((s) => r.includes(s));
}

const args = parseArgs(process.argv.slice(2));
const rootDir = process.cwd();
const profilePath = path.resolve(rootDir, args.profile || "data/perfil-mestre.local.json");
const profile = JSON.parse(fs.readFileSync(profilePath, "utf-8"));
const taxonomy = loadTaxonomy(args.taxonomy ? path.resolve(rootDir, args.taxonomy) : undefined);

const minScore = Number(args["min-score"] ?? 60);
const maxCvs = Number(args["max-cvs"] ?? 8);
const syncSheets = args["sync-sheets"] === "true";
const dryRun = args["dry-run"] === "true";

console.log("=== PROSPECÇÃO REAL ZERO-TOKEN (FASE 2) ===");
console.log(`Candidato         : ${profile.dados_pessoais.nome_completo} (${profile.candidato_id})`);
console.log(`Região-alvo       : Curitiba, RMC, Ponta Grossa e Remoto`);
console.log(`Corte ATS mínimo  : ${minScore}% | Limite de PDFs neste ciclo: ${maxCvs} | Tokens usados: 0\n`);

const [gupyJobs, linkedInJobs, infoJobsList, indeedRes] = await Promise.all([
  collectGupy({
    queries: ["Supervisor Logística", "Coordenador Logística", "Supervisor Operacional", "Líder Logística"],
    acceptedRegions: ["Curitiba", "São José dos Pinhais", "Pinhais", "Araucária", "Colombo", "Campo Largo", "Ponta Grossa", "Paraná", "Remoto"],
    maxPerQuery: 25
  }),
  collectLinkedIn({
    queries: ["Supervisor de Logística", "Supervisor Operacional", "Líder de Logística"],
    location: "Curitiba, Paraná, Brasil",
    maxTotal: 10,
    fetchDetails: true
  }),
  collectInfoJobs({
    queries: ["supervisor logistica", "supervisor operacional", "lider logistica"],
    citySlug: "curitiba,-pr",
    maxTotal: 10
  }),
  collectIndeed()
]);

console.log(`Coletado -> Gupy: ${gupyJobs.length} | LinkedIn: ${linkedInJobs.length} | InfoJobs: ${infoJobsList.length} | Indeed: 0 (${indeedRes.note})`);

// Deduplicação global + filtro de cargo relevante
const seenKeys = new Set();
const allUnique = [];
for (const j of [...gupyJobs, ...linkedInJobs, ...infoJobsList]) {
  const key = (j.url || `${j.platform}|${j.company}|${j.role}`).toLowerCase().trim();
  if (seenKeys.has(key)) continue;
  seenKeys.add(key);
  allUnique.push(j);
}

const relevantJobs = allUnique.filter((j) => isRelevantRole(j.role));
console.log(`Vagas únicas totais: ${allUnique.length} | Aderentes a cargos de liderança/operações: ${relevantJobs.length}\n`);

// 1. Auditoria automática do LinkedIn baseada em TODAS as vagas relevantes encontradas
const audit = buildLinkedInAudit(profile, relevantJobs.length ? relevantJobs : allUnique, taxonomy);
fs.mkdirSync(path.resolve(rootDir, "output"), { recursive: true });
fs.writeFileSync(path.resolve(rootDir, "output/auditoria_linkedin.json"), JSON.stringify(audit, null, 2), "utf-8");

console.log("--- AUDITORIA LINKEDIN (TOP TERMOS DO MERCADO REAL) ---");
for (const t of audit.topTerms.slice(0, 8)) {
  console.log(`  • ${t.term.padEnd(26)} : ${String(t.pct).padStart(3)}% das vagas (${t.count}) ${t.inProfile ? "[OK no perfil]" : "[GAP]"}`);
}
console.log("");

// 2. Pontuação ATS + geração de PDFs sob medida para as melhores vagas
const scored = relevantJobs
  .map((job) => {
    const match = matchAndBuildProfile(profile, job.role, job.description, taxonomy);
    const jobId = buildJobId(job.platform, job.company, job.role, job.url);
    return { ...job, jobId, match };
  })
  .filter((x) => !x.match.disqualified && x.match.atsScore >= minScore)
  .sort((a, b) => b.match.atsScore - a.match.atsScore || b.match.matchedKeywords.length - a.match.matchedKeywords.length);

const selectedForCv = scored.slice(0, maxCvs);
const outCvDir = path.resolve(rootDir, "output/cvs_gerados");
fs.mkdirSync(outCvDir, { recursive: true });

const records = [];
console.log(`--- TOP ${selectedForCv.length} VAGAS QUALIFICADAS (GERANDO CVs SOB MEDIDA) ---`);
for (const item of selectedForCv) {
  const baseName = `CV_${slugify(profile.dados_pessoais.nome_completo)}_${slugify(item.company)}_${slugify(item.role)}`;
  const htmlPath = path.join(outCvDir, `${baseName}.html`);
  const pdfPath = path.join(outCvDir, `${baseName}.pdf`);
  fs.writeFileSync(htmlPath, renderCvHtml(item.match.cvData), "utf-8");

  let finalPdf = null;
  try {
    const res = renderPdfFromHtml(htmlPath, pdfPath);
    if (res.ok) finalPdf = pdfPath;
  } catch {
    // segue sem travar o lote
  }

  console.log(`[ATS ${String(item.match.atsScore).padStart(3)}%] ${item.jobId} | ${item.platform.padEnd(8)} | ${item.company} — ${item.role} (${item.location})`);
  console.log(`           Link: ${item.url}`);
  console.log(`           PDF : ${finalPdf ? path.basename(finalPdf) : "HTML apenas"}`);

  records.push({
    jobId: item.jobId,
    platform: item.platform,
    company: item.company,
    role: item.role,
    model: item.model,
    location: item.location,
    salary: item.salary,
    url: item.url,
    atsScore: item.match.atsScore,
    matchedKeywords: item.match.matchedKeywords,
    missingKeywords: item.match.missingKeywords,
    pdfPath: finalPdf,
    status: finalPdf ? "CV Gerado" : "Nova",
    notes: `Prospectada automaticamente (Fase 2) — Headline: ${item.match.cvData.headline}`
  });
}

const today = new Date().toISOString().slice(0, 10);
const snapshotPath = path.resolve(rootDir, `output/vagas_prospectadas_${today}.json`);
fs.writeFileSync(snapshotPath, JSON.stringify({ date: today, tokensUsed: 0, totalCollected: allUnique.length, qualified: records }, null, 2), "utf-8");

if (syncSheets) {
  const sheetsCfg = loadSheetsConfig(rootDir, args["sheet-id"]);
  const syncVagas = syncJobsToSheets(records, {
    spreadsheetId: sheetsCfg.spreadsheet_id,
    tabName: sheetsCfg.tab_vagas,
    candidateId: profile.candidato_id,
    dryRun
  });
  console.log(`\n[SHEETS VAGAS] ${JSON.stringify(syncVagas)}`);

  if (!dryRun) {
    const syncAudit = syncLinkedInAuditToSheets(audit, { rootDir, spreadsheetId: sheetsCfg.spreadsheet_id });
    console.log(`[SHEETS AUDITORIA LINKEDIN] ${JSON.stringify(syncAudit)}`);
  }
}

console.log(`\nConcluído! Snapshot salvo em ${snapshotPath} | Tokens consumidos: 0`);
