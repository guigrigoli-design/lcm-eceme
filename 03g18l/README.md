# Pacote 03G.18L — auditoria consolidada de prontidão

**Data: 1º de janeiro de 2027. Resultado: PUBLICATION_BLOCKED.** Esta branch parte exclusivamente do commit canônico `bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015` de main. Contém documentação e verificação somente offline. Não é uma versão implantável, não habilita publicação e não confere autorização.

## Situação verificada

- A PR #32 foi incorporada ao main após a promoção pública registrada em dezembro. O portal foi inspecionado em navegador nesta auditoria: Central Administrativa acessível pelo menu (link), entrada de pesquisadores visível, 65 publicações (24/19/22), zero campo legado subarea_id no JSON servido. A autenticação efetiva de pesquisadores não foi testada nesta sessão.
- A Central PROD continua com capacidade de rascunhos conforme homologação anterior; o estado do projeto aparece saudável, mas as duas tentativas de SQL em PROD retornaram INVALID_ARGUMENT. A auditoria de dados publicada anteriormente não deve ser interpretada como nova verificação SQL.
- DEV: SELECT agregado em 01/01/2027 verificou 16 rascunhos, 17 versões, nenhum rascunho ativo, nenhuma proposta aprovada ativa, um administrador ativo, índice original lcm_single_administrator restaurado, usuário de teste preservado e sem perfil temporário/sessão. São contagens e verificações limitadas, não auditoria individual dos usuários.
- Os 11 arquivos da integração canônica foram novamente comparados pelos blobs proprietários do Git; todos coincidem entre o snapshot fonte e main. A base de revisão selada historicamente continua exigindo rebase explícito para cada candidato; igualdade de arquivos não substitui identidade do commit.
- PR #33 (rascunho e sem revisões) agrega evidências e workflows DEV antigos; não é candidato final de release. Não efetuar merge em bloco. PR #149 foi merge sintético em alvo isolado; PRs #148 e #150 permanecem sem merge.
- Escopo de piloto proposto: apenas data_news.json e data_events.json, conforme allowlist do gate vigente. Os 12 módulos editáveis não equivalem a 12 módulos aprovados para publicação.

## Reconciliação de todos os 13 bloqueios da 03G.18C

