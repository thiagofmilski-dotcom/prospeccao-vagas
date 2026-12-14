import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { matchAndBuildProfile, loadTaxonomy, normalizeText } from "../../packages/engine/ats-matcher.mjs";
import {
  AVAILABLE_TEMPLATES,
  validateCvData,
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

test("validateCvData valida estrutura mínima sem exigir experiências para Primeiro Emprego", () => {
  assert.throws(() => validateCvData(null), TypeError);
  assert.throws(() => validateCvData({}), TypeError);
  assert.throws(() => validateCvData({ dados_pessoais: { nome_completo: "   " } }), TypeError);
  assert.throws(() => validateCvData({ dados_pessoais: { nome_completo: "Ana" }, experiencias: "invalido" }), TypeError);

  // Primeiro Emprego válido sem experiencias
  assert.doesNotThrow(() =>
    validateCvData({
      journey_type: "first_job",
      dados_pessoais: { nome_completo: "Ana Beatriz Oliveira" },
      experiencias: []
    })
  );
});

test("Obrigatório 7: HTML escapa acentuação, caracteres especiais e tentativas de injeção XSS + inclui regras de paginação", () => {
  const res = matchAndBuildProfile(EXPERIENCED_PROFILE, "Supervisor de Logística", "Estoque e WMS", taxonomy);
  assert.throws(() => renderCvHtml(res.cvData, { templateId: "inexistente" }), /Molde inválido/);

  const xssData = structuredClone(res.cvData);
  xssData.dados_pessoais.nome_completo = `João D'Ávila & Cia <script>alert("xss")</script>`;
  xssData.resumo = `Atuação em logística & expedição (<img src=x onerror=alert(1)>), 100% foco em "qualidade" e gestão de ç/ã/õ/é.`;
  const html = renderCvHtml(xssData, { templateId: "executivo" });

  assert.ok(!html.includes("<script>alert"), "HTML não deve permitir <script>");
  assert.ok(!html.includes("<img src=x"), "HTML não deve permitir <img onerror>");
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&#39;"));
  assert.ok(html.includes("&amp;"));
  assert.ok(html.includes("&quot;qualidade&quot;"));
  assert.ok(html.includes("ç/ã/õ/é"));

  // Regras CSS de paginação e controle de quebra de seção presentes
  assert.ok(html.includes("break-after: avoid"));
  assert.ok(html.includes("break-inside: avoid"));
  assert.ok(html.includes("orphans: 2"));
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

      assert.ok(!/<table\b/i.test(html), `Molde ${c.templateId} não deve usar <table> para layout`);
      assert.ok(!/<img\b/i.test(html), `Molde ${c.templateId} não deve depender de <img> para conteúdo`);
      assert.ok(html.includes(`data-template="${c.templateId}"`));

      // Testa também caminho com espaços e acentuação via pathToFileURL
      const htmlPath = path.join(tmpDir, `currículo teste ${c.templateId}.html`);
      const pdfPath = path.join(tmpDir, `currículo teste ${c.templateId}.pdf`);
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
          `Molde "${c.templateId}": texto extraído do PDF não contém "${expected}".`
        );
      }
      for (const forbidden of c.forbiddenTokens) {
        assert.ok(
          !normExtracted.includes(forbidden),
          `Molde "${c.templateId}": não deveria conter "${forbidden}"`
        );
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Obrigatório 8: PDF com conteúdo extenso, acentuação e caracteres especiais pagina em múltiplas páginas sem perda de dados", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "prospeccao-multipage-"));
  try {
    const longExperiences = Array.from({ length: 10 }, (_, idx) => ({
      periodo: `${2014 + idx} – ${2015 + idx}`,
      empresa: `Indústria & Logística São José #${idx + 1}`,
      titulo: `Gestor de Operações & Qualidade — Unidade ${idx + 1}`,
      bullets: [
        {
          texto: `Coordenação operacional completa da unidade ${idx + 1} com foco em expedição, inventário cíclico, notas fiscais (NF-e), redução de avarias e indicadores gerenciais em Power BI & Excel.`
        },
        {
          texto: `Revisão de processos logísticos com metodologias Lean/PDCA/Kaizen, padronização de docas, controle orçamentário e atendimento a auditorias técnicas da operação ${idx + 1}.`
        },
        {
          texto: `Treinamento técnico de equipes operacionais, gestão de escalas, roteirização regional e acompanhamento de SLA junto a transportadoras parceiras na etapa ${idx + 1}.`
        }
      ]
    }));

    const longCvData = {
      journey_type: "specialist_manager",
      dados_pessoais: {
        nome_completo: "Helena Conceição Araújo & Silva",
        cidade_uf: "São Paulo – SP",
        telefone: "(11) 99999-8888",
        email: "helena.araujo@exemplo.test",
        idiomas_resumo: "Inglês Fluente • Espanhol Avançado",
        mobilidade_resumo: "CNH B • Disponibilidade Nacional"
      },
      headline: "Diretora de Operações, Supply Chain & Melhoria Contínua",
      resumo: "Executiva com trajetória extensa em operações logísticas de grande porte, reestruturação de centros de distribuição, governança de indicadores, gestão orçamentária e transformação de processos com foco em eficiência e qualidade.",
      experiencias: longExperiences,
      formacao: [
        { periodo: "2010 – 2014", titulo: "Engenharia de Produção", instituicao: "Universidade Modelo" }
      ],
      cursos: [
        { periodo: "2023", titulo: "Lean Six Sigma Black Belt (120h)", instituicao: "Instituto Exemplo" }
      ],
      competencias_grupos: [
        { label: "Gestão & Sistemas", itens: ["Supply Chain", "Power BI", "SAP Ariba", "Lean / PDCA / Kaizen"] }
      ]
    };

    const html = renderCvHtml(longCvData, { templateId: "executivo" });
    const htmlPath = path.join(tmpDir, "cv-extenso-acentuação.html");
    const pdfPath = path.join(tmpDir, "cv-extenso-acentuação.pdf");
    fs.writeFileSync(htmlPath, html, "utf-8");

    const pdfRes = renderPdfFromHtml(htmlPath, pdfPath);
    assert.equal(pdfRes.ok, true);

    const extracted = extractPdfInfo(pdfPath);
    assert.equal(extracted.headerValid, true);
    assert.ok(extracted.pageCount >= 2, `Esperado PDF multipágina (>= 2 páginas), obteve ${extracted.pageCount}`);

    const norm = normalizeText(extracted.text);
    // Verifica integridade tanto do topo (página 1) quanto do final (última página)
    assert.ok(norm.includes("helena conceicao araujo"));
    assert.ok(norm.includes("industria logistica sao jose #1"));
    assert.ok(norm.includes("industria logistica sao jose #10"));
    assert.ok(norm.includes("lean six sigma black belt"));
    assert.ok(norm.includes("sap ariba"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
