# 03G.18O — observador DEV de publicação

**Resultado: catálogo DEV revalidado, adaptador de leitura testado localmente; PUBLICATION_BLOCKED.** Branch derivada de 03G.18N, commit `80f132b97decaf60b674460bc59a9584d4403d19`. Código isolado, não implantado.

## 1. Evidência efetiva de leitura

Em 01/01/2027 16:57:14 UTC, consultas de catálogo e SELECT agregado no projeto LCM-ECEME-DEV retornaram: 4 usuários, 3 perfis, 1 administrador ativo com fator MFA verificado, 2 pesquisadores ativos, 16 rascunhos (0 ativos), 17 versões, 28 eventos de arquivamento, 2 tentativas de convite, 5 eventos de auditoria de publicação. Há três propostas históricas (submitted, approved, rejected), mas nenhuma corrente e nenhuma aprovação corrente com revisor distinto habilitado.

Oito tabelas LCM são protegidas por RLS; não há concessões diretas de escrita a anon/authenticated. O índice lcm_single_administrator possui a definição original. A função RPC de publicação permanece disponível a authenticated, não anon; seu wrapper é SECURITY INVOKER e a função interna SECURITY DEFINER. Os dois corpos SQL foram comparados por SHA-256 de prosrc com o texto do arquivo 03g17/publication-bridge-candidate.sql no commit dd659697825d71cb91a5d9769c45823e4a5114f9: correspondência exata de ambos, search_path vazio em ambos. Os helpers de avanço, decisão e submissão não têm EXECUTE de anon/authenticated. Os RPCs de convite negam essas duas roles; seus grants preexistentes de service_role foram preservados.

Isso comprova catálogo, corpo de funções e contagens, não uma nova prova de login, chamada autenticada, todas as políticas efetivas ou ausência de capability privilegiada. Nenhum dado pessoal bruto ou conteúdo de rascunho foi extraído. Não consultei a produção neste pacote; a observação PROD de 03G.18M continua sendo a referência anterior.

## 2. Observador de menor privilégio

O candidato `dev-observer.cjs` possui uma única operação exposta, inspect. A função DEV existente é multiplexada e também contém submit/review; o novo adaptador **não** oferece seleção de operação, nem executa essas alternativas.

- Origem e RPC DEV fixas; somente mensagem HMAC de inspect, com ator e sessão verificados por adaptador server-side, sem credencial service_role, sem API direta de tabela, sem redirects.
- Valida AAL2, perfil ativo, sessão válida e base canônica antes e depois da leitura; reexecuta o gate canônico e compara o digest do plano/conteúdo.
- Valida estritamente resposta, histórico e estado. Metadados mínimos sem conteúdo bruto, IDs de atores/sessões ou confirmação HMAC para aprovar.
- Ausência de resposta, timeout, negado, divergência ou mudança de sessão/base bloqueiam a observação; não há retry automático. Mesmo estado approved/current no DEV não equivale a revisão humana independente ou autorização.
- A configuração exige transporte, verificador de sessão e leitor canônico injetados por servidor confiável. Este pacote não implementa o vínculo operacional com runtime, não obtém segredo nem autentica um usuário real.

## 3. Testes

`node --test 03g18o/dev-observer.test.cjs 03g18n/persistent-pilot.test.cjs 03g18m/rebase-pilot.test.cjs`

126/126 aprovados (43 novos e 83 de regressão). Os arquivos públicos canônicos e o gate foram recuperados do GitHub por commit; respostas e atores dos testes foram sintéticos, não RPCs reais. Cobrem autorização, destino e operação fixos, integridade de conteúdo/plano, estado/histórico, isolamento de metadados, sessão e base alteradas, resposta HTTP e timeout sem repetição. A auditoria SQL real descrita acima é independente desses ensaios.

## 4. Próxima etapa

Preparar um candidato de composição server-side somente leitura com o verificador real de sessão já existente e leitor canônico autenticado, sem novo token, alteração de privilégios ou habilitação de operação de escrita. A homologação autenticada de uma inspeção ou teste negativo deverá ser autorizada e executada com identidade DEV já habilitada, sem criar rascunho real elegível, sem convocar revisor fictício ou reaproveitar aprovação arquivada. Se nenhuma proposta válida puder ser inspecionada, registrar a negativa e manter o gate fechado. A futura revisão institucional e identidade de escritor demandam condições e autorizações separadas.

Referência de observação e testes: [dev-observation-receipt.json](dev-observation-receipt.json). Documentação Supabase: [segurança de dados](https://supabase.com/docs/guides/database/secure-data), [changelog](https://supabase.com/changelog.md).

**Nenhuma alteração em DEV, PROD, administração, convites, regras GitHub, credenciais ou publicação foi executada.**
