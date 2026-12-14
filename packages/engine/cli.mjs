import fs from "node:fs";
import path from "node:path";
import { loadTaxonomy, matchAndBuildProfile } from "./ats-matcher.mjs";
import { AVAILABLE_TEMPLATES, renderCvHtml, renderPdfFromHtml } from "./cv-renderer.mjs";
import { buildJobId, loadSheetsConfig, syncJobsToSheets } from "./sheets-sync.mjs";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      args[key] = val;
    } else {
      args._.push(a);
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

function processSingleJob(profile, taxonomy, job, options) {
  const { outDir, minScore, generatePdf, templateId } = options;
  const company = job.company || "Empresa";
  const role = job.role || "Vaga";
  const platform = job.platform || "LinkedIn";
  const url = job.url || "";
  const jobId = job.jobId || buildJobId(platform, company, role, url);

  const result = matchAndBuildProfile(profile, role, job.description || "", {
    taxonomy,
    jobMeta: { model: job.model, location: job.location }
  });
  const qualified = !result.disqualified && result.atsScore >= minScore;

  let htmlPath = null;
  let pdfPath = null;
  let pdfStatus = { ok: false, reason: "Vaga abaixo do corte ou desqualificada" };
  const usedTemplate = templateId || (
    result.journeyType === "first_job" && (!result.cvData.experiencias || result.cvData.experiencias.length === 0)
      ? "primeiro-emprego"
      : "executivo"
  );

  if (qualified) {
    fs.mkdirSync(outDir, { recursive: true });
    const baseName = `CV_${slugify(profile.dados_pessoais?.nome_completo || "candidato")}_${slugify(company)}_${slugify(role)}`;
    htmlPath = path.join(outDir, `${baseName}.html`);
    const targetPdf = path.join(outDir, `${baseName}.pdf`);
    const reportPath = path.join(outDir, `${baseName}.ats.json`);

    fs.writeFileSync(htmlPath, renderCvHtml(result.cvData, { templateId: usedTemplate }), "utf-8");

    if (generatePdf) {
      try {
        pdfStatus = renderPdfFromHtml(htmlPath, targetPdf);
        if (pdfStatus.ok) pdfPath = targetPdf;
      } catch (err) {
        pdfStatus = { ok: false, reason: err.message };
      }
    } else {
      pdfStatus = { ok: false, reason: "Ignorado (--no-pdf)" };
    }

    const report = {
      jobId,
      generatedAt: new Date().toISOString(),
      tokensUsed: 0,
      scoringVersion: result.scoringVersion,
      disclaimer: result.disclaimer,
      journeyType: result.journeyType,
      templateId: usedTemplate,
      taxonomyNiche: result.taxonomyNiche,
      platform,
      company,
      role,
      url,
      analysisCoverage: result.analysisCoverage,
      indicators: result.indicators,
      atsScore: result.atsScore,
      matchedKeywords: result.matchedKeywords,
      missingKeywords: result.missingKeywords,
      unconfirmedKeywords: result.unconfirmedKeywords,
      selectedHeadline: result.cvData.headline,
      htmlPath,
      pdfPath
    };
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf-8");
  }

  let status = "CV Gerado";
  let notes = "";
  if (result.disqualified) {
    status = "Descartada";
    notes = `Excluída por filtro: ${result.excludedHits.join(", ")}`;
  } else if (!qualified) {
    status = "Descartada";
    notes = `Compatibilidade (${result.atsScore}%) abaixo do mínimo (${minScore}%)`;
  }

  return {
    jobId,
    platform,
    company,
    role,
    model: job.model || "Presencial",
    location: job.location || "",
    salary: job.salary || "",
    url,
    scoringVersion: result.scoringVersion,
    disclaimer: result.disclaimer,
    indicators: result.indicators,
    atsScore: result.atsScore,
    totalJobKeywords: result.totalJobKeywords,
    matchedKeywords: result.matchedKeywords,
    missingKeywords: result.missingKeywords,
    disqualified: result.disqualified,
    excludedHits: result.excludedHits,
    qualified,
    templateId: usedTemplate,
    selectedHeadline: result.cvData.headline,
    htmlPath,
    pdfPath,
    pdfStatus,
    status,
    notes
  };
}

// ---- Execução CLI ----
const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] || "generate";

if (!["generate", "batch"].includes(cmd)) {
  console.error("Comandos disponíveis:");
  console.error(`  node packages/engine/cli.mjs generate --job <arquivo.txt> --company <Empresa> --role <Cargo> [--platform LinkedIn] [--template ${AVAILABLE_TEMPLATES.join("|")}] [--sync-sheets] [--dry-run]`);
  console.error(`  node packages/engine/cli.mjs batch --file <lote.json> [--min-score 65] [--template ${AVAILABLE_TEMPLATES.join("|")}] [--sync-sheets] [--dry-run]`);
  process.exit(1);
}

const templateId = args.template || null;
if (templateId && !AVAILABLE_TEMPLATES.includes(templateId)) {
  console.error(`Molde inválido "${templateId}". Opções válidas: ${AVAILABLE_TEMPLATES.join(", ")}`);
  process.exit(1);
}

