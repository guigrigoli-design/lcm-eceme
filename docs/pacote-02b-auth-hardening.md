# Pacote 02B — validação de requisições e auditoria Auth

Base validada: 42791f133a4c580870e4cefd1a21e3dd9c306502 (PR #7, 9/9 checks). Resguardo: backup/2026-12-07-pre-auth-hardening. Branch: dev/02-auth-hardening. PR dependente da #7; não fazer merge na main diretamente.

- Handler limita a requisição JSON a 4096 bytes durante leitura do stream, rejeita comprimento declarado excessivo, mídia incorreta e UTF-8 inválido. Adiciona seis testes; não modifica lógica de autorização, RLS, callbacks ou comportamento legítimo. Não houve deploy de função.
- Workflow consulta somente GET /auth/v1/settings dos dois projetos, com chaves publicáveis existentes extraídas como texto de referência fixada; não imprime chaves, não executa código antigo, não envia e-mail, não autentica usuários. Campos não expostos aparecem null. Confirma cadastro público/anônimo desabilitado, confirmação de e-mail e provedor de e-mail, se endpoint retornar informações necessárias. Não valida SMTP, redirects, flag de convites nem todas configurações administrativas.
- Consulta SQL remota em leitura identificou um fator MFA verificado para o administrador em cada ambiente; 3 sessões DEV e 5 PROD correspondem a perfil ativo, cutoff e prazo (não significa usuários conectados agora nem todas AAL2). Uma tentativa de convite completed em cada ambiente. service_role não possui SELECT/UPDATE em auth.sessions nem USAGE em lcm_private. Não ampliar esses privilégios diretamente.

## Reforço transacional ainda pendente

A Edge Function existente valida o JWT/sessão em chamadas separadas das RPCs de reserva/conclusão; permanece janela residual de concorrência. Próxima alteração deve vincular reserva e conclusão à sessão autenticada AAL2 e ao mesmo ator, validar sessão e cutoff dentro da transação e manter privilégio mínimo. Não conceder acesso amplo a auth.sessions; avaliar helper restrito e testes de revogação/concorrência, sem mutar tabelas Auth gerenciadas. A entrega de e-mail externa não é reversível nem atômica. A proposta exige migração nova gerada por CLI, teste em stack local e autorização antes de aplicar no DEV. CLI indisponível no ambiente de execução atual; não inventar nome de migração ou modificar migrações históricas.

Sem alteração de usuários, banco remoto, site público, Cloudflare, chaves ou custos.
