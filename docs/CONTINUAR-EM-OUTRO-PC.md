# Como Continuar Este Projeto em Outro Computador (Guia de 2 Minutos)

Tudo o que foi construído até a **Fase 1 (`v0.5.0`)** está 100% salvo na nuvem em 3 cofres independentes:

| Onde está salvo | O que contém | Link / Identificador |
| :--- | :--- | :--- |
| **GitHub (Privado)** | 100% do código-fonte, migrations SQL, testes automatizados (`24/24`), documentação e Spec v1.0 | https://github.com/thiagofmilski-dotcom/prospeccao-vagas |
| **Supabase (PostgreSQL 17 — São Paulo)** | Banco de dados já criado com migrations `0001..0005`, 4 planos, Storage privado `resumes` e **9/9 testes RLS homologados ao vivo** | Projeto: `prospeccao-vagas-dev` (`hgzfwormvedxgwqrxraz`) — https://supabase.com/dashboard/project/hgzfwormvedxgwqrxraz |
| **Google Sheets (`thiagofmilski@gmail.com`)** | Planilha Mestre com seus **23 blocos do Perfil Mestre**, **12 respostas padrão** (incluindo pretensão R$ 4.000–5.000 e início imediato), **8 vagas reais prospectadas** e **Auditoria LinkedIn** | https://docs.google.com/spreadsheets/d/1kfmtbWRliucODVOdrFGFyH2mXhcw4rnzhCQ0NB21Gko/edit |

---

## Passo a Passo para Retomar em Qualquer PC

1. Instale **Git** (https://git-scm.com/download/win) e **Node.js LTS** (https://nodejs.org/).
2. Baixe o repositório do GitHub:
   ```powershell
   git clone https://github.com/thiagofmilski-dotcom/prospeccao-vagas.git
   cd prospeccao-vagas
   ```
3. Valide que tudo funciona imediatamente (zero `npm install` necessário até a `v0.5.0`!):
   ```powershell
   node --test tests/unit/*.test.mjs
   ```
   *(Deve mostrar **24/24 testes passando**.)*
4. **Se quiser usar a CLI pessoal novamente neste novo PC:**
   - Copie `data/perfil-mestre.template.json` → `data/perfil-mestre.local.json` (ou peça ao Antigravity para reconstruir direto da aba `Perfil_Mestre_Blocos` do Google Sheets);
   - Copie `config/sheets.template.json` → `config/sheets.local.json` com o ID `1kfmtbWRliucODVOdrFGFyH2mXhcw4rnzhCQ0NB21Gko`.
5. **Próximo passo ao retomar:** abrir a pasta `prospeccao-vagas` no Antigravity e dizer:
   > *"Retomando da tag `v0.5.0` (Fase 1 homologada no Supabase `hgzfwormvedxgwqrxraz`). Vamos iniciar a Fase 2 da `docs/SPEC-v1.0.md` (API `/api/v1/` + Serviços)."*
