/**
 * Perfis fictícios e anonimizados para testes automatizados (nunca usa dados pessoais reais).
 */

export const EXPERIENCED_PROFILE = {
  candidato_id: "CAND-TEST-EXP",
  organizacao_id: "ORG-TEST",
  journey_type: "specialist_manager",
  dados_pessoais: {
    nome_completo: "Carlos Eduardo Nogueira",
    cidade_uf: "Curitiba – PR",
    telefone: "(41) 99999-0001",
    email: "carlos.nogueira@exemplo.test",
    linkedin_url: "linkedin.com/in/carlos-nogueira-exemplo",
    idiomas_resumo: "Inglês Avançado • Espanhol Intermediário",
    mobilidade_resumo: "CNH B • Veículo Próprio"
  },
  objetivos_alvo: [
    {
      id: "OBJ-01",
      nome: "Supervisor de Logística e Operações",
      cargos_equivalentes: ["Supervisor de Logística", "Supervisor Operacional", "Líder de Logística"],
      palavras_chave_excluir: ["estágio", "jovem aprendiz"],
      modelos_aceitos: ["Presencial", "Híbrido", "Remoto"],
      regioes_aceitas: ["Curitiba", "RMC", "Pinhais", "Remoto"]
    }
  ],
  headlines: [
    {
      id: "HEAD-LOG",
      tags: ["logística", "estoque", "wms", "erp", "notas fiscais", "power bi", "equipe"],
      prioridade_base: 5,
      texto: "Supervisor de Logística | Gestão de Equipes, Estoque, WMS/ERP e Power BI"
    },
    {
      id: "HEAD-SUP",
      tags: ["supply chain", "transportes", "pátio", "docas", "lean", "pdca", "roteirização"],
      prioridade_base: 5,
      texto: "Gestor de Operações & Supply Chain | Transportes, Pátio/Docas e Lean/PDCA"
    }
  ],
  blocos_resumo: [
    {
      id: "RES-LOG",
      tags: ["logística", "estoque", "wms", "erp", "notas fiscais", "power bi", "excel"],
      prioridade_base: 5,
      texto: "Supervisor de Logística com 7 anos de atuação em centro de distribuição, controle de estoque, conferência de Notas Fiscais, WMS/ERP e indicadores em Power BI e Excel Avançado."
    },
    {
      id: "RES-SUP",
      tags: ["supply chain", "transportes", "pátio", "docas", "lean", "pdca", "custos"],
      prioridade_base: 5,
      texto: "Gestor de Operações com experiência em Supply Chain, gestão de pátio e docas, interface com transportadoras, melhoria contínua (Lean/PDCA) e controle de custos."
    }
  ],
  experiencias: [
    {
      id: "EXP-1",
      periodo: "2022 – Atual",
      empresa: "Distribuidora Alfa Exemplo",
      titulo_principal_opcoes: [
        { tags: ["logística", "estoque", "wms"], texto: "Supervisor de Logística" },
        { tags: ["supply chain", "transportes", "pátio"], texto: "Coordenador de Operações e Transportes" }
      ],
      max_bullets: 2,
      bullets: [
        {
          id: "B-1",
          grupo: "lideranca",
          tags: ["equipe", "liderança", "recebimento", "expedição", "wms", "estoque"],
          prioridade_base: 5,
          texto: "Liderança de equipe operacional de 60 colaboradores em recebimento, armazenagem e expedição via WMS."
        },
        {
          id: "B-2",
          grupo: "lideranca",
          tags: ["equipe", "pátio", "docas", "transportadoras", "roteirização"],
          prioridade_base: 5,
          texto: "Gestão de 60 colaboradores no fluxo de pátio, docas, programação de cargas e interface com transportadoras."
        },
        {
          id: "B-3",
          grupo: "melhoria",
          tags: ["lean", "pdca", "perdas", "inventário", "custos", "power bi"],
          prioridade_base: 5,
          texto: "Implantação de ciclos PDCA e inventário rotativo com redução de 35% em perdas e dashboards em Power BI."
        }
      ]
    }
  ],
  formacao: [
    { periodo: "2016 – 2020", titulo: "Bacharelado em Administração", instituicao: "Universidade Exemplo (Concluído)" }
  ],
  competencias_grupos: [
    {
      label: "Logística & Operações",
      itens: [
        { nome: "Gestão de Estoque e Inventário", tags: ["estoque", "inventário"] },
        { nome: "Recebimento, Expedição e Pátio/Docas", tags: ["recebimento", "expedição", "pátio", "docas"] },
        { nome: "Melhoria Contínua (Lean / PDCA)", tags: ["lean", "pdca", "melhoria contínua"] }
      ]
    },
    {
      label: "Sistemas & Dados",
      itens: [
        { nome: "Power BI e Excel Avançado", tags: ["power bi", "excel"] },
        { nome: "ERP / WMS e SAP", tags: ["erp", "wms", "sap"] }
      ]
    }
  ]
};

