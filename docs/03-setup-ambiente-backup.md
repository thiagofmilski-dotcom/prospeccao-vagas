# 03 — Setup do Ambiente & Blindagem de Backup (Windows Novo)

Como este computador está com SSD novo, ainda não há `Git`, `Node.js` nem `Python` instalados no sistema. Siga este passo a passo rápido (~10 minutos) para destravar a Fase 1 e ativar o backup duplo (**GitHub + Google Drive**).

---

## 1. Instalar as 3 Ferramentas Base

1. **Git para Windows** (traz também o `curl.exe` e o Git Bash):
   - Baixar em: https://git-scm.com/download/win
   - Instalar mantendo as opções padrão (garantir que *"Git from the command line and also from 3rd-party software"* esteja marcado).
2. **Node.js (versão LTS)** — necessário para o Web SaaS e a Extensão Chrome/Edge:
   - Baixar em: https://nodejs.org/
3. **Python 3.12+** — ideal para o Motor Zero-Token de NLP/ATS e gerador de PDFs:
   - Baixar em: https://www.python.org/downloads/
   - **Importante:** marcar a caixinha **"Add python.exe to PATH"** na primeira tela do instalador.

*(Após instalar, feche e reabra o Antigravity para que o terminal reconheça `git`, `node` e `python` automaticamente.)*

---

## 2. Ativar Backup Automático no GitHub (Código-Fonte)

1. Crie um repositório **privado** no GitHub chamado `prospeccao-vagas` (sem README inicial).
2. Assim que o Git estiver instalado, eu executo os comandos abaixo dentro da pasta do projeto para conectar e enviar o primeiro commit:

```powershell
git init
git add .
git commit -m "chore: fase 0 - arquitetura zero-token, schema B2B e templates"
git branch -M main
git remote add origin https://github.com/<SEU_USUARIO>/prospeccao-vagas.git
git push -u origin main
```

---

## 3. Ativar Backup no Google Drive (`Projetos / Prospecção de vagas`)

### A) Mover a Planilha Mestre para a sua pasta
1. Abra a planilha já criada:
   https://docs.google.com/spreadsheets/d/1kfmtbWRliucODVOdrFGFyH2mXhcw4rnzhCQ0NB21Gko/edit
2. Clique no ícone de pasta ao lado do título e mova para `Projetos / Prospecção de vagas`.

### B) Sincronizar Documentos e CVs gerados
- **Opção 1 (Automática pelo Google Drive para Desktop):** instale o [Google Drive para Desktop](https://www.google.com/drive/download/) — assim a pasta `Projetos / Prospecção de vagas` aparece como um drive local (ex.: `G:\Meu Drive\Projetos\Prospecção de vagas`) e podemos espelhar docs, relatórios e currículos PDF direto para lá.
- **Opção 2 (Via plugin `gdrive` do Antigravity):** hoje o comando `gdrive` acusou falta do `curl.exe` nesta versão do Windows. Após instalar o **Git para Windows** (ou atualizar o Windows), podemos testar novamente o `gdrive` ou usar o Drive para Desktop.
