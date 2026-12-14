# PROSPECÇÃO DE VAGAS — Especificação Técnica Definitiva (Versão 1.0)

**Produto:** Plataforma brasileira de inteligência de carreira e empregabilidade  
**Arquitetura:** Web SaaS modular, com motor determinístico e serviços de IA sob demanda  
**Modelo de automação:** Assistida, com confirmação humana nas ações críticas  
**Público:** Primeiro emprego, profissionais operacionais, administrativos, especialistas, gestores e executivos  
**Prioridade estratégica:** Inclusão profissional e sustentabilidade financeira  
**Stack-base:** Node.js ESM, PostgreSQL/Supabase e futura aplicação Web  
**Status:** Especificação oficial congelada para guiar Fase 0 → Fase 7

---

## 1. Visão, Posicionamento e Princípios
- **Posicionamento:** Plataforma brasileira de inteligência de carreira que transforma experiências profissionais em oportunidades reais de empregabilidade.
- **4 Jornadas:** (1) Primeiro Emprego, (2) Operacional & Administrativo, (3) Especialistas & Gestores, (4) Executivos & C-Level.
- **Princípios inegociáveis:** Inclusão (sem exigir experiência formal), Veracidade (zero invenção de dados/métricas), Autonomia, Transparência (Art. 20 LGPD), Automação Responsável, Privacidade (RLS multi-tenant), Eficiência (Camada 1 determinística 0 tokens + Camada 2 IA sob demanda com orçamento), Escalabilidade (B2C → B2B/Institucional).

## 2. Arquitetura Híbrida & Pontuação
- **Camada 1 (Determinística — 0 tokens):** extração, normalização, taxonomias brasileiras, 3 indicadores independentes, seleção de blocos, renderização de documentos (6 moldes ATS-safe), regras de negócio.
- **Camada 2 (IA sob demanda com controle de custo `ai_usage_logs`):** Tradutor de Experiência (com confirmação obrigatória), reescrita contextual, preparação para entrevistas, análise semântica de lacunas.
- **3 Indicadores Independentes (substituindo "Score ATS" único):**
  1. `professional_compatibility` — proximidade entre experiências, competências e área.
  2. `requirements_compatibility` — correspondência de requisitos objetivos (formação, local, modalidade, idiomas, obrigatórios).
  3. `document_quality` — estrutura, legibilidade, completude e consistência do currículo.
- Cada indicador possui critérios explicáveis, versão do algoritmo e explicação de pontos fortes/lacunas.

## 3. Banco de Dados & Segurança (PostgreSQL / Supabase)
- Autenticação via `Supabase Auth` + `profiles` vinculada a `auth.users(id)`.
- Multi-tenancy real com `organizations`, `organization_memberships`, `candidates`, `candidate_access`.
- Rastreabilidade completa: `candidate_profile_versions`, `resume_documents`, `resume_document_blocks`, `application_events`, `audit_events`, `consent_records`, `processing_jobs`, `ai_usage_logs`, `subscription_plans`, `organization_subscriptions`.
- **RLS obrigatório** (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) + chaves estrangeiras compostas + testes negativos automatizados comprovando isolamento entre organizações e usuários.

## 4. Conectores de Vagas & Automação Assistida
- Contrato comum `JobSource` (`searchJobs`, `getJobDetails`, `normalizeJob`, `validateAccess`, `getSourceStatus`) com classificação individual (`Disponível`, `Experimental`, `Manual`, `Indisponível`).
- Extensão Manifest V3 somente na **Fase 5** (após API + Web SaaS), com permissões sob demanda, `OAuth 2.0 + PKCE`, zero armazenamento de senhas e zero contorno de proteções/CAPTCHA.

## 5. Roadmap Oficial (Spec v1.0)
- **Fase 0:** Consolidação e auditoria do repositório `v0.3.0` + testes de regressão *(atual)*.
- **Fase 1:** Fundação de dados e autenticação (Supabase, migrations, `profiles`, `memberships`, RLS + testes de isolamento, Storage privado, auditoria).
- **Fase 2:** API (`/api/v1/`) + refatoração do motor em serviços reutilizáveis + tarefas assíncronas (preservando a CLI).
- **Fase 3:** Aplicação Web MVP (cadastro, onboarding das 4 jornadas, Perfil Mestre, importação/construção guiada, 6 moldes, exportação PDF, dashboard).
- **Fase 4:** Inteligência de vagas (conectores autorizados, normalização, 3 indicadores explicáveis, importação manual por URL/texto).
- **Fase 5:** Automação assistida e Extensão Chrome/Edge Manifest V3 (confirmação humana nas ações críticas).
- **Fase 6:** IA sob demanda (Tradutor de Experiência, preparação para entrevistas, controle de custos `ai_usage_logs`).
- **Fase 7:** B2B e expansão (consultorias, white-label, planos institucionais, gestão de assinaturas).

## 6. Regras de Execução
1. Nunca reescrever o projeto do zero nem quebrar a CLI sem testes de regressão.
2. Nunca declarar RLS ou qualquer fase concluída sem testes reais.
3. Nunca inventar dados, métricas ou experiências profissionais.
4. Nunca iniciar a Fase 1 antes da aprovação do Relatório de Consolidação da Fase 0.
