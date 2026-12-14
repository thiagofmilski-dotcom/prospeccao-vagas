import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

/**
 * Conector Zero-Token: sincroniza vagas e currículos gerados diretamente
 * na aba "Vagas" do Google Sheets com deduplicação automática (idempotente).
 */

export function loadSheetsConfig(rootDir, overrideSheetId = null) {
  const localPath = path.resolve(rootDir, "config/sheets.local.json");
  let cfg = {
    spreadsheet_id: overrideSheetId || "",
    tab_vagas: "Vagas",
    default_candidate_id: "CAND-001"
  };

  if (fs.existsSync(localPath)) {
    const fileCfg = JSON.parse(fs.readFileSync(localPath, "utf-8"));
    cfg = { ...cfg, ...fileCfg };
  }
  if (overrideSheetId) {
    cfg.spreadsheet_id = overrideSheetId;
  }
  return cfg;
}

export function buildJobId(platform, company, role, url = "") {
  const basis = url && url.trim()
    ? url.trim().toLowerCase()
    : `${platform}|${company}|${role}`.toLowerCase();
  const hash = crypto.createHash("sha1").update(basis).digest("hex").slice(0, 8).toUpperCase();
  return `VAG-${hash}`;
}

function runGsheets(args) {
  // No Windows, gsheets.cmd precisa ser invocado via cmd.exe ou shell
  const isWin = process.platform === "win32";
  if (isWin) {
    return execFileSync("cmd.exe", ["/c", "gsheets", ...args], {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 25000
    });
  }
  return execFileSync("gsheets", args, {
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 25000
  });
}

/**
 * Lê IDs e Links já existentes na aba Vagas para evitar duplicatas.
 */
export function fetchExistingJobKeys(spreadsheetId, tabName = "Vagas") {
  const raw = runGsheets(["readonly", "read", spreadsheetId, `${tabName}!A2:J1000`, "--json"]);
  let rows = [];
  try {
    const parsed = JSON.parse(raw);
    rows = Array.isArray(parsed) ? parsed : (parsed.values || parsed.rows || []);
  } catch {
    rows = [];
  }

  const existingIds = new Set();
  const existingUrls = new Set();

  for (const row of rows) {
    if (row[0]) existingIds.add(String(row[0]).trim());
    if (row[9]) existingUrls.add(String(row[9]).trim().toLowerCase());
  }
  return { existingIds, existingUrls, count: rows.length };
}

/**
 * Converte um registro do motor para a linha exata das 17 colunas (A..Q) da aba Vagas.
 */
export function toSheetRow(record, candidateId = "CAND-001") {
  const today = new Date().toISOString().slice(0, 10);
  const jobId = record.jobId || buildJobId(record.platform, record.company, record.role, record.url);
  const pdfFileName = record.pdfPath ? path.basename(record.pdfPath) : "";

  return [
    jobId,
    candidateId,
    today,
    record.platform || "Outro",
    record.company || "",
    record.role || "",
    record.model || "Presencial",
    record.location || "",
    record.salary || "",
    record.url || "",
    String(record.atsScore ?? 0),
    (record.matchedKeywords || []).join("; "),
    (record.missingKeywords || []).join("; "),
    pdfFileName,
    record.status || (record.disqualified ? "Descartada" : (pdfFileName ? "CV Gerado" : "Nova")),
    "",
    record.notes || ""
  ];
}

/**
 * Envia um lote de vagas novas para o Google Sheets (pula automaticamente duplicadas).
 */
export function syncJobsToSheets(records, { spreadsheetId, tabName = "Vagas", candidateId = "CAND-001", dryRun = false }) {
  if (!spreadsheetId) {
    return { ok: false, reason: "spreadsheet_id não configurado em config/sheets.local.json" };
  }

  const { existingIds, existingUrls } = fetchExistingJobKeys(spreadsheetId, tabName);
  const rowsToAppend = [];
  const skipped = [];

  for (const rec of records) {
    const jobId = rec.jobId || buildJobId(rec.platform, rec.company, rec.role, rec.url);
    const normUrl = (rec.url || "").trim().toLowerCase();

    if (existingIds.has(jobId) || (normUrl && existingUrls.has(normUrl))) {
      skipped.push({ jobId, company: rec.company, role: rec.role, reason: "Já existe na planilha" });
      continue;
    }

    existingIds.add(jobId);
    if (normUrl) existingUrls.add(normUrl);
    rowsToAppend.push(toSheetRow({ ...rec, jobId }, candidateId));
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      wouldAppend: rowsToAppend.length,
      skipped: skipped.length,
      previewRows: rowsToAppend
    };
  }

  if (rowsToAppend.length === 0) {
    return { ok: true, dryRun: false, appended: 0, skipped: skipped.length };
  }

  const tmpBatchPath = path.join(os.tmpdir(), `prospeccao_sheets_batch_${Date.now()}.json`);
  const ops = [
    {
      op: "append",
      range: `${tabName}!A1`,
      data: rowsToAppend
    }
  ];

  fs.writeFileSync(tmpBatchPath, JSON.stringify(ops, null, 2), "utf-8");
  try {
    runGsheets(["mutate", "batch", spreadsheetId, "-f", tmpBatchPath]);
  } finally {
    if (fs.existsSync(tmpBatchPath)) fs.unlinkSync(tmpBatchPath);
  }

  return {
    ok: true,
    dryRun: false,
    appended: rowsToAppend.length,
    skipped: skipped.length
  };
}