| Gate original | Situação | Dependência | Evidência e critério de encerramento |
| --- | --- | --- | --- |
| `ACTIVE_EDITORIAL_APPROVAL_REQUIRED` | Aberto | HUMAN | Não existe proposta ativa aprovada no DEV; aprovação técnica arquivada não qualifica. Aprovação humana independente vinculada ao rascunho, versão, digest do plano, autoria e base canônica. |
| `OPERATIONAL_APP_NOT_PROVISIONED` | Aberto | AUTHORIZATION_AND_TECHNICAL | App experimental encerrado; não equivale a integração operacional. Autorizar e provisionar identidade dedicada com instalação e permissões mínimas; comprovar leitura/escrita restrita. |
| `APP_MERGE_DENIAL_NOT_TESTED` | Parcial | TECHNICAL | HTTP 405 real no sandbox com token efêmero do Actions, não com o futuro App dedicado. Testar negativamente a identidade operacional sob proteção efetiva, em alvo descartável; nunca sondar main real. |
| `INSTITUTIONAL_APPROVAL_POLICY_BLOCKED` | Aberto | AUTHORIZATION_AND_TECHNICAL | Política institucional anteriormente observada não satisfaz a política planejada. Auditar proteção efetiva e submeter proposta de reforço para autorização separada. |
| `INDEPENDENT_GITHUB_APPROVAL_REQUIRED` | Aberto | AUTHORIZATION_AND_TECHNICAL | Regra institucional observada exigia zero aprovações. Configurar e verificar ao menos uma aprovação independente sem bypass indevido, mediante autorização. |
| `LAST_PUSH_APPROVAL_REQUIRED` | Aberto | AUTHORIZATION_AND_TECHNICAL | Aprovação do último push por terceiro não era exigida na regra observada. Exigir e verificar aprovação por pessoa distinta de quem realizou o último push. |
| `UP_TO_DATE_BRANCH_REQUIRED` | Aberto | AUTHORIZATION_AND_TECHNICAL | Strict checks não eram exigidos na regra institucional observada. Exigir checks obrigatórios sobre base atual e comprovar proteção efetiva. |
| `INDEPENDENT_GITHUB_REVIEW_REQUIRED` | Aberto | HUMAN | Não há revisão humana substantiva do candidato institucional atual. Revisão independente sobre PR e head exatos, após qualquer alteração material. |
| `EFFECTIVE_PROTECTION_UNCONFIRMED` | Parcial | TECHNICAL | Rulesets observados e negativa genérica em alvo isolado; não comprovam toda proteção institucional efetiva. Inventário completo das regras, bypasses e checks realmente aplicáveis ao candidato. |
| `PRIVATE_PREVIEW_REQUIRED` | Parcial | TECHNICAL | Preview isolado com barreira de autenticação e conta autorizada; sem teste de segunda conta não autorizada e sem candidato institucional. Preview privado do artefato candidato exato; testar acesso autorizado e negativa sem autorização. |
| `DEPLOYMENT_ATTESTATION_REQUIRED` | Parcial | TECHNICAL | Readback API e comparação de bytes de duas versões sintéticas; não comprova metadados completos ou artefato institucional. Atestar SHA-256 do artefato, build, commit, versão UUID integral, leitura remota e identidade do destino. |
| `INTEGRATED_RELEASE_REHEARSAL_REQUIRED` | Parcial | TECHNICAL | Merge/promoção/rollback sintéticos reais em sandbox; recuperação e reconciliação locais em 18I/18J, sem escritor institucional operacional. Ensaiar cadeia vinculada à proposta exata com adaptadores autorizados, reconciliação, recuperação e rollback. |
| `PRODUCTION_AUTHORIZATION_REQUIRED` | Aberto | AUTHORIZATION | A autorização anterior de rollout público não cobre publicação editorial futura. Autorização específica por ação de merge, upload e promoção/rollback real conforme gates. |

Os cinco gates parciais acumularam evidência técnica sem fechar o requisito do candidato/identidade operacional. Os oito abertos não têm comprovação suficiente. Os 13 continuam bloqueando publicação real. Não usar teste técnico com duas contas como revisão institucional humana.

## Evidência rastreável

Os 16 registros foram lidos por commit imutável e seus blobs conferidos. Relação completa, baseline, resultados agregados, fontes históricas, limitações e etapas no [manifesto](readiness-manifest.json).

## Próximas etapas

1. Recuperar a verificação SQL PROD somente em leitura; preparar diagnóstico e proposta de fortalecimento das regras institucionais sem aplicar mudanças.
2. Isolar piloto notícias/eventos na base canônica e preparar rebase explícito; desenvolver adaptadores restritos em modo offline/simulado com reconciliação e recuperação.
3. Preparar preflight e plano de credenciais mínimas; provisionamento, testes reais mutantes e alterações de regras somente se e quando especificamente autorizados.
4. Obter revisão editorial real e revisão GitHub independente do candidato preciso, por pessoa distinta e habilitada; não forjar aprovação.
5. Com controles validados, solicitar autorização específica para merge/upload/promoção e rollback; nenhuma etapa deste manifesto os executa.

A área de pesquisadores e a emissão de convites permanecem trilha separada. Não reativar convites, alterar usuários ou conceder exceção administrativa por este pacote.

## Verificação offline

`node 03g18l/check-readiness.cjs` verifica consistência interna deste registro; não consulta rede, não valida novamente os serviços, não cria credenciais e não é agente de autorização. O resultado esperado é documentação consistente e publicação bloqueada, não aprovação de release.
