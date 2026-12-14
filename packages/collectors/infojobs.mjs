const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function stripHtml(str = "") {
  return String(str)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function inferModel(text = "") {
  const t = text.toLowerCase();
  if (t.includes("home office") || t.includes("remoto")) return "Remoto";
  if (t.includes("híbrido") || t.includes("hibrido")) return "Híbrido";
  return "Presencial";
}

function formatSalary(baseSalary) {
  if (!baseSalary) return "";
  const val = baseSalary.value || baseSalary;
  if (val.minValue && val.maxValue) return `R$ ${val.minValue} a R$ ${val.maxValue}`;
  if (val.value) return `R$ ${val.value}`;
  return "";
}

/**
 * Coletor Zero-Token do InfoJobs Brasil: lê listagem pública de Curitiba/PR
 * e extrai dados estruturados schema.org/JobPosting (JSON-LD) de cada vaga.
 */
export async function collectInfoJobs({
  queries = ["supervisor logistica", "lider logistica", "supervisor operacional"],
  citySlug = "curitiba,-pr",
  maxTotal = 10
}) {
  const collected = [];
  const seenUrls = new Set();

  for (const q of queries) {
    if (collected.length >= maxTotal) break;
    const listUrl = `https://www.infojobs.com.br/empregos-em-${citySlug}.aspx?palabra=${encodeURIComponent(q)}`;
    try {
      const res = await fetch(listUrl, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "pt-BR,pt;q=0.9" } });
      if (!res.ok) continue;
      const html = await res.text();

      const links = [...html.matchAll(/href="(\/vaga-de-[^"]+\.aspx|https:\/\/www\.infojobs\.com\.br\/vaga-de-[^"]+\.aspx)"/gi)]
        .map((m) => (m[1].startsWith("http") ? m[1] : `https://www.infojobs.com.br${m[1]}`));

      for (const jobUrl of [...new Set(links)]) {
        if (collected.length >= maxTotal) break;
        if (seenUrls.has(jobUrl)) continue;
        seenUrls.add(jobUrl);

        await sleep(500);
        try {
          const dRes = await fetch(jobUrl, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "pt-BR,pt;q=0.9" } });
          if (!dRes.ok) continue;
          const dHtml = await dRes.text();
          const ldMatch = dHtml.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
          if (!ldMatch) continue;

          const ld = JSON.parse(ldMatch[1]);
          if (ld["@type"] !== "JobPosting") continue;

          const desc = stripHtml(ld.description || "");
          const addr = ld.jobLocation?.address || {};
          const location = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(" - ") || "Curitiba - PR";
          const extId = jobUrl.match(/__(\d+)\.aspx/)?.[1] || jobUrl;

          collected.push({
            platform: "InfoJobs",
            externalId: extId,
            company: ld.hiringOrganization?.name || "Empresa Confidencial (InfoJobs)",
            role: ld.title || "Vaga",
            model: inferModel(`${ld.title} ${desc}`),
            location,
            salary: formatSalary(ld.baseSalary),
            url: jobUrl,
            description: desc
          });
        } catch {
          // ignora vaga com JSON-LD malformado
        }
      }
    } catch {
      // ignora erro de rede temporário
    }
  }

  return collected;
}
