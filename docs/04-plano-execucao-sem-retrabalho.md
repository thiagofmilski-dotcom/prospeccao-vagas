# 04 — Plano de Execução Sem Retrabalho (Arquitetura Zero-Token)

Este documento define **exatamente o que já está pronto**, **o que ainda falta construir em cada fase** e **a ordem exata de implementação** para que nenhum módulo seja descartado ou reescrito quando sairmos do seu caso de teste (`CAND-001`) para o produto comercial **Web SaaS + Extensão (B2C + B2B)**.

---

## Princípio Anti-Retrabalho ("Build Once, Reuse Everywhere")

1. **Uma única linguagem para tudo (`Node.js / JavaScript / TypeScript`):**
   - O mesmo pacote `packages/engine` que hoje roda no terminal vai rodar **intacto** dentro da API do Web SaaS e (a parte de matching/preenchimento) dentro da Extensão Chrome/Edge.
2. **Contrato de dados fixo (já alinhado ao `database/schema.sql` B2B/B2C):**
   - Toda vaga, bloco de perfil, resposta padrão e candidatura usa sempre `organizacao_id` e `candidato_id`. Assim, passar de 1 candidato (você) para 500 candidatos (B2C/B2B) não exige refatorar o motor.
3. **Economia máxima de tokens (tanto no produto quanto no desenvolvimento):**
   - **No produto:** 100% do fluxo operacional (coleta, deduplicação, Score ATS, seleção de blocos do CV, renderização PDF, preenchimento de formulários e auditoria de frequência do LinkedIn) roda em código determinístico (**0 tokens**).
   - **No desenvolvimento:** trabalhamos por **entregas verticais testáveis** (cada entrega já funciona no seu dia a dia gerando entrevistas reais, antes de construir a próxima camada).

---

## Mapa de Progresso Atual vs. O Que Falta

### Fase 0 — Fundação & Blindagem (95% concluída)
- [x] Arquitetura Web SaaS + Extensão + Zero-Token definida
- [x] Schema SQL Multi-Tenant (B2C + B2B) criado
- [x] Planilha Mestre no Google Sheets criada com Dashboard, Vagas, Perfil Mestre, Dicionário e Auditoria LinkedIn
- [x] Git + Node.js instalados + repositório local inicializado
- [ ] **Falta apenas:** concluir o primeiro `git push` para o GitHub privado + mover a planilha para a pasta `Projetos / Prospecção de vagas` no Drive (e instalar Google Drive Desktop se quiser sync automático dos PDFs).

---

### Fase 1 — Motor Core Zero-Token + Caso de Teste Real (60% concluída)
**O que já temos:**
- [x] Perfil Mestre Modular do Thiago (`CAND-001`) com 23 blocos estruturados (4 CVs consolidados)
- [x] Dicionário de Respostas completo (incluindo pretensão R$ 4.000–5.000 e início imediato)
- [x] `ats-matcher.mjs` + `cv-renderer.mjs` + `cli.mjs` testados gerando PDF ATS de 1 página a **0 tokens**

**O que ainda falta para fechar 100% da Fase 1 (próxima entrega):**
1. **Conector Motor -> Google Sheets (`packages/engine/sheets-sync.mjs`):**
   - Ao gerar cada currículo, o motor registra automaticamente a linha na aba `Vagas` (Empresa, Cargo, Plataforma, Link, Score ATS, Match, Gaps, Nome do PDF, Status = `CV Gerado`).
2. **Processamento em Lote (`batch`):**
   - Ler uma lista de 10, 30 ou 50 vagas de uma vez (via planilha ou pasta/JSON) e gerar todos os PDFs específicos em poucos segundos (**0 tokens**).
3. **Expansão do Dicionário de Taxonomia ATS:**
   - Permitir adicionar sinônimos e competências por nicho (`taxonomies/logistica.json`, `taxonomies/comercial.json`, `taxonomies/ti.json`...) — fundamental para o produto comercial replicável em qualquer área!

---

### Fase 2 — Coleta/Prospecção de Vagas + Auditoria de LinkedIn (0% — próxima após Fase 1)
**Por que vem antes do Painel Web:** porque gera valor imediato (vagas reais entrando no seu funil todos os dias) e testa as 4 plataformas escolhidas.

