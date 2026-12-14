# 02 — Roadmap de Desenvolvimento (Fase 0 → Fase 4)

## Fase 0 — Fundação & Blindagem (Atual)
- [x] Definir modelo comercial e técnico: **Web SaaS + Extensão (B2C + B2B)**
- [x] Definir plataformas prioritárias: **LinkedIn, Indeed, Gupy e InfoJobs**
- [x] Criar Planilha Mestre no Google Sheets (`Dashboard`, `Vagas`, `Perfil_Mestre_Blocos`, `Dicionario_Respostas`, `Auditoria_LinkedIn`)
- [x] Criar estrutura do repositório local + schema SQL multi-tenant + templates JSON
- [ ] Instalar Git, Node.js LTS e Python no Windows novo (ver `03-setup-ambiente-backup.md`)
- [ ] Conectar repositório remoto privado no GitHub + sincronizar pasta `Projetos / Prospecção de vagas` no Google Drive

## Fase 1 — Motor Core Zero-Token (Caso de Teste #1: Você)
**Meta:** Recuperar e automatizar o que você fazia manualmente (planilha + 49 currículos específicos) em segundos e sem tokens.
1. Preencher seu **Perfil Mestre Modular** (resumos, experiências com bullets mensuráveis, skills, formação).
2. Construir o módulo `ats-engine` (extração de palavras-chave + Score ATS + gaps).
3. Construir o módulo `cv-builder` (seleção automática dos melhores blocos + renderização PDF ATS-friendly em lote).
4. Sincronizar automaticamente os resultados com a planilha **Prospecção de Vagas — Controle Mestre** no Google Sheets.
5. Gerar os primeiros 10–50 currículos específicos reais para validação prática.

## Fase 2 — Prospecção Automatizada & Auditoria do LinkedIn
**Meta:** Alimentar o funil diariamente sem garimpagem manual.
1. Construir coletores/parsers para **Gupy, Indeed, InfoJobs e LinkedIn**.
2. Implementar filtros automáticos (cargo, modelo, salário, exclusões) e deduplicação.
3. Criar o módulo de **Auditoria de LinkedIn** (mapa de frequência de palavras-chave das suas vagas-alvo vs. seu perfil atual) e atualizar seu perfil com base em dados reais.

## Fase 3 — Extensão Chrome/Edge (Inscrição Assistida em 1 Clique)
**Meta:** Automatizar o preenchimento de formulários sem risco de bloqueio.
1. Criar extensão Manifest V3 conectada ao seu Perfil Mestre e Dicionário de Respostas.
2. Implementar adapters na ordem de retorno mais rápido:
   - 1º: **LinkedIn Easy Apply**
   - 2º: **Gupy**
   - 3º: **Indeed**
   - 4º: **InfoJobs**
3. Adicionar upload automático do PDF específico da vaga + registro instantâneo do status na planilha/banco.

## Fase 4 — Produto Comercial SaaS (B2C + B2B)
**Meta:** Transformar o motor validado em receita recorrente.
1. Painel Web responsivo (PWA) com login multi-tenant (`organizations` + `candidates`).
2. Área B2B para consultores de carreira (troca rápida entre candidatos + relatório de progresso).
3. Billing recorrente (Stripe / Asaas / Mercado Pago) + publicação da extensão na Chrome Web Store.
4. Onboarding guiado para novos clientes montarem o Perfil Mestre em 10 minutos.
