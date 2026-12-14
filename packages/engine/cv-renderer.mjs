import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

function esc(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renderiza HTML ATS-Friendly de 1 página replicando o layout executivo dos CVs validados.
 */
export function renderCvHtml(cvData) {
  const dp = cvData.dados_pessoais;

  const expHtml = cvData.experiencias
    .map((exp) => {
      if (exp.subcargos) {
        const subsHtml = exp.subcargos
          .map(
            (sub) => `
          <div class="subrole">
            <div class="subrole-title">${esc(sub.titulo)}</div>
            <ul>
              ${sub.bullets.map((b) => `<li>${esc(b.texto)}</li>`).join("\n")}
            </ul>
          </div>`
          )
          .join("\n");

        return `
        <div class="exp-row">
          <div class="exp-date">${esc(exp.periodo)}</div>
          <div class="exp-body">
            <div class="exp-header"><strong>${esc(exp.titulo_grupo)}</strong>, <span class="company">${esc(exp.empresa)}</span></div>
            ${subsHtml}
          </div>
        </div>`;
      }

      return `
      <div class="exp-row">
        <div class="exp-date">${esc(exp.periodo)}</div>
        <div class="exp-body">
          <div class="exp-header"><strong>${esc(exp.titulo)}</strong>, <span class="company">${esc(exp.empresa)}</span></div>
          <ul>
            ${exp.bullets.map((b) => `<li>${esc(b.texto)}</li>`).join("\n")}
          </ul>
        </div>
      </div>`;
    })
    .join("\n");

  const eduHtml = cvData.formacao
    .map(
      (edu) => `
      <div class="edu-row">
        <div class="exp-date">${esc(edu.periodo)}</div>
        <div class="exp-body"><strong>${esc(edu.titulo)}</strong> — ${esc(edu.instituicao)}</div>
      </div>`
    )
    .join("\n");

  const compHtml = cvData.competencias_grupos
    .map(
      (g) => `<p class="comp-line"><strong>${esc(g.label)}:</strong> ${g.itens.map(esc).join(" • ")}</p>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>CV — ${esc(dp.nome_completo)}</title>
  <style>
    @page { size: A4; margin: 11mm 13mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Segoe UI", Arial, Helvetica, sans-serif;
      color: #1f2937;
      font-size: 9.6pt;
      line-height: 1.38;
      background: #ffffff;
    }
    .header { text-align: center; margin-bottom: 10px; }
    .name {
      font-size: 20pt;
      font-weight: 700;
      color: #183693;
      letter-spacing: -0.2px;
      margin-bottom: 3px;
    }
    .headline {
      font-size: 9.8pt;
      font-style: italic;
      color: #1f2937;
      margin-bottom: 4px;
    }
    .contact {
      font-size: 8.6pt;
      color: #374151;
      margin-bottom: 2px;
    }
    .meta {
      font-size: 8.6pt;
      color: #1f2937;
    }
    .section-title {
      font-size: 10pt;
      font-weight: 700;
      color: #183693;
      text-transform: uppercase;
      border-bottom: 1.2px solid #183693;
      padding-bottom: 2px;
      margin-top: 10px;
      margin-bottom: 6px;
      letter-spacing: 0.3px;
    }
    .summary {
      text-align: justify;
      margin-bottom: 4px;
    }
    .exp-row, .edu-row {
      display: flex;
      align-items: flex-start;
      margin-bottom: 6px;
    }
    .exp-date {
      width: 115px;
      flex-shrink: 0;
      font-size: 9pt;
      color: #374151;
      padding-right: 10px;
    }
    .exp-body {
      flex: 1;
    }
    .exp-header {
      margin-bottom: 3px;
    }
    .company {
      color: #183693;
      font-weight: 600;
    }
    .subrole {
      margin-top: 4px;
    }
    .subrole-title {
      font-weight: 700;
      margin-bottom: 2px;
    }
    ul {
      padding-left: 16px;
      margin-bottom: 2px;
    }
    li {
      margin-bottom: 2.5px;
      text-align: justify;
    }
    .comp-line {
      margin-bottom: 3.5px;
      text-align: left;
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="name">${esc(dp.nome_completo)}</div>
    <div class="headline">${esc(cvData.headline)}</div>
    <div class="contact">${esc(dp.cidade_uf)} • ${esc(dp.telefone)} • ${esc(dp.email)} • ${esc(dp.linkedin_url)}</div>
    <div class="meta"><strong>Idiomas:</strong> ${esc(dp.idiomas_resumo)} &nbsp;|&nbsp; <strong>Mobilidade:</strong> ${esc(dp.mobilidade_resumo)}</div>
  </header>

  <section>
    <div class="section-title">Resumo Profissional</div>
    <p class="summary">${esc(cvData.resumo)}</p>
  </section>

  <section>
    <div class="section-title">Experiência Profissional</div>
    ${expHtml}
  </section>

  <section>
    <div class="section-title">Formação Acadêmica</div>
    ${eduHtml}
  </section>

  <section>
    <div class="section-title">Competências, Sistemas e Diferenciais</div>
    ${compHtml}
  </section>
</body>
</html>`;
}

function findBrowserExecutable() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

/**
 * Converte HTML local em PDF selecionável usando Edge/Chrome headless (0 tokens, 0 dependências pagas).
 */
export function renderPdfFromHtml(htmlPath, pdfPath) {
  const browser = findBrowserExecutable();
  if (!browser) {
    return { ok: false, reason: "Nenhum Chrome/Edge encontrado para gerar PDF automaticamente." };
  }
  const absHtml = path.resolve(htmlPath);
  const absPdf = path.resolve(pdfPath);
  const fileUrl = "file:///" + absHtml.replace(/\\/g, "/");

  execFileSync(browser, [
    "--headless=new",
    "--disable-gpu",
    "--no-pdf-header-footer",
    `--print-to-pdf=${absPdf}`,
    fileUrl
  ], { stdio: "pipe", timeout: 20000 });

  return { ok: fs.existsSync(absPdf), browser, pdfPath: absPdf };
}
