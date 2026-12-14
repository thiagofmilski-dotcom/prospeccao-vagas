/**
 * Adapter do Indeed Brasil.
 * O Indeed protege consultas HTTP sem navegador (HTTP 403).
 * Por política de segurança e conformidade (sem burlar proteções anti-bot),
 * vagas do Indeed serão capturadas nativamente pela Extensão Chrome/Edge na Fase 3
 * diretamente na sessão real do usuário.
 */
export async function collectIndeed() {
  return {
    jobs: [],
    note: "Indeed requer sessão autenticada no navegador — captura será feita pela Extensão na Fase 3."
  };
}
