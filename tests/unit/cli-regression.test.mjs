import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { EXPERIENCED_PROFILE, FIRST_JOB_PROFILE } from "../fixtures/profiles.mjs";

const ROOT = process.cwd();
const CLI_PATH = path.resolve(ROOT, "packages/engine/cli.mjs");

test("Obrigatório 9: Retrocompatibilidade da CLI nos modos generate e batch com perfis anonimizados", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "prospeccao-cli-test-"));

  try {
    const expProfilePath = path.join(tmpDir, "profile-exp.json");
    const firstJobProfilePath = path.join(tmpDir, "profile-first.json");
    const jobTxtPath = path.join(tmpDir, "vaga.txt");
    const batchJsonPath = path.join(tmpDir, "lote.json");

    fs.writeFileSync(expProfilePath, JSON.stringify(EXPERIENCED_PROFILE), "utf-8");
    fs.writeFileSync(firstJobProfilePath, JSON.stringify(FIRST_JOB_PROFILE), "utf-8");
    fs.writeFileSync(
      jobTxtPath,
      "Supervisor de Logística para gestão de estoque, recebimento, expedição, WMS, Power BI e Lean/PDCA. Requisitos: CNH B e Ensino Superior.",
      "utf-8"
    );
    fs.writeFileSync(
      batchJsonPath,
      JSON.stringify([
        {
          platform: "LinkedIn",
          company: "Empresa Retrocomp A",
          role: "Supervisor de Logística",
          model: "Presencial",
          location: "Curitiba - PR",
          description: "Estoque, WMS, Power BI, recebimento, expedição e Lean/PDCA."
        },
        {
          platform: "InfoJobs",
          company: "Empresa Retrocomp B",
          role: "Apoio Logístico",
          model: "Presencial",
          location: "Curitiba - PR",
          description: "Vaga exclusiva para estágio em logística."
        }
      ]),
      "utf-8"
    );

    // 1. Modo generate com flags legadas (--job, --company, --role, --platform, --no-pdf)
    const genOut = execFileSync(
      process.execPath,
      [
        CLI_PATH,
        "generate",
        "--profile", expProfilePath,
        "--job", jobTxtPath,
        "--company", "Empresa Retrocomp",
        "--role", "Supervisor de Logistica",
        "--platform", "LinkedIn",
        "--no-pdf"
      ],
      { cwd: ROOT, encoding: "utf-8" }
    );
    assert.match(genOut, /CV GERADO/);
    assert.match(genOut, /Tokens consumidos: 0/);
    assert.match(genOut, /LGPD Art\. 20/);

    // Valida relatório JSON gerado preservando contrato legado (atsScore) + novos campos (indicators, analysisCoverage)
    const expectedReport = path.resolve(
      ROOT,
      "output/cvs_gerados/CV_carlos-eduardo-nogueira_empresa-retrocomp_supervisor-de-logistica.ats.json"
    );
    assert.ok(fs.existsSync(expectedReport), "Relatório .ats.json deve ser gerado");
    const reportJson = JSON.parse(fs.readFileSync(expectedReport, "utf-8"));
    assert.equal(typeof reportJson.atsScore, "number");
    assert.ok(reportJson.indicators.professionalCompatibility);
    assert.ok(reportJson.indicators.requirementsCompatibility);
    assert.ok(reportJson.indicators.documentQuality);
    assert.ok(reportJson.analysisCoverage);

    // 2. Modo batch preservando corte mínimo e descarte por exclusão na descrição
    const batchOut = execFileSync(
      process.execPath,
      [
        CLI_PATH,
        "batch",
        "--profile", expProfilePath,
        "--file", batchJsonPath,
        "--min-score", "60",
        "--no-pdf"
      ],
      { cwd: ROOT, encoding: "utf-8" }
    );
    assert.match(batchOut, /1 currículo\(s\) gerado\(s\)/);
    assert.match(batchOut, /1 vaga\(s\) descartada\(s\)/);
    assert.match(batchOut, /DESCARTADA - filtro: estágio/);

    // 3. Modo generate com Primeiro Emprego (seleção automática do molde primeiro-emprego)
    const firstOut = execFileSync(
      process.execPath,
      [
        CLI_PATH,
        "generate",
        "--profile", firstJobProfilePath,
        "--job", jobTxtPath,
        "--company", "Empresa Jovem",
        "--role", "Estagio em Logistica",
        "--platform", "Gupy",
        "--no-pdf"
      ],
      { cwd: ROOT, encoding: "utf-8" }
    );
    assert.match(firstOut, /Molde\s*:\s*primeiro-emprego/);

    // Limpa artefatos de teste gerados em output/cvs_gerados
    for (const prefix of [
      "CV_carlos-eduardo-nogueira_empresa-retrocomp_supervisor-de-logistica",
      "CV_carlos-eduardo-nogueira_empresa-retrocomp-a_supervisor-de-logistica",
      "CV_ana-beatriz-oliveira_empresa-jovem_estagio-em-logistica"
    ]) {
      for (const ext of [".html", ".pdf", ".ats.json"]) {
        const f = path.resolve(ROOT, "output/cvs_gerados", `${prefix}${ext}`);
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
