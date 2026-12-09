# Pacote 03C — candidato de journal transacional (fase 4)

Dependência: PR #18 (a94307a1), por sua vez dependente da #17. Sem merge, deploy, instalação de App, credencial real ou alteração de banco hospedado. O SQL está em tools/, não em supabase/migrations/, deliberadamente: não é uma migração autorizada.

- Reserva global por digest com chave primária e ON CONFLICT; a reserva e o primeiro evento são atômicos.
- Registro append-only, serializado pelo bloqueio da reserva, com transições limitadas e referências conhecidas preservadas. Estado de reconciliação é terminal para a rotina automática.
- Schema privado sem acesso aos papéis anon, authenticated ou service_role. Funções SECURITY DEFINER com search_path vazio, chamadas somente por papel dedicado e verificação de session_user; nenhum acesso direto às tabelas pelo papel escritor. O proprietário deverá ser papel confiável, não utilizado pelo endpoint. Não expor o schema no Data API.
- Adapter com query parametrizada e resultado booleano estrito; não instala driver, não cria conexões e não é acionado pelo frontend. Cada chamada deve executar em transação independente, confirmada antes de retornar; não envolver a submissão completa em uma única transação. O papel dedicado deve ser concedido somente ao login de backend, nunca aos usuários web.
- CI com PostgreSQL 17 descartável, dois processos disputando uma reserva, testes de privilégios e transições, contrato do adapter e regressão da distribuição. Ainda não comprova integração com Supabase local, pool de conexões, recuperação após crash ou escrita no GitHub.
- Se houver perda de resposta após reserva/registro, não reenviar automaticamente; inspecionar estado persistido e objetos GitHub. Um journal interrompido antes do primeiro efeito também exige análise; não há mecanismo automático de desbloqueio. A próxima fase deve implementar reconciliação de leitura sem liberar a exclusividade nem excluir refs e validar a integração com Auth e conexão real em ambiente descartável.

Referências: https://supabase.com/docs/guides/api/securing-your-api ; https://www.postgresql.org/docs/current/sql-insert.html . Nenhuma aprovação humana ou proteção de main é inferida do digest ou de CI verde.

## Reconciliação e revalidação
Após integração autorizada da #18, base main 3123da2577180d26ad16276d6ae564e1e678965d. A #19 foi redirecionada para main. Correção de concorrência homologada anteriormente em duas execuções com vinte disputas cada (48203941219 e 48203933481). Esta revisão documental aciona nova CI para confirmar a integração; nenhuma promoção autorizada.
