# 03G.5D • Simulação isolada de propostas aprovadas

Base consultada em 12/12/2026 (Washington) — main 1d04d278528f770bf098d28b4e778600e14f3c6b.
Resguardo backup/2026-12-12-03g5d-isolated. Desenvolvimento dev/03g5d-isolated.

A base disponível termina na PR 22. A compatibilidade com 03G.5C ainda precisa ser verificada. Manter a PR em rascunho. Não conectar a uma rota ou a um banco hospedado.

## Contrato provisório

Instanciar createSimulator uma vez por ensaio. O servidor fornece quatro funções confiáveis. readProposal(id) lê o registro vigente com a última decisão, inclusive os identificadores canônicos do autor, revisor e decisão. O campo approvedDigest deve vir da decisão imutável. verifySession(bearer) consulta a sessão atual. authorize(grant) exige permissão explícita para simulate vinculada à sessão e à decisão, com validade verificada pelo provedor. readHead() fornece o SHA vigente de main. Nunca preencher esses dados diretamente com valores do navegador.

simulate recebe id, bearer e digest. O SHA-256 cobre a serialização JSON de path, baseSha e content nessa ordem. O executor é o ator do plano técnico. Autor e revisor devem ser distintos. A política de elegibilidade do executor cabe ao autorizador. O writer de 03C restringe a operação a um arquivo de notícias ou eventos. Todos os efeitos Git usam funções locais. O resultado simulation-only não constitui autorização para escrita.

A reserva por digest e o histórico de estados duram apenas na instância. Reiniciar perde ambos. Falhas após reserva exigem análise do histórico. Não há nova tentativa automática. Leituras separadas não oferecem atomicidade entre processos. Não usar como journal de produção. Restringir o histórico ao ensaio interno.

## Verificação e reversão

Rodar com Node 24 na raiz do projeto

    node --test tests/content-review-simulate-approved.test.cjs tests/content-review-write.test.cjs

31 casos de simulação e 10 de regressão aprovados localmente. O workflow content-write.yml inclui ambas as suítes. Interface e PostgreSQL não homologados neste ensaio. Nenhuma alteração de entrega pública. Para abandonar a proposta, fechar a PR sem merge e preservar o resguardo.

Antes da integração, comparar com a revisão efetiva do 03G.5C, adaptar os contratos e validar o percurso da interface ao journal com identidades sintéticas. Permanecem abertas as regras de designação, retenção e concorrência persistente.

## Continuidade e diagnóstico

Resguardo da PR 23 em backup/2026-12-12-03g5d-ci, commit 6b2e5d92850e98fb16e7d605e36cd7f98e8ac359. As referências abaixo foram recuperadas do histórico da conversa. Consultas diretas por SHA e branch não resolveram esses objetos no GitHub disponível.

- 03G.5B — dev/03g5-review-decisions — 62a7df97f5da918cfa35230a6e308988db5b9962
- 03G.5C — dev/03g5-review-ui — 5b9104c4fda24b8f587d1ce92f81f8acc61d1324

Falhas dos quatro provedores antes da reserva retornam PROVIDER_UNAVAILABLE sem detalhes internos. Após a reserva, o protocolo exige reconciliação e bloqueia repetição na mesma instância. Se a última verificação falhar após a PR fictícia, o último efeito registrado é pr. Nenhum estado completed é emitido. O ensaio não demonstra exclusão mútua entre processos.
