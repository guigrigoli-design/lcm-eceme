# 03G.5F • Reconciliação de simulações locais

Base da PR 24 em f6d24091447af70c38c071a19f5cdad543467710.
Resguardo backup/2026-12-12-03g5f-reconciliation. Branch dev/03g5f-reconciliation.
Usar com o diretório privado e os provedores do 03G.5E. Somente ensaio local com dados sintéticos. Não conectar a rotas públicas.

## Procedimento

1. No ambiente local confiável, chamar pending() para listar os digests sem encerramento e sem decisão. A lista inclui operações em andamento. Consultar inspect(digest) e history(digest) para conferir cada caso.
2. Verificar lastStage e lastEffect. O último efeito com registro after indica a última etapa confirmada. A ausência de confirmação posterior a before não permite concluir que o efeito ocorreu. O Git permanece simulado.
3. Para interrupted ou failed, apresentar o relatório ao revisor. Após decisão explícita, chamar reconcile({digest, snapshot, reason, bearer}) com o snapshot observado. INTERRUPTION_CONFIRMED confirma a interrupção. FAILURE_CONFIRMED confirma a falha. A aplicação de ensaio deve fornecer verifySession e authorizeReconciliation, separado do autorizador de simulação. Este recebe action reconcile, digest, snapshot, reason, userId e sessionId. Exigir confirmação humana no cliente confiável e validar a permissão no servidor. Não há interface hospedada nesta entrega.
4. Verificar reviewed e reviewedAt. Em caso de REVIEW_BLOCKED, inspecionar de novo. Nunca repetir uma decisão automaticamente. Não apagar a reserva ou trocar o diretório para reexecutar.

| Estado | Tratamento |
|---|---|
| missing | Sem registro para a chave |
| active | Bloqueio ocupado. Aguardar e consultar de novo |
| unknown | Evidência insuficiente, inclusive em reservas antigas. Preservar os arquivos |
| invalid | Sequência ou vínculo inconsistente. Investigar antes de qualquer decisão |
| interrupted | Sequência incompleta sem bloqueio ativo |
| failed | Falha explicitamente registrada e bloqueio liberado |
| completed | Simulação concluída |
| reviewed | Decisão registrada separadamente, sem alterar o desfecho original |

## Limites

Cada nova reserva cria um arquivo run-UUID.sqlite com marcador de identidade e uma conexão com bloqueio de escrita exclusivo entre escritores. A transação principal da reserva inclui a referência ao marcador. O processo libera o bloqueio ao terminar ou ao sair abruptamente. Não há prazo de expiração. Um processo suspenso mantém a reserva ativa. Manter os arquivos no mesmo diretório local, sem mover, substituir ou copiar bancos em uso. Não usar volumes de rede ou cópias desconectadas para decidir sobre atividade. Não há garantia contra manipulação por quem controla os arquivos.

O histórico de execução é separado dos registros de propriedade e decisão. Os identificadores do executor e do revisor são tratados com SHA-256, sem armazenar o token. Esses valores são pseudônimos correlacionáveis. Há uma decisão por digest, com motivo padronizado e data UTC. A conexão de revisão revalida a sessão AAL2 e exige revisor diferente do executor. A decisão usa uma transação curta com nova leitura do estado e comparação de snapshot. O papel institucional de revisor, retenção de marcadores, integração com 03G.5C e coordenação distribuída continuam pendentes.

## Testes e reversão

    node --test tests/content-review-persistence.test.cjs tests/content-review-simulate-approved.test.cjs tests/content-review-write.test.cjs

Node 24.24.0, 61 testes locais aprovados. A suíte de persistência e reconciliação passou em dez rodadas adicionais de 20 testes. O ensaio usa identidades sintéticas e inclui processos reais, competição entre revisores e saída abrupta.

Antes de integração, fechar a PR sem merge para descartar o código. Preservar os dados locais e a referência de resguardo. Não reabrir o diretório de ensaio com escritores de versões anteriores. Nenhuma migração hospedada.
