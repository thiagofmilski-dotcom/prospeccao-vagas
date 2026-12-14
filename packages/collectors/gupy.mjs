import { normalizeText } from "../engine/ats-matcher.mjs";

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function stripHtml(html = "") {
  return String(html)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function mapWorkModel(job) {
  const wp = normalizeText(job.workplaceType || "");
  if (job.isRemoteWork || wp.includes("remote") || wp.includes("remoto")) return "Remoto";
  if (wp.includes("hybrid") || wp.includes("hibrido")) return "Híbrido";
  return "Presencial";
}

function matchesRegion(job, acceptedRegions = []) {
  if (job.isRemoteWork || normalizeText(job.workplaceType || "").includes("remote")) return true;
  if (!acceptedRegions.length) return true;
  const loc = normalizeText(`${job.city || ""} ${job.state || ""} ${job.country || ""}`);
  if (!loc) return false;
  return acceptedRegions.some((r) => {
    const nr = normalizeText(r);
    if (nr === "pr" || nr === "parana") return loc.includes("parana") || /\bpr\b/.test(loc);
    if (nr === "sc" || nr === "santa catarina") return loc.includes("santa catarina") || /\bsc\b/.test(loc);
    return loc.includes(nr);
  });
}

/**
 * Coletor Zero-Token da Gupy: extrai vagas reais estruturadas via __NEXT_DATA__ do Portal Gupy.
 */
export async function collectGupy({ queries = ["Supervisor Logística", "Coordenador Logística", "Líder Logística"], acceptedRegions = ["Curitiba", "São José dos Pinhais", "Pinhais", "Araucária", "Colombo", "Campo Largo", "Ponta Grossa", "Remoto"], maxPerQuery = 25 }) {
  const collected = [];
  const seenIds = new Set();

  for (const term of queries) {
    const url = `https://portal.gupy.io/job-search/term=${encodeURIComponent(term)}`;
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "pt-BR,pt;q=0.9" } });
      if (!res.ok) continue;
      const html = await res.text();
      const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m) continue;

      const nd = JSON.parse(m[1]);
      const items = nd?.props?.pageProps?.initialJobList?.data || [];

      for (const item of items.slice(0, maxPerQuery)) {
        const extId = String(item.id || item.jobUrl || "");
        if (!extId || seenIds.has(extId)) continue;
        if (!matchesRegion(item, acceptedRegions)) continue;

        seenIds.add(extId);
        const location = [item.city, item.state].filter(Boolean).join(" - ") || (item.isRemoteWork ? "Remoto" : "Brasil");
        collected.push({
          platform: "Gupy",
          externalId: extId,
          company: item.careerPageName || "Empresa (Gupy)",
          role: item.name || "Vaga",
          model: mapWorkModel(item),
          location,
          salary: "",
          url: item.jobUrl || url,
          description: stripHtml(item.description || item.name || ""),
          publishedAt: item.publishedDate || ""
        });
      }
    } catch {
      // ignora erro transitório de rede e continua demais termos
    }
  }

  return collected;
}
