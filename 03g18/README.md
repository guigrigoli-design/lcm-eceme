# 03G.18A — Pré-voo da publicação controlada (ensaio sintético)

**Candidato de desenvolvimento, não implantável nem autorizado para publicação.**
Ponto de partida: 03G.17, commit `dd659697825d71cb91a5d9769c45823e4a5114f9`. A homologação real de revisão independente foi registrada em `03g17/dev-independent-review-live-receipt.json`. O presente pacote não reabre essa exceção, não altera perfis, MFA, convites, Supabase, Cloudflare ou a branch main.

## Resultado da auditoria em leitura

Em 29/12/2026, o DEV apresentava quatro usuários de autenticação, um administrador, nenhum rascunho ativo, uma proposta aprovada e uma rejeitada (arquivadas), e o índice único `lcm_single_administrator` restaurado. A aprovação sintética arquivada nunca é elegível à publicação. O ruleset GitHub 29071390 estava ativo, exigia PR e checks core e browser associados à integração 15368, vedava deleção e force push e não listava bypass. Porém exigia zero aprovações, não exigia aprovação do último push nem atualização estrita da branch. O endpoint de proteção legada retornou 403; esta leitura não constitui inventário exaustivo da proteção efetiva.

## Candidato

Escopo exclusivo: notícias e eventos no repositório fictício `lcm-fixture/isolated-release`, Worker fictício `lcm-fixture-release` e dados sintéticos. Reutiliza o validador e o gate canônicos já existentes; é vedada a remoção de registros. Uma aprovação editorial ativa, de outra identidade, deve corresponder à versão, conteúdo e plano exatos. O algoritmo veda um repositório, conta ou Worker real e não contém cliente de API de escrita, credencial real ou acionador de implantação.

O candidato propõe (não institui) uma autoridade de liberação distinta do autor e do revisor editorial. Cada etapa utiliza autorização Ed25519 de teste, vinculada a etapa, manifesto, nonce único, prazo de até dez minutos e recibo precedente:

| Etapa | Evidência sintética necessária |
| --- | --- |
| draft_pr | Proposta aprovada ativa, snapshot e head fixos, política forte e testes negativos simulados |
| merge | PR aberto, único arquivo permitido e bytes exatos, aprovação alheia ao autor e checks do head da integração esperada |
| upload | Merge observado, commit e artefato fixos, checks e preview privado simulado, versão anterior disponível |
| promote | Upload simulado verificado, artefato idêntico, regressão aprovada e tráfego ainda na versão anterior |
| rollback | Tráfego simulado na candidata e versão anterior fixa |
| verify_rollback | Confirmação simulada de 100% do tráfego restaurado na versão anterior |

SQLite local, com transação imediata, nonce único, sequência de estágios e registro append-only por gatilhos, rejeita repetição e alteração concorrente do estado local. A dupla leitura antes do recibo rejeita divergências observáveis. Isso não é uma garantia de atomicidade distribuída nem um registro inviolável frente a um operador com acesso ao arquivo. Não há escrita no GitHub, merge, upload, promoção ou rollback executados pelo módulo; as transições representam autorizações e observações fictícias.

## Execução

```sh
node --test 03g18/release-preflight.test.cjs
```

Node 24; sem dependências externas para a suíte. As chaves são efêmeras de teste. Os testes exercitam a sequência completa, falhas de escopo, provas ausentes, hashes divergentes, política fraca, autoria, checks falsos, expiração, assinatura adulterada, replay, concorrência e restauração simulada. O workflow novo é exclusivamente de testes e possui permissão de leitura.

## Portões que permanecem fechados

- Confirmar em sandbox real separado a App de escrita e suas negativas (push em main, merge, outro repositório), sem instalação institucional antecipada.
- Deliberar a política institucional de aprovadores, independente do MFA já homologado no DEV, e verificar as proteções efetivas da main antes de qualquer uso real.
- Ligar adaptadores autenticados a evidências independentes (API, identidade, checks, versão do Worker e tráfego), homologar concorrência entre sistemas, idempotência/reconciliação e rollback real no sandbox.
- Obter autoria e aprovação editorial efetivas, sem reutilizar dados arquivados de homologação.
- Exigir autorizações específicas para merge, upload e promoção, e plano de reversão; nenhuma dessas ações está autorizada por este pacote.

Nenhum arquivo de conteúdo público ou configuração de produção é modificado.
