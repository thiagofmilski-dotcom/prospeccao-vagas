import test from "node:test";
import assert from "node:assert/strict";
import { buildJobId, toSheetRow } from "../../packages/engine/sheets-sync.mjs";

test("buildJobId é determinístico e diferencia vagas distintas", () => {
  const id1 = buildJobId("LinkedIn", "Empresa A", "Supervisor", "https://exemplo.test/vaga/1");
  const id2 = buildJobId("LinkedIn", "Empresa A", "Supervisor", "https://exemplo.test/vaga/1");
  const id3 = buildJobId("LinkedIn", "Empresa A", "Supervisor", "https://exemplo.test/vaga/2");

  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
  assert.match(id1, /^VAG-[A-F0-9]{8}$/);
});

test("toSheetRow produz exatamente 17 colunas no contrato A..Q da aba Vagas", () => {
  const row = toSheetRow({
    platform: "Gupy",
    company: "Empresa Teste",
    role: "Supervisor de Logística",
    model: "Híbrido",
    location: "Curitiba - PR",
    salary: "R$ 4.500",
    url: "https://empresa.gupy.io/job/123",
    atsScore: 92,
    matchedKeywords: ["estoque", "power bi"],
    missingKeywords: ["sql"],
    pdfPath: "C:\\tmp\\cv_teste.pdf"
  }, "CAND-TEST");

  assert.equal(row.length, 17);
  assert.equal(row[1], "CAND-TEST");
  assert.equal(row[3], "Gupy");
  assert.equal(row[10], "92");
  assert.equal(row[13], "cv_teste.pdf");
  assert.equal(row[14], "CV Gerado");
});