export const OPERATIONAL_PROFILE = {
  candidato_id: "CAND-TEST-OP",
  organizacao_id: "ORG-TEST",
  journey_type: "operational",
  dados_pessoais: {
    nome_completo: "Marcos Vinícius Pereira",
    cidade_uf: "São José dos Pinhais – PR",
    telefone: "(41) 98888-0002",
    email: "marcos.pereira@exemplo.test",
    linkedin_url: "",
    idiomas_resumo: "Português Nativo",
    mobilidade_resumo: "CNH B • Disponibilidade para turnos"
  },
  objetivos_alvo: [
    {
      id: "OBJ-OP",
      nome: "Operador Logístico / Estoquista",
      cargos_equivalentes: ["Operador Logístico", "Estoquista", "Conferente"],
      palavras_chave_excluir: ["estágio"],
      modelos_aceitos: ["Presencial"],
      regioes_aceitas: ["São José dos Pinhais", "Curitiba", "RMC"]
    }
  ],
  objetivo: "Atuar como Operador Logístico ou Conferente em operações de recebimento, separação e controle de estoque.",
  experiencias: [
    {
      id: "EXP-OP-1",
      periodo: "2023 – 2026",
      empresa: "Supermercado Modelo Ltda",
      titulo: "Auxiliar de Estoque e Conferência",
      max_bullets: 2,
      bullets: [
        {
          id: "OP-B1",
          tags: ["estoque", "recebimento", "conferência", "notas fiscais", "fefo"],
          prioridade_base: 5,
          texto: "Recebimento e conferência de mercadorias com checagem de validade (FEFO) e notas fiscais."
        },
        {
          id: "OP-B2",
          tags: ["separação", "inventário", "organização", "expedição"],
          prioridade_base: 4,
          texto: "Separação de pedidos, organização do depósito e apoio em inventários periódicos."
        }
      ]
    }
  ],
  formacao: [
    { periodo: "2019 – 2021", titulo: "Ensino Médio Completo", instituicao: "Colégio Estadual Exemplo" }
  ],
  cursos: [
    { periodo: "2024", titulo: "Operação de Estoque e Conferência Logística (40h)", instituicao: "SENAI Exemplo" }
  ],
  competencias_grupos: [
    {
      label: "Competências Práticas",
      itens: [
        { nome: "Recebimento e Conferência de Mercadorias", tags: ["recebimento", "conferência"] },
        { nome: "Controle de Estoque e Validade (FEFO)", tags: ["estoque", "fefo"] },
        { nome: "Separação de Pedidos e Organização", tags: ["separação", "inventário"] }
      ]
    }
  ]
};

export const FIRST_JOB_PROFILE = {
  candidato_id: "CAND-TEST-FIRST",
  organizacao_id: "ORG-TEST",
  journey_type: "first_job",
  dados_pessoais: {
    nome_completo: "Ana Beatriz Oliveira",
    cidade_uf: "Curitiba – PR",
    telefone: "(41) 97777-0003",
    email: "ana.oliveira@exemplo.test",
    linkedin_url: "linkedin.com/in/ana-oliveira-exemplo",
    idiomas_resumo: "Inglês Intermediário",
    mobilidade_resumo: "Fácil acesso ao transporte público • Disponibilidade imediata"
  },
  objetivos_alvo: [
    {
      id: "OBJ-FIRST",
      nome: "Jovem Aprendiz / Estágio em Logística ou Administração",
      cargos_equivalentes: ["Jovem Aprendiz", "Estágio em Logística", "Estágio Administrativo"],
      palavras_chave_excluir: [],
      modelos_aceitos: ["Presencial", "Híbrido", "Remoto"],
      regioes_aceitas: ["Curitiba", "RMC", "Remoto"]
    }
  ],
  objetivo: "Busco minha primeira oportunidade como Estagiária ou Jovem Aprendiz em Logística ou Administração para aplicar meus conhecimentos em planilhas, organização de processos e trabalho em equipe.",
  experiencias: [],
  formacao: [
    { periodo: "2025 – 2027", titulo: "Tecnólogo em Logística (Cursando — 2º período)", instituicao: "Faculdade Exemplo – Curitiba/PR" },
    { periodo: "2022 – 2024", titulo: "Ensino Médio Completo", instituicao: "Escola Estadual Modelo" }
  ],
  cursos: [
    { periodo: "2025", titulo: "Excel Intermediário e Planilhas Gerenciais (30h)", instituicao: "Fundação Bradesco" },
    { periodo: "2025", titulo: "Introdução a Processos Logísticos e Controle de Estoque (20h)", instituicao: "SENAI EAD" }
  ],
  projetos: [
    {
      titulo: "Simulação de Controle de Estoque em Planilha",
      periodo: "2025",
      tags: ["excel", "estoque", "indicadores", "processos"],
      descricao: "Projeto acadêmico criando controle de entradas, saídas e alertas de reposição em Excel para um comércio fictício."
    }
  ],
  atividades_extracurriculares: [
    {
      titulo: "Voluntária na Organização de Campanha de Alimentos",
      periodo: "2024",
      tags: ["organização", "recebimento", "equipe", "atendimento"],
      descricao: "Apoio na triagem, contagem de itens por validade e distribuição organizada de cestas básicas com equipe de 12 voluntários."
    }
  ],
  competencias_grupos: [
    {
      label: "Competências Técnicas Confirmadas",
      itens: [
        { nome: "Excel e Pacote Office", tags: ["excel", "office", "planilhas"] },
        { nome: "Noções de Controle de Estoque e Processos", tags: ["estoque", "processos"] }
      ]
    },
    {
      label: "Competências Comportamentais",
      itens: [
        { nome: "Organização, Pontualidade e Trabalho em Equipe", tags: ["equipe", "organização"] },
        { nome: "Comunicação Clara e Facilidade de Aprendizado", tags: ["atendimento", "comunicação"] }
      ]
    }
  ]
};
