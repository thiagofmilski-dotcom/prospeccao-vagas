# Agente de Prospecção de Vagas — Plataforma Web SaaS + Extensão (Zero-Token)

Motor replicável de prospecção de vagas, cálculo de aderência ATS, geração modular de currículos específicos e inscrição assistida para **LinkedIn, Indeed, Gupy e InfoJobs** — projetado desde o primeiro dia para operar **sem consumo de tokens por ação** e suportar operação **B2C e B2B (consultorias de carreira e recolocação)**.

## Estrutura do Projeto

```text
prospeccao-vagas/
├── docs/
│   ├── 01-arquitetura-zero-token.md   # Arquitetura técnica completa (SaaS + Extensão + Zero-Token)
│   ├── 02-roadmap-fases.md            # Plano de entrega Fase 0 → Fase 4
│   └── 03-setup-ambiente-backup.md    # Instalação Git/Node/Python + GitHub + Google Drive
├── database/
│   └── schema.sql                     # Modelagem relacional multi-tenant (B2C + B2B)
├── data/
│   ├── perfil-mestre.template.json    # Molde do Perfil Mestre Modular (motor de CVs zero-token)
│   └── respostas-padrao.template.json # Dicionário de respostas para inscrição automática
├── apps/                              # (Fase 1–4) web/, extension/, api/
└── packages/                          # (Fase 1–4) ats-engine/, cv-builder/, collectors/
```

## Recursos na Nuvem

- **Planilha Mestre (Google Sheets):** [Prospecção de Vagas — Controle Mestre](https://docs.google.com/spreadsheets/d/1kfmtbWRliucODVOdrFGFyH2mXhcw4rnzhCQ0NB21Gko/edit)
- **Pasta no Google Drive:** `Projetos / Prospecção de vagas` (mover a planilha acima para esta pasta e sincronizar documentação/backups)
- **Repositório GitHub:** a conectar após instalar o Git neste computador (ver `docs/03-setup-ambiente-backup.md`)
