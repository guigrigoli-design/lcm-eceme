# Pacote 02B — candidato de vínculo transacional de convites

Base: 025dd399e622d51eb8b2dd3097e55768a06111fb (PR #8 incorporada à branch backend, ainda fora de main). Resguardo: backup/2026-12-07-pre-invite-transaction. Branch: dev/02-invite-transaction.

## Evidência e hipótese
Consulta de metadados em leitura confirmou sessões do administrador com aal2 (DEV 3, PROD 4) e aal1 (PROD 1); não implica conexão atual. A função de serviço não possui SELECT/UPDATE em auth.sessions. O endpoint público confirmou signup/anon desabilitados e confirmação/email ativos. PR #8 30/30 handler e 7/7 checks. Não expor tokens, UUIDs reais ou e-mails.

## Candidato (não é migração remota)
Os arquivos em supabase/candidates/ não são migrations e não são publicados pelo Worker. Workflow gera arquivo temporário com CLI migration new exclusivamente em stack local, copia o SQL e executa pgTAP. Nova coluna opcional vincula reserva à sessão. RPCs v2 service-only chamam helper privado restrito que valida papel de serviço, administrador ativo, sessão do mesmo usuário, AAL2, prazo e cutoff. FOR SHARE em perfil e sessão procura serializar revogação com a operação SQL. Mantém funções legadas service-only para compatibilidade e usa seus controles de taxa/auditoria; portanto **não fecha o fluxo operacional ainda**. Adaptador Edge ainda não usa v2; para corte, usar session_id de JWT verificado no servidor (nunca do corpo), passar a mesma sessão nas RPCs, desativar entradas v1 independentes quando migrar a implementação, verificar estado de convites e coordenar rollout. Não conceder leitura geral de auth.sessions.
14 testes novos de ACL, reserva válida, AAL1, sessão alheia/expirada/removida, vínculo de sessão e conclusão. São testes sequenciais de autorização, não comprovam comportamento de concorrência de duas conexões; faltam teste de bloqueio/rollback e integração Auth/Edge. Email externo permanece não atômico. Validar privilégios reais do proprietário, riscos de lock/deadlock e compatibilidade da sessão AAL2 no ambiente local antes de promover. Não executar db push ou deploy remoto.

Sem alterações em DEV/PROD, no portal ou no pipeline de distribuição.
