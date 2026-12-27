# 03G.17B — Ensaio isolado da proposta de publicação

Escopo: somente notícias e eventos, fixtures sintéticas, sem endpoint, credenciais, Supabase, GitHub App, escrita em conteúdo público, merge ou deploy.

O piloto reutiliza o gate de revisão do Pacote 03C. O cliente fornece apenas ID do rascunho, versão esperada e digest do conteúdo esperado. Adaptadores de leitura injetados retornam o rascunho do titular autenticado e os snapshots históricos e canônicos. Exige administrador ativo, AAL2, sessão válida, versão corrente, integridade do conteúdo e correspondência da identidade histórica com a política do ensaio. Recusa divergências de linhas ou ativos entre snapshots: não há rebase automático de conflitos. O preflight 03G.17A é independente e inspeciona os blobs reais; os testes 03G.17B não usam dados reais.

A proposta inclui versão, revisões, digest do conteúdo, digest do plano e resumo de campos alterados. O digest vincula adicionalmente o titular e a sessão, sem retornar esses identificadores. A confirmação explícita recalcula a proposta e revalida as leituras; o recibo não representa revisão independente, PR ou publicação. Repetição é rejeitada dentro da mesma instância em memória; não há armazenamento durável, garantia transacional entre sistemas, revisão independente ou verificação criptográfica dos adaptadores simulados.

Execução: `node --test 03g17/pilot.test.cjs` (26 casos: dois fluxos positivos e 24 cenários de bloqueio/controle). Não integrar ao runtime PROD. Próxima etapa: journal/estado persistente, revisão independente e adaptadores reais de menor privilégio em ambiente isolado, com autorização e homologação próprias.
