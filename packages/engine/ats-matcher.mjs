/**
 * Motor Zero-Token de Matching ATS e Seleção Modular de Currículo.
 * 100% determinístico — zero chamadas de LLM, zero consumo de tokens.
 */

export const TAXONOMY_KEYWORDS = [
  // Cargos & Gestão
  { canonical: "supervisor de logística", aliases: ["supervisor de logistica", "supervisao de logistica", "lider de logistica", "coordenador de logistica"] },
  { canonical: "supervisor operacional", aliases: ["supervisor de operacoes", "gestor de operacoes", "gestao operacional", "lideranca operacional"] },
  { canonical: "gestor regional", aliases: ["gerente regional", "expansao regional", "multi-regional", "gestao regional"] },
  { canonical: "gestão de equipes", aliases: ["gestao de equipes", "lideranca de equipes", "lideranca", "gestao de pessoas", "liderar equipe", "equipe operacional"] },
  // Operações & Logística
  { canonical: "supply chain", aliases: ["cadeia de suprimentos", "suprimentos"] },
  { canonical: "recebimento", aliases: ["conferencia de entrada", "entrada de mercadorias"] },
  { canonical: "expedição", aliases: ["expedicao", "despacho", "embarque"] },
  { canonical: "armazenagem", aliases: ["armazem", "deposito", "enderecamento", "cd", "centro de distribuicao"] },
  { canonical: "estoque", aliases: ["controle de estoque", "gestao de estoque", "acuracidade"] },
  { canonical: "inventário", aliases: ["inventario", "inventario ciclico", "inventario rotativo", "desvios de estoque"] },
  { canonical: "pátio e docas", aliases: ["patio", "docas", "agendamento de docas", "gestao de patio", "programacao de docas"] },
  { canonical: "transportes", aliases: ["transporte", "transportadoras", "frete", "malha", "frota"] },
  { canonical: "roteirização", aliases: ["roteirizacao", "rotas", "distribuicao", "planejamento de rotas", "programacao de cargas", "programacao de entregas"] },
  { canonical: "separação e conferência", aliases: ["separacao", "conferencia", "picking", "packing"] },
  { canonical: "notas fiscais", aliases: ["nota fiscal", "nf", "nfe", "nf-e", "faturamento", "fiscal"] },
  { canonical: "alto giro", aliases: ["alimenticio", "alimentos", "pereciveis", "fefo", "varejo", "atacado", "atacarejo", "e-commerce", "ecommerce"] },
  // Melhoria Contínua & Custos
  { canonical: "melhoria contínua", aliases: ["melhoria continua", "mapeamento de processos", "padronizacao de processos", "processos"] },
  { canonical: "lean / pdca / kaizen", aliases: ["lean", "pdca", "kaizen", "5s", "seis sigma", "six sigma", "iso 9001", "qualidade"] },
  { canonical: "redução de perdas", aliases: ["reducao de perdas", "perdas", "avarias", "prevencao de perdas"] },
  { canonical: "custos e orçamento", aliases: ["custos", "despesas", "orcamento", "budget", "margens", "financeiro", "compras", "contratos"] },
  { canonical: "kpis e sla", aliases: ["kpi", "kpis", "sla", "indicadores", "produtividade", "nivel de servico", "performance", "metas"] },
  { canonical: "atendimento e pós-venda", aliases: ["pos-venda", "pos venda", "atendimento", "ponto focal", "clientes", "ocorrencias", "comercial"] },
  // Sistemas & Dados
  { canonical: "power bi", aliases: ["powerbi", "pbi", "dashboards", "paineis", "business intelligence"] },
  { canonical: "excel avançado", aliases: ["excel", "excel avancado", "pacote office", "office", "powerpoint", "planilhas"] },
  { canonical: "sql", aliases: ["banco de dados", "analytics", "analise de dados"] },
  { canonical: "sap", aliases: ["sap ariba", "ariba"] },
  { canonical: "erp / wms", aliases: ["erp", "wms", "tms", "bling", "save", "rub"] },
  { canonical: "microstrategy", aliases: ["micro strategy"] },
  { canonical: "salesforce", aliases: ["crm"] },
  { canonical: "automação com ia", aliases: ["inteligencia artificial", "automacao", "automacao com ia"] },
  // Requisitos & Diferenciais
  { canonical: "inglês avançado", aliases: ["ingles", "english", "bilingue"] },
  { canonical: "espanhol avançado", aliases: ["espanhol", "spanish"] },
  { canonical: "cnh b", aliases: ["cnh", "habilitacao", "veiculo proprio", "viagens", "disponibilidade para viagens"] },
  { canonical: "ensino superior / mba", aliases: ["ensino superior", "graduacao", "administracao", "logistica", "mba", "pos-graduacao"] }
];

export function normalizeText(str = "") {
  return String(str)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s\-+/#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textContainsTerm(normalizedText, rawTerm) {
  const term = normalizeText(rawTerm);
  if (!term) return false;
  const rx = new RegExp(`(^|\\s|-)${escapeRegex(term)}($|\\s|-)`, "i");
  return rx.test(normalizedText);
}

/**
 * Extrai termos canônicos presentes em uma descrição de vaga (0 tokens).
 */
