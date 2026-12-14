# Agente de Prospecção de Vagas — Plataforma Web SaaS + Extensão (Zero-Token)

Motor replicável de prospecção de vagas, cálculo de aderência **ATS**, geração modular de currículos específicos em PDF e inscrição assistida para **LinkedIn, Indeed, Gupy e InfoJobs** — projetado desde o primeiro dia para operar com **0 tokens por ação** e suportar clientes **B2C** e consultorias **B2B** (multi-candidato).

---

## Como Entender Este Projeto Rapidamente

Se você acabou de abrir este repositório, comece pela documentação na pasta `docs/`:

1. **[05 — Guia Completo do Código & Glossário Didático](docs/05-guia-codigo-e-glossario.md)** ← *Comece por aqui se quiser entender cada arquivo, o fluxo completo e todos os termos técnicos!*
2. **[01 — Arquitetura Zero-Token](docs/01-arquitetura-zero-token.md)** — Como o sistema funciona sem gastar tokens de IA por ação (Web SaaS + Extensão + B2B).
3. **[02 — Roadmap de Fases](docs/02-roadmap-fases.md)** — Visão geral da Fase 0 até a Fase 4 comercial.
4. **[03 — Setup de Ambiente & Backup](docs/03-setup-ambiente-backup.md)** — Como configurar Git, Node.js, GitHub e Google Drive.
5. **[04 — Plano de Execução Sem Retrabalho](docs/04-plano-execucao-sem-retrabalho.md)** — Ordem exata das entregas para evoluir do piloto pessoal ao SaaS sem reescrever código.

---

## Estrutura de Pastas

```text
prospeccao-vagas/
├── docs/                              # Documentação estratégica, técnica e glossário didático
├── database/
│   └── schema.sql                     # Modelagem PostgreSQL/Supabase multi-tenant (B2C + B2B)
├── data/
│   ├── perfil-mestre.template.json    # Molde do Perfil Mestre Modular (blocos para CVs zero-token)
│   ├── respostas-padrao.template.json # Molde do Dicionário de Respostas (auto-apply)
│   └── exemplo-vaga.txt               # Vaga de exemplo para testar o motor
├── packages/
│   └── engine/                        # Motor Zero-Token v1 (Node.js ESM, zero dependências pagas)
│       ├── ats-matcher.mjs            # Matching ATS + seleção inteligente de blocos sem repetição
│       ├── cv-renderer.mjs            # Renderização HTML A4 + geração de PDF via Edge/Chrome headless
│       └── cli.mjs                    # Interface de linha de comando (CLI)
└── package.json                       # Configuração e scripts do projeto
```

*(Arquivos sensíveis como `data/*.local.json` e currículos gerados em `output/` são bloqueados pelo `.gitignore` e nunca sobem para o GitHub.)*

---

## Como Testar o Motor Zero-Token Localmente

Requisito: **Node.js 18+** instalado.

```powershell
# 1. Copie os templates para arquivos locais com seus dados reais:
#    data/perfil-mestre.local.json
#    data/respostas-padrao.local.json

# 2. Gere um currículo específico em HTML + PDF + Relatório ATS (0 tokens):
node packages/engine/cli.mjs generate `
  --job data/exemplo-vaga.txt `
  --company "Operadora Logistica Exemplo" `
  --role "Supervisor de Logistica e Supply Chain" `
  --platform "LinkedIn"
```

Os arquivos são gerados em `output/cvs_gerados/`.

---

## Status Atual do Projeto (Spec v1.0)

- [x] **Baseline `v0.3.0` congelada** (tag Git `v0.3.0`) + **Especificação Técnica v1.0** (`docs/SPEC-v1.0.md`) + **Relatório de Consolidação** (`docs/07-relatorio-consolidacao-v0.3.0.md`).
- [x] **Fase 0 — Fechamento Técnico (`v0.4.0`):**
  - 3 indicadores independentes e explicáveis (`professionalCompatibility`, `requirementsCompatibility`, `documentQuality`, LGPD Art. 20);
  - Suporte nativo a **Primeiro Emprego** (sem experiência formal, sem penalização automática, zero invenção);
  - 5 moldes ATS-safe (`executivo`, `moderno`, `compacto`, `operacional`, `primeiro-emprego`) validados por extração textual real dos PDFs;
  - `linkedin-audit.mjs` 100% dinâmico (zero textos hardcoded);
  - Suíte automatizada `node --test` com 0 dependências npm externas.
- [ ] **Fase 1 (Aguardando aprovação):** Fundação de dados e autenticação (Supabase, migrations `0001..0005`, RLS + testes negativos de isolamento).
- [ ] **Fase 2–7:** API `/api/v1/`, Web SaaS MVP, Inteligência de vagas, Automação assistida/Extensão, IA sob demanda e B2B.
- [ ] **Fase 4:** Painel Web SaaS + Supabase (B2C + B2B) + monetização recorrente.
