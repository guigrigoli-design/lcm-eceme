# Pacote 02D — homologação hospedada de convites

Base 7e55c88639721e3d18573bbca3cfea9cbedbc79a. Resguardo backup/2026-12-07-pre-hosted-invites. Branch dev/02-hosted-invites.

## Evidências do preview anterior
Versão Cloudflare 5020eb41-ae64-43a2-aa40-5ba69e16dd79, URL https://5020eb41-lcm-eceme-prod.guigrigoli.workers.dev. Upload sem promoção confirmado pelo operador. Política Worker Access Previews only / Cloudflare account members Allow confirmada por captura; teste anônimo independente ainda pendente. Usuário confirmou login admin/pesquisador, consulta, desativação/reativação, encerramento, recuperação de senha, recebimento SMTP, rejeição da senha antiga e login com nova. Auditoria DEV confirmou quatro alternâncias 04:26:44–04:27:37 UTC de 08/12/2026 e novo cutoff; logs Auth registraram atualização HTTP 200, login 200, logout 204 e invalid_credentials 400. A primeira captura de recuperação foi ambígua; formulário e conclusão depois confirmados. Site URL DEV e cinco redirects confirmados por captura. PROD não alterado.

## Alterações
Flag explícita LCM_PREVIEW_INVITES (default false); formulário apenas no perfil admin autorizado. Validação pelo servidor, confirmação humana, bloqueio de duplo envio, respostas genéricas quando envio incerto, atualização de lista após 201. Handler exige Origin exato (inclusive presença) e aceita restrição opcional de destinatário, anterior à reserva e ao envio. Não tratar Origin como prova de identidade: JWT/AAL2/RLS/RPC continuam obrigatórios. Três testes unitários novos e E2E browser via interceptação exclusivamente local do endpoint, executando handler/adaptador real com Auth, banco e Mailpit reais. Não é teste do gateway Edge hospedado. Distribuição pública dist e wrangler.jsonc inalterados.

## Implantação DEV ainda bloqueada
1. Aprovar CI e integrar via PR. Gerar pacote DEV exclusivo e enviar como nova versão NÃO promovida. Confirmar Access em janela sem sessão e registrar URL exata. Preservar preview anterior até homologar.
2. Ajustar Site URL/redirects DEV para nova URL, sem wildcard, confirmar callback .html e /auth-dev. Não alterar PROD.
3. Confirmar destinatário sintético novo, controlado pelo operador e inexistente em DEV. Implantar variante temporária DEV do index.ts com gate explicitamente restrito a projeto DEV, origin EXATO da nova versão, allowedRecipient EXATO (normalizado), verify_jwt=true. Não expor endereço em código público. Manter convites desabilitados até cumprir as condições. Nenhuma autorização para destinatários externos. O handler atual permite restrição opcional; a versão hospedada DEV continua anterior e fechada.
4. Administrador autentica com MFA e confirma envio de um convite; validar recebimento, senha, login e auditoria (actor_session_id, completed, perfil). Verificar tentativa negada com origem incorreta sem enviar e-mail. Fechar gate após teste e retirar redirects antigos quando confirmada desativação dos ambientes anteriores. Não reutilizar convite nem fazer retry automático em caso de reconciliação.
5. Confirmar revogação de credenciais legadas e Deploy Hook, testar Access anônimo e revogação efetiva de sessão hospedada. PROD depende de aprovação explícita, configuração SMTP e transição coordenada.

Sem alteração hospedada nesta PR. Sem custos adicionais.
