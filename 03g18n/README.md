# 03G.18N — Piloto persistente de publicação e recuperação

**Resultado: 83/83 testes aprovados; PUBLICATION_BLOCKED.** Base: pacote 03G.18M, commit `9ed0076987ec678eacb7ccd0c325944f39f4cf83`, cuja base canônica é `bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015`. O código é exclusivamente de ensaio local, não instalável como serviço operacional. Não contém HTTP, tokens, aprovação humana, GitHub App, ações de publicação ou alteração de arquivos públicos.

## 1. Integração técnica

O piloto recalcula a proposta sintética pelo gate canônico efetivamente usado em 03G.18M, sobre os cinco arquivos com blobs verificados. O identificador do plano vincula módulo, versão, base, blob, digest da proposta, plano e conteúdo normalizado. Nenhum recibo arbitrário recebido do cliente qualifica um plano. O conteúdo do exemplo é modificado apenas em memória e não é gravado no site ou como rascunho real.

O código adapta o padrão durável de 03G.18I (intenção antes do efeito; bases distintas; verificação após reabertura) e o de 03G.18J (identidade reconhecida e estado exato; sem repetição após resposta incerta), em vez de importar as identidades fictícias fixas usadas nesses pacotes. 03G.18M é efetivamente importado e executado. São quatro arquivos SQLite: journal, fornecedor simulado Supabase, fornecedor simulado GitHub e fornecedor simulado Cloudflare, cada um com vinculação ao mesmo plano. Nenhum dos arquivos é banco remoto.

| Etapa do ensaio | Simulação | Condição observada |
| --- | --- | --- |
| proposal | Registro do plano no Supabase fictício | Recibo canônico e versão de teste |
| draft_pr | PR draft fictícia | Identidade do plano anterior |
| fixture_merge | Merge fictício, não revisão | Identidade da PR fictícia |
| fixture_upload | Versão fictícia | Marcador sintético do conteúdo e merge; não é artefato compilado |
| fixture_preview | Controle de acesso fictício | Versão exata, cenário autorizado/negado configurado |
| fixture_promote | Promoção fictícia | ID anterior, versão alvo e 100% de tráfego simulado |
| fixture_rollback | Reversão fictícia | ID da promoção e retorno de 100% à versão inicial simulada |

Esse encadeamento é um ensaio de recuperação, não uma autorização da ordem de atos reais. Gate de preview privado e autorização por ação continuam exigíveis.

## 2. Recuperação

`intent → acknowledged → confirmed`. A intenção é persistida antes do efeito. Apenas o primeiro processo que reclamou a intenção pode executar o efeito local; a confirmação e a leitura do estado são eventos separados. Reabertura e reconciliação conferem a vinculação do plano, ordens, IDs, provas, eventos e tráfego local. Confirmação exige o ID reconhecido previamente e correspondência integral; se faltar confirmação ou existir divergência, congelar a etapa, inclusive quando o estado desejado é observado. Sem replay automático de efeito. Uma interrupção após o reconhecimento e antes da confirmação permite conciliar por leitura, sem reaplicar o efeito. O estado congelado não implica que nenhum efeito ocorreu.

A trilha de eventos possui triggers contra UPDATE/DELETE ordinários; não é inviolável contra quem controla o banco, processo ou arquivos. Cada domínio usa transações locais, não atomicidade distribuída. Leituras sucessivas podem ser inconsistentes, o que é motivo para congelamento, não prova de que a condição externa real foi satisfeita.

## 3. Testes verificados

`node --test 03g18n/persistent-pilot.test.cjs 03g18m/rebase-pilot.test.cjs`

- 49 novos testes e 34 de regressão (83/83).
- 28 encerramentos reais de processos de teste: quatro pontos de falha por sete etapas. 14 sem reconhecimento permaneceram congelados; 14 com reconhecimento foram conciliados sem novo efeito.
- Dois ensaios integrais (notícias, eventos), sete etapas confirmadas cada, e duas continuações de ponta a ponta após recuperação parcial.
- Testes de corrida entre processos, perda/adulteração de prova, alteração de plano, sequência indevida, divergência de tráfego e proteção ordinária de eventos.
- Node 24; SQLite 3.54.1. Não houve acesso de rede pelo piloto ou criação de recurso externo. Resultado resumido e referências Git imutáveis em [persistent-pilot-receipt.json](persistent-pilot-receipt.json).

## 4. Contrato para futura integração operacional (não implementada)

O 03G.17H/I e a homologação 03G.17U.1 já demonstraram o contrato técnico DEV para submissão/revisão. Preservar seus controles, e não interpretar a aprovação sintética arquivada como revisão independente real.

| Fronteira | Precondição e evidência necessárias |
| --- | --- |
| Central → Supabase | Identidade autenticada ativa (AAL2, sessão válida), autorização server-side, versionamento e digest do rascunho, publicação restrita a notícias/eventos; consulta à base canônica atual; aprovação editorial independente ligada ao plano exato. Não reutilizar o ID/ator de ensaio. Proposta em estado elegível. |
| Supabase → GitHub | Intenção persistente transacional, identidade de integração dedicada e mínima; leitura do ref e diffs; App autorizada só para proposta/draft PR em branch segregada; nunca main, merge, bypass ou permissão administrativa. Resposta e leitura exatas da PR e seus SHAs. |
| Revisão e merge GitHub | Revisão humana distinta sobre head exato, autor/último pusher segregados, checks core/browser atualizados, política efetiva e aprovação expressa da ação. Automação não executa merge por sua própria iniciativa. Readback precisa comprovar merge real e árvore/diff, não SHA de test merge. |
| Build e upload/preview | Construir do commit exato e atestar bytes/manifesto/identidade antes de promoção. Upload limitado ao Worker autorizado; full UUID, leitura remota do artefato e preview privado autenticado/autorizado e negado a não autorizado. Respeitar ordem definida pelos gates. |
| Promoção e rollback | Autorização específica por ato e ambiente, baseline validado, ID de deployment reconhecido e percentuais exatos, prova remota de versão/artefato. Sem ID ou com concorrência/timeout, congelar: observação do estado desejado não comprova autoria. Reversão exige identificação do estado anterior e autorização aplicável. |

Não instalar credenciais nem alterar regras sem autorização específica. Não aplicar schema SQL, grants, permissão de usuário, rota ou Worker neste pacote. A política institucional proposta em 03G.18M permanece não aplicada. A auditoria PROD mais recente é a do 03G.18M, não uma nova consulta neste pacote.

## 5. Próximo portão

Preparar o adaptador de observação/persistência DEV com contratos concretos e auditoria de catálogo em leitura. Separar a implementação read-only do futuro escritor; validar autenticação, estado elegível e porções de evidência atuais. Não habilitar fluxo publicador, convites ou acesso adicional. O provisionamento de identidade operacional e a alteração de proteção institucional exigem autorização e serão tratados separadamente; revisão editorial e GitHub reais continuam bloqueadas até existir revisor independente.

**Nenhuma publicação, instalação, merge, promoção, mudança nos usuários ou alteração de PROD foi executada.**