**O que construir (100% Zero-Token):**
1. **Coletores estruturados por plataforma (`packages/collectors/`):**
   - **Gupy:** consulta direta aos portais/JSON públicos de vagas filtrados por cargo + Curitiba/RMC/Ponta Grossa/Remoto.
   - **Indeed & InfoJobs:** parser estruturado de resultados de busca + filtro automático de exclusão (`estágio`, `auxiliar`, `aprendiz`) + deduplicação por URL/ID.
   - **LinkedIn Jobs:** captura segura via busca pública / extensão na sessão logada do usuário (evitando bloqueio por IP de servidor).
2. **Filtro de Qualificação Automática:**
   - Só entra na sua fila de candidatura (e gera CV) a vaga que atingir **Score ATS >= 65%** e passar nos filtros de região/modelo/salário.
3. **Motor de Auditoria do LinkedIn (`packages/engine/linkedin-audit.mjs`):**
   - Analisa todas as vagas coletadas (ex.: top 50 vagas compatíveis), ranqueia os 20 termos mais pedidos pelos recrutadores e preenche automaticamente a aba `Auditoria_LinkedIn` mostrando exatamente o que ajustar no seu perfil (0 tokens).

---

### Fase 3 — Extensão Chrome/Edge (Auto-Apply Assistido em 1 Clique)
**Por que vem antes do Web SaaS completo:** a extensão é o maior diferencial competitivo do produto (economiza horas do usuário sem custo de servidor e com segurança anti-ban).

**O que construir (`apps/extension/` — Manifest V3):**
1. **Leitor de Página da Vaga (Sidebar/Popup):**
   - Você abre qualquer vaga no **LinkedIn, Gupy, Indeed ou InfoJobs** -> a extensão extrai a descrição na hora, exibe seu **Score ATS** e destaca as palavras-chave em verde/vermelho (**0 tokens**, roda direto no navegador).
2. **Botão "Gerar CV Específico + Salvar Vaga":**
   - Chama o motor local/API, baixa o PDF sob medida e salva a vaga na planilha/banco.
3. **Preenchedor Inteligente (`adapters/`):**
   - Mapeia inputs de formulário com seu `Dicionario_Respostas`, preenche tudo em 1 clique, anexa o PDF específico e pausa **apenas** se aparecer uma pergunta inédita (salvando sua resposta para sempre).
   - **Ordem de adapters:** `1º LinkedIn Easy Apply` -> `2º Gupy` -> `3º Indeed` -> `4º InfoJobs`.

---

### Fase 4 — Produto Comercial Web SaaS (B2C + B2B)
**Quando entrar aqui:** assim que as Fases 1–3 estiverem validadas no seu caso real (vagas entrando, CVs sendo gerados e candidaturas rodando sem atrito).

**O que construir (`apps/web/` + `apps/api/` + Supabase):**
1. **Backend & Banco (Supabase + PostgreSQL usando `database/schema.sql`):**
   - Auth + Multi-tenant (`organizations`, `users`, `candidates`) + Storage para PDFs.
2. **Painel Web Responsivo (Next.js / PWA):**
   - Onboarding guiado para qualquer usuário montar seu Perfil Mestre Modular;
   - Kanban de candidaturas + Dashboard de conversão;
   - Troca rápida de candidato para consultorias **B2B** + relatórios em PDF para clientes.
3. **Monetização & Distribuição:**
   - Planos recorrentes (Stripe / Asaas / Mercado Pago) + publicação da extensão na Chrome Web Store.

---

## Resumo: Ordem Exata para Zero Retrabalho

| Ordem | Entrega | Resultado Prático Imediato | Custo de Tokens |
| :---: | :--- | :--- | :---: |
| **1** | Backup GitHub + Sync Motor -> Google Sheets + Geração em Lote | Você já gera 10–50 CVs sob medida com tudo registrado na planilha | **0** |
| **2** | Coletores (Gupy, Indeed, InfoJobs, LinkedIn) + Auditoria LinkedIn | Vagas reais entram automaticamente na planilha já com Score ATS | **0** |
| **3** | Extensão Chrome/Edge v1 (Score na tela + Auto-Fill 1 clique) | Você se candidata em minutos com CV sob medida em cada vaga | **0** |
| **4** | Painel Web SaaS + Banco Supabase + Billing B2C/B2B | Produto pronto para vender assinaturas mensais | **0** |
