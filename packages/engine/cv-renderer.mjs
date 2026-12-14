import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

export const RENDERER_VERSION = "2.1.0";
export const AVAILABLE_TEMPLATES = [
  "executivo",
  "moderno",
  "compacto",
  "operacional",
  "primeiro-emprego"
];

function esc(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Valida a estrutura mínima de `cvData` sem exigir campos incompatíveis com Primeiro Emprego
 * (ex.: `experiencias` pode ser vazio ou omitido).
 */
export function validateCvData(cvData) {
  if (!cvData || typeof cvData !== "object" || Array.isArray(cvData)) {
    throw new TypeError("cvData deve ser um objeto válido.");
  }
  if (!cvData.dados_pessoais || typeof cvData.dados_pessoais !== "object" || Array.isArray(cvData.dados_pessoais)) {
    throw new TypeError("cvData.dados_pessoais deve ser um objeto válido.");
  }
  if (typeof cvData.dados_pessoais.nome_completo !== "string" || !cvData.dados_pessoais.nome_completo.trim()) {
    throw new TypeError("cvData.dados_pessoais.nome_completo é obrigatório e deve ser texto não vazio.");
  }

  const optionalArrays = [
    "experiencias",
    "formacao",
    "cursos",
    "projetos",
    "atividades_extracurriculares",
    "competencias_grupos"
  ];
  for (const field of optionalArrays) {
    if (cvData[field] !== undefined && !Array.isArray(cvData[field])) {
      throw new TypeError(`cvData.${field} deve ser um array quando fornecido.`);
    }
  }
}

function getTemplateCss(templateId) {
  const baseReset = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #ffffff; color: #1f2937; }
    section { break-inside: auto; page-break-inside: auto; }
    .section-title { break-after: avoid; page-break-after: avoid; }
    .item-block, .subrole { break-inside: avoid; page-break-inside: avoid; }
    p, li { orphans: 2; widows: 2; }
    ul { padding-left: 16px; margin-bottom: 2px; }
    li { margin-bottom: 2.5px; }
    .comp-line { margin-bottom: 3.5px; text-align: left; }
    .item-block { margin-bottom: 6px; }
    .item-header { margin-bottom: 2px; }
    .item-period { font-size: 8.8pt; color: #4b5563; }
    .subrole { margin-top: 4px; }
    .subrole-title { font-weight: 700; margin-bottom: 2px; }
    .summary { text-align: left; margin-bottom: 4px; }
  `;

  if (templateId === "moderno") {
    return `
      @page { size: A4; margin: 12mm 14mm; }
      ${baseReset}
      body { font-family: "Segoe UI", Arial, Helvetica, sans-serif; font-size: 9.6pt; line-height: 1.4; }
      .header { text-align: left; border-left: 4px solid #0f766e; padding-left: 12px; margin-bottom: 12px; }
      .name { font-size: 20pt; font-weight: 700; color: #111827; margin-bottom: 2px; }
      .headline { font-size: 10pt; font-weight: 600; color: #0f766e; margin-bottom: 4px; }
      .contact, .meta { font-size: 8.6pt; color: #374151; margin-bottom: 2px; }
      .section-title { font-size: 9.8pt; font-weight: 700; color: #111827; text-transform: uppercase; letter-spacing: 0.6px; border-bottom: 1.5px solid #0f766e; padding-bottom: 2px; margin-top: 11px; margin-bottom: 6px; }
      .company { color: #0f766e; font-weight: 600; }
    `;
  }

  if (templateId === "compacto") {
    return `
      @page { size: A4; margin: 8.5mm 10.5mm; }
      ${baseReset}
      body { font-family: Arial, Helvetica, sans-serif; font-size: 8.8pt; line-height: 1.3; }
      .header { text-align: left; border-bottom: 1.5px solid #1f2937; padding-bottom: 6px; margin-bottom: 7px; }
      .name { font-size: 16.5pt; font-weight: 700; color: #111827; margin-bottom: 2px; }
      .headline { font-size: 9pt; font-weight: 600; color: #374151; margin-bottom: 2px; }
      .contact, .meta { font-size: 8.2pt; color: #374151; margin-bottom: 1px; }
      .section-title { font-size: 9pt; font-weight: 700; color: #111827; text-transform: uppercase; border-bottom: 1px solid #9ca3af; padding-bottom: 1.5px; margin-top: 7px; margin-bottom: 4px; letter-spacing: 0.3px; }
      .item-block { margin-bottom: 4px; }
      .company { color: #111827; font-weight: 700; }
      li { margin-bottom: 1.5px; }
    `;
  }

  if (templateId === "operacional") {
    return `
      @page { size: A4; margin: 12mm 14mm; }
      ${baseReset}
      body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; line-height: 1.42; color: #111827; }
      .header { text-align: left; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 10px; }
      .name { font-size: 18.5pt; font-weight: 700; color: #111827; margin-bottom: 3px; }
      .headline { font-size: 10pt; font-weight: 600; color: #374151; margin-bottom: 4px; }
      .contact, .meta { font-size: 9pt; color: #1f2937; margin-bottom: 2px; }
      .section-title { font-size: 10.2pt; font-weight: 700; color: #111827; text-transform: uppercase; background: #f3f4f6; padding: 3px 6px; margin-top: 10px; margin-bottom: 6px; }
      .company { color: #111827; font-weight: 700; }
    `;
  }

  if (templateId === "primeiro-emprego") {
    return `
      @page { size: A4; margin: 12mm 14mm; }
      ${baseReset}
      body { font-family: "Segoe UI", Arial, Helvetica, sans-serif; font-size: 9.8pt; line-height: 1.42; color: #1f2937; }
      .header { text-align: left; border-bottom: 2px solid #1d4ed8; padding-bottom: 8px; margin-bottom: 10px; }
      .name { font-size: 19pt; font-weight: 700; color: #1e3a8a; margin-bottom: 3px; }
      .headline { font-size: 9.8pt; font-weight: 600; color: #1d4ed8; margin-bottom: 4px; }
      .contact, .meta { font-size: 8.8pt; color: #374151; margin-bottom: 2px; }
      .section-title { font-size: 10pt; font-weight: 700; color: #1e3a8a; text-transform: uppercase; border-bottom: 1.2px solid #93c5fd; padding-bottom: 2px; margin-top: 10px; margin-bottom: 6px; letter-spacing: 0.3px; }
      .company { color: #1e3a8a; font-weight: 600; }
    `;
  }

  // Padrão: "executivo" (preserva o layout executivo azul marinho validado na v0.3.0)
  return `
    @page { size: A4; margin: 11mm 13mm; }
    ${baseReset}
    body { font-family: "Segoe UI", Arial, Helvetica, sans-serif; font-size: 9.6pt; line-height: 1.38; }
    .header { text-align: center; margin-bottom: 10px; }
    .name { font-size: 20pt; font-weight: 700; color: #183693; letter-spacing: -0.2px; margin-bottom: 3px; }
    .headline { font-size: 9.8pt; font-style: italic; color: #1f2937; margin-bottom: 4px; }
    .contact { font-size: 8.6pt; color: #374151; margin-bottom: 2px; }
    .meta { font-size: 8.6pt; color: #1f2937; }
    .section-title { font-size: 10pt; font-weight: 700; color: #183693; text-transform: uppercase; border-bottom: 1.2px solid #183693; padding-bottom: 2px; margin-top: 10px; margin-bottom: 6px; letter-spacing: 0.3px; }
    .summary { text-align: justify; }
    .company { color: #183693; font-weight: 600; }
    li { text-align: justify; }
  `;
}

function renderSummarySection(cvData, templateId) {
  const text = (cvData.resumo && cvData.resumo.trim())
    ? cvData.resumo
    : (cvData.objetivo && cvData.objetivo.trim() ? cvData.objetivo : "");
  if (!text) return "";

  const heading = (templateId === "primeiro-emprego" || (!cvData.resumo && cvData.objetivo))
    ? "Objetivo Profissional"
    : "Resumo Profissional";

  return `
  <section data-section="summary">
    <h2 class="section-title">${esc(heading)}</h2>
    <p class="summary">${esc(text)}</p>
  </section>`;
}

function renderExperiencesSection(cvData) {
  const exps = cvData.experiencias || [];
  if (exps.length === 0) return "";

  const expHtml = exps
    .map((exp) => {
      if (exp.subcargos) {
        const subsHtml = exp.subcargos
          .map(
            (sub) => `
          <div class="subrole">
            <div class="subrole-title">${esc(sub.titulo)}</div>
            <ul>
              ${(sub.bullets || []).map((b) => `<li>${esc(b.texto)}</li>`).join("\n")}
            </ul>
          </div>`
          )
          .join("\n");

        return `
        <div class="item-block">
          <div class="item-header"><strong>${esc(exp.titulo_grupo)}</strong>, <span class="company">${esc(exp.empresa)}</span> <span class="item-period">(${esc(exp.periodo)})</span></div>
          ${subsHtml}
        </div>`;
      }

      return `
      <div class="item-block">
        <div class="item-header"><strong>${esc(exp.titulo)}</strong>, <span class="company">${esc(exp.empresa)}</span> <span class="item-period">(${esc(exp.periodo)})</span></div>
        ${(exp.bullets || []).length > 0 ? `<ul>${exp.bullets.map((b) => `<li>${esc(b.texto)}</li>`).join("\n")}</ul>` : ""}
      </div>`;
    })
    .join("\n");

  return `
  <section data-section="experiences">
    <h2 class="section-title">Experiência Profissional</h2>
    ${expHtml}
  </section>`;
}

function renderEducationSection(cvData) {
  const eduList = cvData.formacao || [];
  if (eduList.length === 0) return "";

  const html = eduList
    .map(
      (edu) => `
      <div class="item-block">
        <strong>${esc(edu.titulo)}</strong> — ${esc(edu.instituicao)} <span class="item-period">(${esc(edu.periodo)})</span>
      </div>`
    )
    .join("\n");

  return `
  <section data-section="education">
    <h2 class="section-title">Formação Acadêmica</h2>
    ${html}
  </section>`;
}

function renderCoursesSection(cvData) {
  const cursos = cvData.cursos || [];
  if (cursos.length === 0) return "";

  const html = cursos
    .map(
      (c) => `<li><strong>${esc(c.titulo)}</strong> — ${esc(c.instituicao)}${c.periodo ? ` (${esc(c.periodo)})` : ""}</li>`
    )
    .join("\n");

  return `
  <section data-section="courses">
    <h2 class="section-title">Cursos e Certificações</h2>
    <ul>${html}</ul>
  </section>`;
}

function renderProjectsAndExtracurricularsSection(cvData) {
  const items = [
    ...(cvData.projetos || []).map((p) => ({ ...p, kind: "Projeto" })),
    ...(cvData.atividades_extracurriculares || []).map((a) => ({ ...a, kind: "Atividade" }))
  ];
  if (items.length === 0) return "";

  const html = items
    .map(
      (it) => `
      <div class="item-block">
        <div class="item-header"><strong>${esc(it.titulo)}</strong>${it.periodo ? ` <span class="item-period">(${esc(it.periodo)})</span>` : ""}</div>
        <p class="summary">${esc(it.descricao || it.texto || "")}</p>
      </div>`
    )
    .join("\n");

  return `
  <section data-section="projects">
    <h2 class="section-title">Projetos e Atividades Extracurriculares</h2>
    ${html}
  </section>`;
}

function renderCompetenciesSection(cvData, templateId) {
  const groups = (cvData.competencias_grupos || []).filter((g) => (g.itens || []).length > 0);
  if (groups.length === 0) return "";

  const title = templateId === "operacional"
    ? "Competências Práticas e Diferenciais"
    : templateId === "primeiro-emprego"
      ? "Competências Confirmadas"
      : "Competências, Sistemas e Diferenciais";

  const compHtml = groups
    .map((g) => `<p class="comp-line"><strong>${esc(g.label)}:</strong> ${g.itens.map(esc).join(" • ")}</p>`)
    .join("\n");

  return `
  <section data-section="competencies">
    <h2 class="section-title">${esc(title)}</h2>
    ${compHtml}
  </section>`;
}

/**
 * Renderiza HTML ATS-Friendly de coluna única em qualquer um dos 5 moldes oficiais.
 */
export function renderCvHtml(cvData, options = {}) {
  validateCvData(cvData);

  const defaultTpl =
    cvData.journey_type === "first_job" && (!cvData.experiencias || cvData.experiencias.length === 0)
      ? "primeiro-emprego"
      : "executivo";

  const templateId = options.templateId || defaultTpl;
  if (!AVAILABLE_TEMPLATES.includes(templateId)) {
    throw new Error(`Molde inválido "${templateId}". Moldes disponíveis: ${AVAILABLE_TEMPLATES.join(", ")}`);
  }

  const dp = cvData.dados_pessoais;
  const contactParts = [dp.cidade_uf, dp.telefone, dp.email, dp.linkedin_url].filter(Boolean);
  const metaParts = [];
  if (dp.idiomas_resumo) metaParts.push(`<strong>Idiomas:</strong> ${esc(dp.idiomas_resumo)}`);
  if (dp.mobilidade_resumo) metaParts.push(`<strong>Mobilidade:</strong> ${esc(dp.mobilidade_resumo)}`);

  // Ordem de seções adaptada à jornada e ao molde (coluna única sem tabelas complexas)
  let sectionsHtml = "";
  if (templateId === "primeiro-emprego") {
    sectionsHtml = [
      renderSummarySection(cvData, templateId),
      renderEducationSection(cvData),
      renderCoursesSection(cvData),
      renderProjectsAndExtracurricularsSection(cvData),
      renderExperiencesSection(cvData),
      renderCompetenciesSection(cvData, templateId)
    ].filter(Boolean).join("\n");
  } else if (templateId === "operacional") {
    sectionsHtml = [
      renderSummarySection(cvData, templateId),
      renderCompetenciesSection(cvData, templateId),
      renderExperiencesSection(cvData),
      renderEducationSection(cvData),
      renderCoursesSection(cvData),
      renderProjectsAndExtracurricularsSection(cvData)
    ].filter(Boolean).join("\n");
  } else {
    sectionsHtml = [
      renderSummarySection(cvData, templateId),
      renderExperiencesSection(cvData),
      renderEducationSection(cvData),
      renderCoursesSection(cvData),
      renderProjectsAndExtracurricularsSection(cvData),
      renderCompetenciesSection(cvData, templateId)
    ].filter(Boolean).join("\n");
  }

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>CV — ${esc(dp.nome_completo)}</title>
  <style>${getTemplateCss(templateId)}</style>
</head>
<body data-template="${esc(templateId)}" data-renderer-version="${RENDERER_VERSION}">
  <header class="header">
    <h1 class="name">${esc(dp.nome_completo)}</h1>
    ${cvData.headline ? `<div class="headline">${esc(cvData.headline)}</div>` : ""}
    ${contactParts.length ? `<div class="contact">${contactParts.map(esc).join(" • ")}</div>` : ""}
    ${metaParts.length ? `<div class="meta">${metaParts.join(" &nbsp;|&nbsp; ")}</div>` : ""}
  </header>
  ${sectionsHtml}
</body>
</html>`;
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome"
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

/**
 * Converte HTML local em PDF selecionável usando Edge/Chrome headless (0 tokens, 0 dependências npm).
 *
 * NOTA ARQUITETURAL (Spec v1.0 §6.1 / §14):
 * Esta função permanece síncrona (`execFileSync`) para manter 100% de retrocompatibilidade com a CLI atual.
 * Na Fase 2 (API `/api/v1/`), a geração de PDF deverá usar uma implementação assíncrona não bloqueante
 * (ex.: `execFile` assíncrono em worker de `processing_jobs`) para não bloquear o event loop do servidor.
 */
export function renderPdfFromHtml(htmlPath, pdfPath, options = {}) {
  const browser = findBrowserExecutable();
  if (!browser) {
    return { ok: false, reason: "Nenhum Chrome/Edge encontrado para gerar PDF automaticamente." };
  }
  const absHtml = path.resolve(htmlPath);
  const absPdf = path.resolve(pdfPath);
  const fileUrl = pathToFileURL(absHtml).href;

  execFileSync(browser, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--disable-extensions",
    "--disable-background-networking",
    "--no-pdf-header-footer",
    `--print-to-pdf=${absPdf}`,
    fileUrl
  ], { stdio: "pipe", timeout: options.timeoutMs ?? 45000 });

  return { ok: fs.existsSync(absPdf), browser, pdfPath: absPdf };
}
