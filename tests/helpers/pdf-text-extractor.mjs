import fs from "node:fs";
import zlib from "node:zlib";

/**
 * Extrator de texto PDF sem dependências externas (usa apenas node:fs e node:zlib).
 * Decodifica streams FlateDecode, mapas ToUnicode CMap por fonte e operadores TJ/Tj
 * gerados pelo Chromium/Edge --print-to-pdf para validar integridade textual real dos PDFs.
 */

function inflateStream(rawBytes) {
  const attempts = [
    rawBytes,
    rawBytes.subarray(0, Math.max(0, rawBytes.length - 1)),
    rawBytes.subarray(0, Math.max(0, rawBytes.length - 2))
  ];
  for (const buf of attempts) {
    try {
      return zlib.inflateSync(buf);
    } catch {
      // tenta próximo corte de trailing newline
    }
  }
  return null;
}

function parseToUnicodeCMap(txt) {
  const map = new Map();

  for (const bc of txt.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const line of bc[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const key = line[1].toUpperCase();
      const hex = line[2];
      let str = "";
      for (let i = 0; i < hex.length; i += 4) {
        str += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
      }
      map.set(key, str);
    }
  }

  for (const br of txt.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const line of br[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const start = parseInt(line[1], 16);
      const end = parseInt(line[2], 16);
      let dst = parseInt(line[3], 16);
      const width = line[1].length;
      for (let c = start; c <= end; c++, dst++) {
        map.set(c.toString(16).toUpperCase().padStart(width, "0"), String.fromCharCode(dst));
      }
    }
    for (const arrLine of br[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g)) {
      const start = parseInt(arrLine[1], 16);
      const width = arrLine[1].length;
      const targets = [...arrLine[3].matchAll(/<([0-9A-Fa-f]+)>/g)];
      targets.forEach((t, idx) => {
        const hex = t[1];
        let str = "";
        for (let i = 0; i < hex.length; i += 4) {
          str += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
        }
        map.set((start + idx).toString(16).toUpperCase().padStart(width, "0"), str);
      });
    }
  }

  return map;
}

function decodeHexString(hex, cmap) {
  const upper = hex.toUpperCase();
  let out = "";
  const step = upper.length % 4 === 0 ? 4 : 2;
  for (let i = 0; i < upper.length; i += step) {
    const code = upper.slice(i, i + step);
    out += cmap.get(code) ?? "";
  }
  return out;
}

export function extractPdfInfo(pdfPath) {
  const buf = fs.readFileSync(pdfPath);
  const latin = buf.toString("latin1");

  const headerValid = latin.startsWith("%PDF-");
  const pageMatches = latin.match(/\/Type\s*\/Page\b(?!s)/g) || [];
  const pageCount = pageMatches.length;

  // Mapeia objetos numerados (ex.: "12 0 obj ... endobj") para vincular cada fonte ao seu ToUnicode CMap
  const objRegex = /(\d+)\s+0\s+obj\b([\s\S]*?)endobj/g;
  const objects = new Map();
  let om;
  while ((om = objRegex.exec(latin)) !== null) {
    objects.set(Number(om[1]), om[2]);
  }

  const cmapByObjId = new Map();
  const contentStreams = [];

  for (const [objId, body] of objects.entries()) {
    const sm = body.match(/<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)endstream/);
    if (!sm) continue;
    const dict = sm[1];
    const rawBytes = Buffer.from(sm[2], "latin1");
    const decoded = /\/Filter\s*\/FlateDecode/.test(dict) ? inflateStream(rawBytes) : rawBytes;
    if (!decoded) continue;

    const txt = decoded.toString("latin1");
    if (txt.includes("begincmap")) {
      cmapByObjId.set(objId, parseToUnicodeCMap(txt));
    } else if (txt.includes("BT") && txt.includes("ET")) {
      contentStreams.push(txt);
    }
  }

  // Vincula nome de fonte (/F1, /F2...) -> CMap via referência /ToUnicode N 0 R
  const fontNameToCMap = new Map();
  for (const body of objects.values()) {
    const fontDictMatch = body.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (!fontDictMatch) continue;
    for (const fm of fontDictMatch[1].matchAll(/\/(F\d+)\s+(\d+)\s+0\s+R/g)) {
      const fontName = fm[1];
      const fontObjId = Number(fm[2]);
      const fontObj = objects.get(fontObjId) || "";
      const tuMatch = fontObj.match(/\/ToUnicode\s+(\d+)\s+0\s+R/);
      if (tuMatch && cmapByObjId.has(Number(tuMatch[1]))) {
        fontNameToCMap.set(fontName, cmapByObjId.get(Number(tuMatch[1])));
      }
    }
  }

  // Fallback global CMap mesclado caso alguma fonte não mapeie diretamente
  const fallbackCMap = new Map();
  for (const cm of cmapByObjId.values()) {
    for (const [k, v] of cm.entries()) {
      if (!fallbackCMap.has(k)) fallbackCMap.set(k, v);
    }
  }

  const lines = [];
  for (const cs of contentStreams) {
    let activeCMap = fallbackCMap;
    let currentLine = "";

    // Tokeniza operadores relevantes: /F1 Tf, [...] TJ, <hex> Tj, (str) Tj, dx dy Td/TD, T*, Tm, ET
    const tokenRegex = /\/(F\d+)\s+[\d.]+\s+Tf|\[([\s\S]*?)\]\s*TJ|<([0-9A-Fa-f]+)>\s*Tj|\(([^)]*)\)\s*Tj|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(?:Td|TD)\b|\b(?:T\*|ET)\b/g;
    let tm;
    while ((tm = tokenRegex.exec(cs)) !== null) {
      if (tm[1]) {
        activeCMap = fontNameToCMap.get(tm[1]) || fallbackCMap;
      } else if (tm[2]) {
        let segment = "";
        for (const inner of tm[2].matchAll(/<([0-9A-Fa-f]+)>|\(([^)]*)\)/g)) {
          if (inner[1]) {
            segment += decodeHexString(inner[1], activeCMap);
          } else if (inner[2]) {
            segment += inner[2];
          }
        }
        currentLine += segment;
      } else if (tm[3]) {
        currentLine += decodeHexString(tm[3], activeCMap);
      } else if (tm[4]) {
        currentLine += tm[4];
      } else if (tm[5] !== undefined && tm[6] !== undefined) {
        const dy = Number(tm[6]);
        if (Math.abs(dy) > 0.01 && currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = "";
        }
      } else {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = "";
        }
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
  }

  const text = lines.join("\n").replace(/[ \t]+/g, " ").trim();
  return {
    headerValid,
    pageCount,
    byteSize: buf.length,
    fontCMapCount: cmapByObjId.size,
    text
  };
}
