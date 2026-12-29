# 03G.17A — preflight de publicação (26/12/2026, EST)

## Resultado de leitura
Comparação dos blobs Git da origem da composição administrativa operacional (49557aac...) e da main pós-PR #32 (bff46ab...): 10 arquivos JSON editáveis, correspondentes a 12 módulos, e scripts/public-assets.json, exatamente iguais nos 11 blobs. 65 publicações distribuídas 24/19/22 sem classificação antiga. A Central incorpora base 1d04d278... e digest de snapshot anteriormente selado; o fato de os bytes de origem coincidirem não torna a revisão embutida atual. Não substituir base/digest de rascunho nem atualizar linhas de histórico por SQL. Rebase/revalidação explícitos são indispensáveis antes da submissão de um rascunho. A auditoria compara código de origem, não lê o snapshot privado em execução.

## Limites do mecanismo atual
- Worker PROD administrativo integra sete operações: snapshot, prepare, admission/prepare, drafts save/list/load/archive. Não há endpoint de submissão ou promoção (03g10/derive-prod.cjs, worker-store.cjs e composição).
- Main: gate.cjs, writer.cjs, reconciliation.cjs e journal permitem somente data_news.json e data_events.json; não se deve ampliar allowlist isoladamente. A preparação editorial dos outros módulos é distinta da escrita persistente em GitHub. Transferência aluno/pesquisador exige atomicidade multiarquivo; fora do piloto.
- journal e decisões humanas auditáveis são candidatos isolados, sem afirmar implantação real; decisões hold/escalate/refer_for_review não são autorização de merge/publicação. O ruleset main exige PR e checks, mas 0 aprovações formais e revisão externa ainda pendente. A App institucional não deve ser habilitada até prova negativa de push direto e merge (somente sandbox) e aprovação de escopo.
- Publicação não é sinônimo de merge: Worker público sem conexão Git direta. Pipeline necessita criação de versão, prévia protegida, regressão e promoção humana separada, com versão anterior pronta para reversão. Nenhum token público/admin será reaproveitado.

## Sequência proposta (sem habilitação PROD)
1. 03G.17A: preflight local/CI sem credenciais; inspeção exclusivamente Git dos SHAs e recusa de drift. 11 casos unitários (1 positivo, 10 negativos); o resultado positivo continua BLOQUEADO para publicação.
2. 03G.17B: piloto notícias/eventos, somente fixture sintética e repositório privado descartável/isolado. Validar rebase explícito de rascunho pelo conteúdo atual, preservando versão anterior e identidade do ator/sessão. Validar campos, diff de arquivo único, digest novo vinculado a revisão canônica e aprovação separada. Não permitir exclusão, alteração de caminho, replay, troca de ator, stale main; validação repetida antes de cada efeito. Nenhum efeito remoto em caso de falha prévia.
3. 03G.17C: journal persistente e reconciliação; teste de interrupção em cada efeito Git, reserva durável e proibição de retry automático. Conferir credenciais App restritas ao sandbox; não instalar App institucional nem alterar ruleset sem aprovação. Observar negativa de escrita direta e merge.
4. 03G.17D: fluxo controlado de PR rascunho → revisões/checks → merge humano → build autenticado → upload isolado → regressão → promoção expressa. Homologar esta sequência em ambiente isolado; publicação efetiva de PROD exige autorização própria, rollback e verificação pós-deploy.
5. Expandir por módulo somente após testes de validação, campos imutáveis, integridade referencial e concorrência; IC e transferências com consistência transacional multiarquivo. Preservar todos os rascunhos existentes, convites fechados e perfis somente leitura.

## Condição de encerramento
Este pacote inicial não faz merge, deploy, SQL, escrita institucional de conteúdo nem acesso a credenciais. O código só lê objetos Git locais e emite metadados/digests/contagens, sem dados de registros. O workflow tem contents:read, checkout sem persistir credenciais, sem ambiente PROD e sem token Cloudflare. A revisão independente segue pendente.
