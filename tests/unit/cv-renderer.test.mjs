import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { matchAndBuildProfile, loadTaxonomy, normalizeText } from "../../packages/engine/ats-matcher.mjs";
import {
  AVAILABLE_TEMPLATES,
  renderCvHtml,
  renderPdfFromHtml
} from "../../packages/engine/cv-renderer.mjs";
import { extractPdfInfo } from "../helpers/pdf-text-extractor.mjs";
import {
  EXPERIENCED_PROFILE,
  OPERATIONAL_PROFILE,
  FIRST_JOB_PROFILE
} from "../fixtures/profiles.mjs";

const taxonomy = loadTaxonomy();

test("AVAILABLE_TEMPLATES contém exatamente os 5 moldes exigidos", () => {
  assert.deepEqual(AVAILABLE_TEMPLATES, [
    "executivo",
    "moderno",
    "compacto",
    "operacional",
    "primeiro-emprego"
  ]);
});

test("renderCvHtml rejeita molde inválido e faz escape seguro contra HTML/XSS", () => {
  const res = matchAndBuildProfile(EXPERIENCED_PROFILE, "Supervisor de Logística", "Estoque e WMS", taxonomy);
  assert.throws(() => renderCvHtml(res.cvData, { templateId: "inexistente" }), /Molde inválido/);

  const xssData = structuredClone(res.cvData);
  xssData.dados_pessoais.nome_completo = 'Carlos <script>alert("x")</script>';
  const html = renderCvHtml(xssData, { templateId: "executivo" });
  assert.ok(!html.includes("<script>alert"), "HTML não deve permitir injeção de script");
  assert.ok(html.includes("&lt;script&gt;"));
});

test("Todos os 5 moldes geram PDFs válidos com extração textual real, seções obrigatórias e integridade dos dados", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "prospeccao-pdf-test-"));

  try {
    const cases = [
      {
        templateId: "executivo",
        profile: EXPERIENCED_PROFILE,
        jobTitle: "Supervisor de Logística",
        jobDesc: "Gestão de estoque, recebimento, expedição, WMS, Power BI e Lean/PDCA.",
        expectedTokens: [
          "carlos eduardo nogueira",
          "resumo profissional",
          "experiencia profissional",
          "distribuidora alfa exemplo",
          "formacao academica",
          "bacharelado em administracao",
          "competencias"
        ],
        forbiddenTokens: []
      },
      {
        templateId: "moderno",
        profile: EXPERIENCED_PROFILE,
        jobTitle: "Gestor de Supply Chain",
        jobDesc: "Supply chain, transportes, pátio, docas, PDCA, custos e Power BI.",
        expectedTokens: [
          "carlos eduardo nogueira",
          "resumo profissional",
          "experiencia profissional",
          "distribuidora alfa exemplo",
          "formacao academica",
          "competencias"
        ],
        forbiddenTokens: []
      },
      {
        templateId: "compacto",
        profile: EXPERIENCED_PROFILE,
        jobTitle: "Supervisor Operacional",
        jobDesc: "Liderança de equipes, WMS, inventário, custos e indicadores Power BI.",
        expectedTokens: [
          "carlos eduardo nogueira",
          "resumo profissional",
          "experiencia profissional",
          "formacao academica",
          "competencias"
        ],
        forbiddenTokens: []
      },
      {
        templateId: "operacional",
        profile: OPERATIONAL_PROFILE,
        jobTitle: "Operador Logístico",
        jobDesc: "Recebimento, conferência de notas fiscais, controle de estoque e separação.",
        expectedTokens: [
          "marcos vinicius pereira",
          "objetivo profissional",
          "competencias praticas e diferenciais",
          "experiencia profissional",
          "supermercado modelo ltda",
          "formacao academica",
          "cursos e certificacoes",
          "senai exemplo"
        ],
        forbiddenTokens: []
      },
      {
        templateId: "primeiro-emprego",
        profile: FIRST_JOB_PROFILE,
        jobTitle: "Estágio em Logística",
        jobDesc: "Estágio em controle de estoque, organização de processos e Excel.",
        expectedTokens: [
          "ana beatriz oliveira",
          "objetivo profissional",
          "formacao academica",
          "tecnologo em logistica",
          "cursos e certificacoes",
          "fundacao bradesco",
          "projetos e atividades extracurriculares",
          "simulacao de controle de estoque em planilha",
          "competencias confirmadas"
        ],
        forbiddenTokens: ["experiencia profissional"]
      }
    ];

    for (const c of cases) {
      const match = matchAndBuildProfile(c.profile, c.jobTitle, c.jobDesc, taxonomy);
      const html = renderCvHtml(match.cvData, { templateId: c.templateId });

      // Garante coluna única e ausência de imagens/tabelas estruturais no HTML
      assert.ok(!/<table\b/i.test(html), `Molde ${c.templateId} não deve usar <table> para layout`);
      assert.ok(!/<img\b/i.test(html), `Molde ${c.templateId} não deve depender de <img> para conteúdo`);
      assert.ok(html.includes(`data-template="${c.templateId}"`));

      const htmlPath = path.join(tmpDir, `cv-${c.templateId}.html`);
      const pdfPath = path.join(tmpDir, `cv-${c.templateId}.pdf`);
      fs.writeFileSync(htmlPath, html, "utf-8");

      const pdfRes = renderPdfFromHtml(htmlPath, pdfPath);
      assert.equal(pdfRes.ok, true, `Falha ao gerar PDF do molde ${c.templateId}: ${pdfRes.reason || ""}`);

      const extracted = extractPdfInfo(pdfPath);
      assert.equal(extracted.headerValid, true, `PDF inválido para molde ${c.templateId}`);
      assert.ok(extracted.pageCount >= 1, `PDF sem páginas para molde ${c.templateId}`);
      assert.ok(extracted.text.length > 250, `Texto extraído muito curto (${extracted.text.length}) no molde ${c.templateId}`);

      const normExtracted = normalizeText(extracted.text);
      for (const expected of c.expectedTokens) {
        assert.ok(
          normExtracted.includes(expected),
          `Molde "${c.templateId}": texto extraído do PDF não contém "${expected}". Trecho: ${normExtracted.slice(0, 350)}`
        );
      }
      for (const forbidden of c.forbiddenTokens) {
        assert.ok(
          !normExtracted.includes(forbidden),
          `Molde "${c.templateId}": não deveria conter "${forbidden}" (evita seção vazia/inventada)`
        );
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
