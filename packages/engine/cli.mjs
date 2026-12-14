import fs from "node:fs";
import path from "node:path";
import { matchAndBuildProfile } from "./ats-matcher.mjs";
import { renderCvHtml, renderPdfFromHtml } from "./cv-renderer.mjs";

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
    .slice(0, 50);
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] || "generate";

if (cmd !== "generate") {
  console.error("Uso: node packages/engine/cli.mjs generate --job <arquivo.txt> --company <Empresa> --role <Cargo> [--platform LinkedIn]");
  process.exit(1);
}

const rootDir = process.cwd();
const profilePath = path.resolve(rootDir, args.profile || "data/perfil-mestre.local.json");
const jobFilePath = path.resolve(rootDir, args.job || "data/exemplo-vaga.txt");

if (!fs.existsSync(profilePath)) {
  console.error(`Perfil Mestre não encontrado: ${profilePath}`);
  process.exit(1);
}
if (!fs.existsSync(jobFilePath)) {
  console.error(`Arquivo de descrição da vaga não encontrado: ${jobFilePath}`);
  process.exit(1);
}

const profile = JSON.parse(fs.readFileSync(profilePath, "utf-8"));
const jobDescription = fs.readFileSync(jobFilePath, "utf-8");
const company = args.company || "Empresa";
const role = args.role || "Vaga";
const platform = args.platform || "LinkedIn";

const result = matchAndBuildProfile(profile, role, jobDescription);
const outDir = path.resolve(rootDir, "output/cvs_gerados");
fs.mkdirSync(outDir, { recursive: true });

const baseName = `CV_${slugify(profile.dados_pessoais.nome_completo)}_${slugify(company)}_${slugify(role)}`;
const htmlPath = path.join(outDir, `${baseName}.html`);
const pdfPath = path.join(outDir, `${baseName}.pdf`);
const reportPath = path.join(outDir, `${baseName}.ats.json`);

const html = renderCvHtml(result.cvData);
fs.writeFileSync(htmlPath, html, "utf-8");

let pdfStatus = { ok: false, reason: "PDF ignorado (--no-pdf)" };
if (args["no-pdf"] !== "true") {
  try {
    pdfStatus = renderPdfFromHtml(htmlPath, pdfPath);
  } catch (err) {
    pdfStatus = { ok: false, reason: err.message };
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  tokensUsed: 0,
  platform,
  company,
  role,
  atsScore: result.atsScore,
  matchedKeywords: result.matchedKeywords,
  missingKeywords: result.missingKeywords,
  selectedHeadline: result.cvData.headline,
  htmlPath,
  pdfPath: pdfStatus.ok ? pdfPath : null
};

fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf-8");

console.log("=== MOTOR ZERO-TOKEN — RESULTADO ===");
console.log(`Tokens consumidos : 0`);
console.log(`Empresa / Cargo   : ${company} — ${role} (${platform})`);
console.log(`Score ATS         : ${result.atsScore}% (${result.matchedKeywords.length}/${result.totalJobKeywords} termos)`);
console.log(`Match             : ${result.matchedKeywords.join(", ") || "-"}`);
console.log(`Gaps (faltantes)  : ${result.missingKeywords.join(", ") || "Nenhum!"}`);
console.log(`Headline escolhida: ${result.cvData.headline}`);
console.log(`HTML gerado       : ${htmlPath}`);
console.log(`PDF gerado        : ${pdfStatus.ok ? pdfPath : `Não gerado (${pdfStatus.reason})`}`);