const rootDir = process.cwd();
const profilePath = path.resolve(rootDir, args.profile || "data/perfil-mestre.local.json");
const taxonomyPath = args.taxonomy ? path.resolve(rootDir, args.taxonomy) : undefined;

if (!fs.existsSync(profilePath)) {
  console.error(`Perfil Mestre não encontrado: ${profilePath}`);
  process.exit(1);
}

const profile = JSON.parse(fs.readFileSync(profilePath, "utf-8"));
const taxonomy = loadTaxonomy(taxonomyPath);
const minScore = Number(args["min-score"] ?? (cmd === "batch" ? 65 : 0));
const generatePdf = args["no-pdf"] !== "true";
const outDir = path.resolve(rootDir, "output/cvs_gerados");

let jobs = [];
if (cmd === "generate") {
  const jobFilePath = path.resolve(rootDir, args.job || "data/exemplo-vaga.txt");
  if (!fs.existsSync(jobFilePath)) {
    console.error(`Arquivo de descrição da vaga não encontrado: ${jobFilePath}`);
    process.exit(1);
  }
  jobs = [
    {
      company: args.company || "Empresa",
      role: args.role || "Vaga",
      platform: args.platform || "LinkedIn",
      model: args.model || "Presencial",
      location: args.location || "",
      salary: args.salary || "",
      url: args.url || "",
      description: fs.readFileSync(jobFilePath, "utf-8")
    }
  ];
} else {
  const batchFilePath = path.resolve(rootDir, args.file || "data/exemplo-lote-vagas.json");
  if (!fs.existsSync(batchFilePath)) {
    console.error(`Arquivo de lote não encontrado: ${batchFilePath}`);
    process.exit(1);
  }
  const parsed = JSON.parse(fs.readFileSync(batchFilePath, "utf-8"));
  jobs = Array.isArray(parsed) ? parsed : (parsed.vagas || []);
}

console.log(`=== MOTOR ZERO-TOKEN (${cmd.toUpperCase()}) ===`);
console.log(`Taxonomia         : ${taxonomy.name} (${taxonomy.keywords.length} termos)`);
console.log(`Total de vagas    : ${jobs.length} | Corte mínimo: ${minScore}% | Molde: ${templateId || "auto"} | Tokens usados: 0\n`);

const processed = [];
for (const job of jobs) {
  const res = processSingleJob(profile, taxonomy, job, { outDir, minScore, generatePdf, templateId });
  processed.push(res);

  const ind = res.indicators;
  const fmtScore = (s) => (s === null || s === undefined ? "N/A" : `${s}%`);
  const badge = res.disqualified
    ? `[DESCARTADA - filtro: ${res.excludedHits.join(", ")}]`
    : res.qualified
      ? `[CV GERADO - Prof ${fmtScore(ind.professionalCompatibility.score)} | Req ${fmtScore(ind.requirementsCompatibility.score)} | Doc ${fmtScore(ind.documentQuality.score)}]`
      : `[ABAIXO DO CORTE - Prof ${fmtScore(ind.professionalCompatibility.score)}]`;

  console.log(`${badge} ${res.jobId} | ${res.platform} | ${res.company} — ${res.role}`);
  if (res.qualified) {
    console.log(`   Molde    : ${res.templateId} | Headline: ${res.selectedHeadline}`);
    console.log(`   Match    : ${res.matchedKeywords.length}/${res.totalJobKeywords} termos | Gaps: ${res.missingKeywords.join(", ") || "Nenhum"}`);
    console.log(`   PDF      : ${res.pdfPath || `Não gerado (${res.pdfStatus.reason})`}`);
  }
}

const totalQualified = processed.filter((p) => p.qualified).length;
const totalDiscarded = processed.length - totalQualified;
console.log(`\nResumo: ${totalQualified} currículo(s) gerado(s) | ${totalDiscarded} vaga(s) descartada(s) | Tokens consumidos: 0`);
console.log(`Aviso: ${processed[0]?.disclaimer || ""}`);

if (args["sync-sheets"] === "true") {
  const sheetsCfg = loadSheetsConfig(rootDir, args["sheet-id"]);
  const dryRun = args["dry-run"] === "true";
  const syncRes = syncJobsToSheets(processed, {
    spreadsheetId: sheetsCfg.spreadsheet_id,
    tabName: sheetsCfg.tab_vagas,
    candidateId: profile.candidato_id || sheetsCfg.default_candidate_id,
    dryRun
  });

  if (!syncRes.ok) {
    console.error(`Erro ao sincronizar com Google Sheets: ${syncRes.reason}`);
    process.exit(1);
  }
  if (dryRun) {
    console.log(`[DRY-RUN SHEETS] Validado contra a planilha real: ${syncRes.wouldAppend} linha(s) pronta(s) para envio, ${syncRes.skipped} duplicata(s) ignorada(s).`);
  } else {
    console.log(`[GOOGLE SHEETS] Sincronizado! ${syncRes.appended} vaga(s) adicionada(s), ${syncRes.skipped} duplicata(s) ignorada(s).`);
  }
}