export function extractJobKeywords(jobTitle, jobDescription) {
  const norm = normalizeText(`${jobTitle} ${jobDescription}`);
  const found = [];

  for (const entry of TAXONOMY_KEYWORDS) {
    const terms = [entry.canonical, ...entry.aliases];
    const matched = terms.some((t) => textContainsTerm(norm, t));
    if (matched) {
      found.push(entry.canonical);
    }
  }
  return [...new Set(found)];
}

/**
 * Pontua qualquer bloco modular (tags + texto) contra a vaga.
 */
function scoreBlock(block, normJobText, jobKeywords) {
  let score = (block.prioridade_base || 3) * 0.5;
  const tags = block.tags || [];
  const normBlockText = normalizeText(block.texto || block.nome || "");

  for (const tag of tags) {
    if (textContainsTerm(normJobText, tag)) {
      score += 3;
    }
  }

  for (const kw of jobKeywords) {
    const entry = TAXONOMY_KEYWORDS.find((k) => k.canonical === kw);
    const aliases = entry ? [entry.canonical, ...entry.aliases] : [kw];
    const hitInTags = tags.some((t) => aliases.some((a) => normalizeText(t).includes(normalizeText(a))));
    const hitInText = aliases.some((a) => textContainsTerm(normBlockText, a));
    if (hitInTags) score += 2.5;
    if (hitInText) score += 1.5;
  }

  return score;
}

function pickBestOption(options, normJobText, jobKeywords) {
  return [...options]
    .map((opt) => ({ opt, score: scoreBlock(opt, normJobText, jobKeywords) }))
    .sort((a, b) => b.score - a.score)[0].opt;
}

function pickTopN(items, n, normJobText, jobKeywords) {
  const ranked = [...items]
    .map((item) => ({ item, score: scoreBlock(item, normJobText, jobKeywords) }))
    .sort((a, b) => b.score - a.score);

  const chosen = [];
  const usedGroups = new Set();

  for (const { item } of ranked) {
    if (chosen.length >= n) break;
    if (item.grupo && usedGroups.has(item.grupo)) continue;
    chosen.push(item);
    if (item.grupo) usedGroups.add(item.grupo);
  }
  return chosen;
}

/**
 * Avalia aderência ATS e monta a configuração exata do CV sob medida (0 tokens).
 */
export function matchAndBuildProfile(profile, jobTitle, jobDescription) {
  const normJobText = normalizeText(`${jobTitle} ${jobDescription}`);
  const jobKeywords = extractJobKeywords(jobTitle, jobDescription);

  // Texto completo do perfil mestre para medir match global
  const fullProfileText = normalizeText(JSON.stringify(profile));
  const matchedKeywords = [];
  const missingKeywords = [];

  for (const kw of jobKeywords) {
    const entry = TAXONOMY_KEYWORDS.find((k) => k.canonical === kw);
    const aliases = entry ? [entry.canonical, ...entry.aliases] : [kw];
    if (aliases.some((a) => textContainsTerm(fullProfileText, a))) {
      matchedKeywords.push(kw);
    } else {
      missingKeywords.push(kw);
    }
  }

  const atsScore = jobKeywords.length > 0
    ? Math.round((matchedKeywords.length / jobKeywords.length) * 100)
    : 75;

  const selectedHeadline = pickBestOption(profile.headlines, normJobText, jobKeywords);
  const selectedSummary = pickBestOption(profile.blocos_resumo, normJobText, jobKeywords);

  const selectedExperiences = profile.experiencias.map((exp) => {
    if (exp.subcargos) {
      return {
        periodo: exp.periodo,
        empresa: exp.empresa,
        titulo_grupo: exp.titulo_grupo,
        subcargos: exp.subcargos.map((sub) => {
          const titulo = sub.titulo_opcoes
            ? pickBestOption(sub.titulo_opcoes, normJobText, jobKeywords).texto
            : sub.titulo;
          const bullets = pickTopN(sub.bullets, sub.max_bullets || 2, normJobText, jobKeywords);
          return { titulo, bullets };
        })
      };
    }

    const titulo = exp.titulo_principal_opcoes
      ? pickBestOption(exp.titulo_principal_opcoes, normJobText, jobKeywords).texto
      : exp.titulo;
    const bullets = pickTopN(exp.bullets, exp.max_bullets || 2, normJobText, jobKeywords);
    return {
      periodo: exp.periodo,
      empresa: exp.empresa,
      titulo,
      bullets
    };
  });

  // Reordena competências colocando as mais relevantes para a vaga primeiro
  const orderedCompetencies = profile.competencias_grupos.map((grupo) => ({
    label: grupo.label,
    itens: [...grupo.itens]
      .map((item) => ({ item, score: scoreBlock(item, normJobText, jobKeywords) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.item.nome)
  }));

  return {
    atsScore,
    totalJobKeywords: jobKeywords.length,
    matchedKeywords,
    missingKeywords,
    cvData: {
      dados_pessoais: profile.dados_pessoais,
      headline: selectedHeadline.texto,
      resumo: selectedSummary.texto,
      experiencias: selectedExperiences,
      formacao: profile.formacao,
      competencias_grupos: orderedCompetencies
    }
  };
}
