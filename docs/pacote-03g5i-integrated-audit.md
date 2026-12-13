# 03G.5I • Auditoria integrada do ciclo administrativo

Base da PR 27 em a181513fd7738e211bff3fae743add1a51d0d94d. Resguardo backup/2026-12-12-03g5i-audit. Desenvolvimento dev/03g5i-integrated-audit.

## Resultado

O primeiro ensaio com confirmação desvinculada mostrou uma operação na contagem disposalReview mesmo sem evidência suficiente da aprovação. A retenção conferia a competência do revisor sem estabelecer qual confirmação sustentara a reserva. O relatório era somente leitura e não executou descarte.

No modo governado, cada nova reserva agora grava na mesma transação o vínculo com a confirmação exata e uma impressão SHA-256 do digest, vínculo, instante da confirmação, caminho, identidades pseudonimizadas e designações de aprovação e execução. O código verifica essa evidência durante a execução, antes da decisão de reconciliação e no relatório de retenção. Uma referência inválida bloqueia o progresso e mantém o registro em unresolved com o motivo missingEvidence. O pedido de uma nova execução não libera a reserva anterior.

O arquivo local governed.sqlite ganha a tabela approval_evidence_v1 ao abrir o simulador governado. Não há preenchimento retroativo. Operações de versões anteriores sem evidência permanecem preservadas e não admitem decisão de reconciliação nesse modo. Investigar a origem antes de qualquer correção. Não reconstruir vínculos por semelhança, apagar reservas ou alternar entre bancos para repetir operações.

## Cenários e evidências

| Ensaio | Critério verificado |
|---|---|
| Notícias e eventos, dois casos | Proposta aprovada sintética, designações, confirmação, processo filho interrompido antes do commit simulado, reinicialização, decisão por quarta pessoa e retenção |
| Término normal | A elegibilidade simulada para análise de descarte não remove a reserva |
| Confirmação alterada | Mudança no instante da confirmação impede a classificação para descarte |
| Operação antiga | Ausência do vínculo impede reconciliação e descarte |
| Substituição da confirmação | Outra confirmação da mesma designação não satisfaz o vínculo original |
| Alteração da autoria | A inconsistência bloqueia a decisão |
| Perda de evidência durante a operação | O último efeito confirmado permanece a árvore simulada |

Nos dois primeiros percursos, o teste compara os registros de designação, confirmação, atribuição, evidência, eventos e propriedade antes e depois da decisão e da retenção. Verifica também os papéis, a rejeição da consulta antiga, as consultas de retenção com e sem bloqueio, a impossibilidade de revisão duplicada e o impedimento de repetição.

## Reprodução e limites

    node --test tests/content-review-integrated.test.cjs
    node --test tests/content-review-*.test.cjs

No ambiente local com Node 24.24.0 foram aprovados 100 casos nas seis suítes selecionadas. Os oito casos integrados passaram em dez repetições adicionais. As alterações deliberadas de evidências ocorreram em bancos sintéticos temporários. Os prazos de teste não definem política institucional.

A impressão sem chave detecta inconsistências. Quem controla o banco e o código pode recalculá-la. O ensaio começa com uma decisão sintética e não certifica a interface 03G.5C, contas reais, banco hospedado, integridade contra administradores locais ou publicação. Para abandonar a proposta, fechar a PR sem merge, preservar o resguardo e manter separados os diretórios de ensaio de cada versão.
