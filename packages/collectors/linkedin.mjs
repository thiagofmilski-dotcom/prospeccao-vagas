const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function decodeHtml(str = "") {
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inferModel(text = "") {
  const t = text.toLowerCase();
  if (t.includes("remoto") || t.includes("remote") || t.includes("home office")) return "Remoto";
  if (t.includes("híbrido") || t.includes("hibrido") || t.includes("hybrid")) return "Híbrido";
  return "Presencial";
}

function parseCards(html) {
  const cards = [];
  const liRegex = /<li>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = liRegex.exec(html)) !== null) {
    const block = m[1];
    const idMatch = block.match(/jobPosting:(\d+)/);
    const linkMatch = block.match(/href="(https:\/\/[^"]*linkedin\.com\/jobs\/view\/[^"]+)"/);
    const titleMatch = block.match(/base-search-card__title[^>]*>([\s\S]*?)<\/h3>/);
    const companyMatch = block.match(/base-search-card__subtitle[^>]*>([\s\S]*?)<\/h4>/);
    const locMatch = block.match(/job-search-card__location[^>]*>([\s\S]*?)<\/span>/);

    if (!idMatch || !titleMatch) continue;
    const rawUrl = linkMatch ? linkMatch[1].replace(/&amp;/g, "&").split("?")[0] : `https://www.linkedin.com/jobs/view/${idMatch[1]}`;
    cards.push({
      externalId: idMatch[1],
      role: decodeHtml(titleMatch[1]),
      company: decodeHtml(companyMatch?.[1] || "Empresa (LinkedIn)"),
      location: decodeHtml(locMatch?.[1] || "Curitiba, PR"),
      url: rawUrl
    });
  }
  return cards;
}

/**
 * Coletor Zero-Token do LinkedIn Jobs (busca pública guest com pausa respeitosa).
 */
export async function collectLinkedIn({
  queries = ["Supervisor de Logística", "Supervisor Operacional", "Coordenador de Logística"],
  location = "Curitiba, Paraná, Brasil",
  maxTotal = 12,
  fetchDetails = true
}) {
  const collected = [];
  const seenIds = new Set();

  for (const q of queries) {
    if (collected.length >= maxTotal) break;
    const searchUrl = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(q)}&location=${encodeURIComponent(location)}&start=0`;
    try {
      const res = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "pt-BR,pt;q=0.9" } });
      if (!res.ok) continue;
      const html = await res.text();
      const cards = parseCards(html);

      for (const card of cards) {
        if (collected.length >= maxTotal) break;
        if (seenIds.has(card.externalId)) continue;
        seenIds.add(card.externalId);

        let description = `${card.role} - ${card.company} (${card.location})`;
        if (fetchDetails) {
          await sleep(1200);
          try {
            const dRes = await fetch(`https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${card.externalId}`, {
              headers: { "User-Agent": USER_AGENT, "Accept-Language": "pt-BR,pt;q=0.9" }
            });
            if (dRes.ok) {
              const dHtml = await dRes.text();
              const descMatch = dHtml.match(/show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/);
              if (descMatch?.[1]) {
                description = decodeHtml(descMatch[1]);
              }
            }
          } catch {
            // mantém título + contexto caso LinkedIn aplique 429 temporário
          }
        }

        collected.push({
          platform: "LinkedIn",
          externalId: card.externalId,
          company: card.company,
          role: card.role,
          model: inferModel(`${card.role} ${card.location} ${description}`),
          location: card.location,
          salary: "",
          url: card.url,
          description
        });
      }
    } catch {
      // segue para próxima query
    }
  }

  return collected;
}
