# Pacote 03C — reconciliação de falhas externas
Dependência: PR #20. Candidato isolado; não é endpoint, não altera o journal, não instala aplicação e não escreve no GitHub.
## Contrato
Recebe bearer e digest; requer administrador ativo, AAL2 e sessão válida antes e após leitura. O snapshot do journal é fornecido por adaptador confiável e nunca pelo cliente. Lê somente repositório canônico com GET: ref determinística, main, PRs pelo head, commit e seu pai, diff entre SHAs, arquivo pelo SHA imutável. Confere hash Git blob, digest de conteúdo, caminho único e metadados. Não retorna conteúdo, token, sessão ou erro upstream.
Resultados incluem MATCHING_DRAFT_PR, MATCHING_REF_NO_VISIBLE_PR, NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT, CONFLICTING_REF, CONFLICTING_PR, CONFLICT_OR_REMOVED_REF, AMBIGUOUS_PRS, PR_CHANGED_REQUIRES_REVIEW, JOURNAL_CHANGED e UNCONFIRMED. Todos exigem revisão humana e não autorizam retry. Um 404 não prova inexistência; objetos órfãos podem existir e permissões podem ocultar recursos. A leitura não é snapshot distribuído atômico; conferir novamente antes de qualquer decisão. Divergência de main é sinalizada; PR encontrada não equivale a autorização ou publicação.
## Operação de incidente
1. Suspender submissões para o digest; preservar reserva e eventos.
2. Obter relatório com credencial read-only separada; revisar estado, SHAs, diff e PR no GitHub. Nunca registrar token, chave privada ou conteúdo sensível.
3. Se PR correspondente existir, encaminhar ao humano; se ref existir sem PR, preservar a ref e analisar causa; se ausência ou conflito, manter bloqueio e investigar. Não excluir, atualizar refs, recriar PR, liberar reserva ou fazer merge automaticamente.
4. Registrar decisão humana em fluxo de auditoria separado ainda a desenvolver. Não sobrescrever eventos históricos. Não confundir reconciliação de efeitos com recuperação operacional.
## Pendências
A leitura persistente agora possui candidato SQL privado, role observadora com privilégios por coluna e RLS, consulta parametrizada e testes em PostgreSQL descartável. Pendentes: provisionamento de login restrito, revisão de integração e captura de decisão humana, proteção contra leitura concorrente de estado ativo e validação integrada local/DEV. Os testes atuais usam respostas sintéticas; nenhuma escrita real, credencial ou migração.
Referências: https://docs.github.com/en/rest/commits/commits e https://docs.github.com/en/rest/pulls/pulls .

O observador de backend pode consultar metadados não identitários de todas as reservas; o endpoint deverá exigir administrador AAL2 e limitar consulta a digest validado. Não conceder role ao Data API ou ao navegador. SQL fora das migrations; nenhuma execução hospedada.

## Reconciliação após merge autorizado da #20
Base main 3b64a5541fda6aada566ed6df270bb804005e807. PR #21 redirecionada para main. Revisão b749284d aprovada em CI específica e regressão; nova CI acionada para a base integrada. Merge e instalação não autorizados.
