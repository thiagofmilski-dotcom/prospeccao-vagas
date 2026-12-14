# 06 — Planejamento de Produto: Experiência do Usuário, Cases de Mercado, Moldes de CV e Segurança (LGPD)

Este documento fecha o desenho de produto antes da **Fase 3 (Extensão Chrome/Edge)** e **Fase 4 (Web SaaS)** para garantir fluidez total para o usuário final (B2C) e consultorias (B2B), sem retrabalho e com segurança de nível corporativo.

---

## 1. Benchmarks de Mercado (Cases Reais para Estudo)

| Plataforma | Link Oficial | O que faz muito bem (o que inspirar) | Brecha no Brasil (nosso diferencial!) |
| :--- | :--- | :--- | :--- |
| **Simplify** | https://simplify.jobs | Extensão Chrome de preenchimento automático (1 clique) super fluida + Job Tracker. | Foco nos EUA (Workday/Greenhouse/Lever); suporte fraco para **Gupy e InfoJobs**; preço em dólar. |
| **Teal HQ** | https://www.tealhq.com | **Perfil Mestre Modular** (você marca/desmarca blocos para montar cada CV) + rastreador de vagas. | Não faz auto-preenchimento de formulários; interface em inglês. |
| **Jobscan** | https://www.jobscan.co | Referência mundial em **Score ATS** e relatório visual de palavras-chave faltantes. | Não prospecta vagas nem preenche formulários; assinatura cara (~US$ 49/mês). |
| **Careerflow** | https://www.careerflow.ai | **Otimizador de LinkedIn** passo a passo + CRM estilo Kanban para candidaturas. | Alto foco em IA paga (custo por usuário) e foco internacional. |
| **Rezi** | https://www.rezi.ai | Biblioteca de **moldes de currículo 100% ATS-Friendly** limpos e elegantes. | Não automatiza prospecção nem aplicação nas plataformas brasileiras. |

**Nosso posicionamento vencedor:** juntar o **Perfil Mestre Modular (Teal)** + **Score ATS instantâneo (Jobscan)** + **Extensão 1-Clique (Simplify)** + **Auditoria de LinkedIn (Careerflow)**, adaptado nativamente para **LinkedIn Brasil, Gupy, Indeed e InfoJobs**, operando com **Motor Zero-Token** (margem altíssima em reais) e suporte **B2B** para consultores de recolocação.

---

## 2. Jornada Fluida do Novo Usuário (Do Login ao 1º CV em 3 Minutos)

### Etapa 1 — Login sem Atrito (10 segundos)
- **Login com Google (OAuth 2.0)** ou **Magic Link** (link de entrada enviado por e-mail, sem obrigar o usuário a decorar mais uma senha).
- **Conexão automática com a Extensão:** ao logar no site, a extensão recebe um token de sessão seguro (**JWT** de curta duração) automaticamente — sem o usuário precisar copiar chaves nem fazer login duas vezes.

### Etapa 2 — Inserção de Dados & Descoberta Automática de Qualidades (Zero-Token)
O usuário escolhe o caminho mais rápido para ele:
1. **Importação Expressa (60 segundos — Recomendado):** sobe o currículo atual (PDF/DOCX) ou o PDF exportado do LinkedIn (*Mais → Salvar como PDF*). Um extrator determinístico (**0 tokens**) lê texto, separa experiências, datas, formação e competências e monta os cartões editáveis automaticamente.
2. **Assistente Guiado (Wizard em 5 passos):** para quem não tem CV pronto — preenche passo a passo com **chips clicáveis de competências** da sua área (`taxonomies/*.json`) e exemplos prontos de conquistas mensuráveis.
3. **Como o agente identifica qualidades sem gastar tokens:**
   - **Scanner de Taxonomia:** detecta todas as ferramentas, sistemas, idiomas e competências presentes no texto do candidato;
   - **Detector de Força dos Bullets:** verifica se cada realização tem verbo de ação + métrica (`%`, `R$`, tamanho de equipe, prazo) e avisa: *"Adicione um número aqui para aumentar sua nota ATS"*;
   - **Sugestor de Ângulos:** identifica automaticamente especialidades distintas (ex.: *Gestão de Estoque/WMS* vs. *Operações Regionais*) e sugere criar variações de resumo para cada uma.

### Etapa 3 — Escolha de Moldes de Currículo (Biblioteca ATS-Safe)
O usuário **pode escolher e trocar o molde com 1 clique** (e ver a prévia em tempo real) antes de baixar ou enviar:
1. **Executivo Clássico (Azul Marinho)** — já implementado (`cv-renderer.mjs`). Ideal para Gestão, Logística, Operações, Finanças e Engenharia.
2. **Minimalista Harvard (Preto & Branco Clean)** — máxima sobriedade; favorito para Tecnologia, Consultoria e Vagas Internacionais.
3. **Moderno Compacto (1 Página Densa)** — otimizado para perfis sêniores (8–15 anos) caberem confortavelmente em 1 folha A4.
4. **White-Label B2B** — permite que consultorias de recolocação personalizem cor principal e rodapé sutil.

> **Regra técnica inegociável:** todos os moldes usam apenas CSS trocável sobre o mesmo HTML estruturado em **coluna única com texto selecionável** — garantia de **100% de leitura por robôs ATS** (Gupy, Workday, Kenoby, LinkedIn).

---

## 3. Segurança da Informação, Privacidade & LGPD (Confiança Total)

Um currículo contém dados pessoais sensíveis (**PII** — nome, telefone, e-mail, cidade, pretensão salarial, histórico profissional). Nossa blindagem segue **6 pilares obrigatórios**:

1. **Zero Acesso a Senhas de Terceiros (Diferencial de Confiança):**
   - **Nunca pedimos nem guardamos** senha do LinkedIn, Gupy, Indeed ou InfoJobs do usuário.
   - A extensão opera localmente dentro da aba onde o próprio usuário já está logado.
2. **Criptografia de Ponta a Ponta:**
   - **Em trânsito:** 100% `HTTPS / TLS 1.3` (ninguém intercepta dados na rede/Wi-Fi).
   - **Em repouso:** banco de dados PostgreSQL (Supabase) e storage de PDFs criptografados com **AES-256**.
3. **Isolamento Matemático no Banco — RLS (*Row Level Security*):**
   - Regra ativada direto no PostgreSQL: cada consulta exige `org_id = usuario_logado.org_id`. Mesmo que ocorra erro na tela, o banco **recusa** retornar dados de outro candidato ou de outra consultoria B2B.
4. **Conformidade Nativa com a LGPD (Lei nº 13.709/2018):**
   - **Consentimento explícito** no cadastro explicando em português simples o uso dos dados;
   - **Não vendemos dados** nem usamos currículos dos clientes para treinar modelos públicos de IA;
   - **Botão "Exportar meus dados"** (baixa tudo em JSON/PDF);
   - **Botão "Excluir conta definitivamente"** (apaga perfil, blocos, respostas e PDFs em cascata — `ON DELETE CASCADE` já previsto no `database/schema.sql`!).
5. **Extensão com Permissões Mínimas (Manifest V3):**
   - A extensão solicita acesso **somente** aos 4 domínios de vagas (`linkedin.com`, `gupy.io`, `indeed.com`, `infojobs.com.br`) — **nunca** pede permissão para ler outros sites (como bancos ou e-mails). Isso acelera a aprovação na Chrome Web Store e transmite segurança imediata ao usuário.
6. **Proteção da Conta do Usuário (Anti-Banimento):**
   - Limites diários configuráveis por plataforma + pausa humana em perguntas abertas inéditas + confirmação visual antes do envio final.
