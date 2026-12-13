# 03G.5G • Designações temporárias em simulações locais

Base da PR 25 em 90fcaef59b1b842485434c13f60a36e56f51c5b2. Resguardo backup/2026-12-12-03g5g-governance. Desenvolvimento dev/03g5g-governance. Aplicação restrita a identidades sintéticas. A política do ensaio exige quatro identidades distintas por proposta. A composição institucional definitiva continua aberta.

## Configuração

Usar createGovernedSimulator(providers, directory) de tools/content-review/simulate-approved.cjs com Node 24 e um diretório privado exclusivo, conforme 03G.5E. O arquivo governed.sqlite é independente de simulation.sqlite. Os construtores anteriores continuam disponíveis para regressões. Não alternar entre construtores ou diretórios para repetir operações. Não há migração dos históricos nem deduplicação entre arquivos.

O serviço local confiável configura verifySession, readProposal, readHead, authorize e authorizeReconciliation conforme 03G.5D e 03G.5F. Adicionar authorizeGovernance, que valida cada ação, objeto, pessoa e sessão e retorna true somente mediante permissão específica. Separar a autoridade de designação dos revisores. O provedor deve recusar ações desconhecidas. Nunca delegar decisões de autorização, escolha do banco ou relógio ao navegador. O relógio padrão usa Date.now. A substituição de clock existe para testes determinísticos.

## Operação

| Método | Regra do ensaio |
|---|---|
| governance.appoint | Exige bearer, subjectId, role, path, starts e ends. Impede autodesignação e intervalos sobrepostos da mesma competência |
| governance.revoke | Exige bearer e id da designação. Acrescenta registro de revogação sem remover a designação |
| governance.audit | Exige bearer autorizado para audit. Apresenta emissor, titular, competência, escopo, validade e eventual revogação |
| governance.confirmApproval | Exige bearer do revisor, id da proposta e digest. Confirma uma decisão já aprovada pela fonte confiável |
| simulate | Exige executor distinto do autor e do revisor. Verifica a confirmação e as designações vigentes |
| reconcile | Exige uma quarta identidade habilitada e o relatório vigente conforme 03G.5F |

As funções approve, simulate e reconcile são concedidas separadamente para data_news.json ou data_events.json. Usar milissegundos Unix com início inclusivo e fim exclusivo. Nenhum prazo padrão ou lista de pessoas foi definido. A autoria é informada pela proposta. As operações autenticadas exigem administrador ativo, sessão válida e AAL2. O controle de leitura de pending, history e inspect cabe ao ambiente local confiável. Não expor esses métodos diretamente em rotas.

A confirmação fica vinculada à designação original, versão do conteúdo, proposta, autor, revisor e decisão. Designar novamente um revisor após a revogação exige uma nova decisão para validar a proposta. A reserva e o vínculo de competências são gravados na mesma transação. O sistema consulta a validade antes dos efeitos simulados e durante os registros de progresso. Se houver revogação após a reserva, o ensaio falha e preserva a operação para reconciliação. A reconciliação pode tratar uma execução cuja autorização já expirou, desde que a pessoa responsável pela reconciliação esteja habilitada.

## Limites e reversão

A aplicação armazena identificadores de pessoas com SHA-256, ainda correlacionáveis. As tabelas de designação e revogação não são editadas pela API. Quem controla o arquivo local pode alterá-lo. A política de retenção, o controle distribuído, a integração com a interface 03G.5C e a validação da autoridade institucional permanecem pendentes. A confirmação local não substitui o processo institucional de aprovação.

    node --test tests/content-review-governance.test.cjs tests/content-review-persistence.test.cjs tests/content-review-simulate-approved.test.cjs tests/content-review-write.test.cjs

Node 24.24.0, 79 testes aprovados. Dez rodadas adicionais de 38 testes de governança e persistência passaram. Antes da integração, fechar a PR sem merge para abandonar a alteração, encerrar as conexões e preservar o diretório de ensaios e o resguardo. Nenhuma migração hospedada.
