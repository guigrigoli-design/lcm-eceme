# 03G.18M — preparação do piloto de notícias e eventos

**Resultado: preflight offline aprovado; publicação real bloqueada.** Branch criada a partir da revisão canônica `bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015`. Não modifica os arquivos públicos, runtime, workflows ou ambiente DEV/PROD.

## 1. Recuperação da auditoria PROD

O conector retornou timeout de conexão tanto em SELECT mínimo quanto em listagem de tabelas. O painel Supabase, na sessão autorizada, executou somente SELECTs agregados. Observação principal em 2027-01-01 15:34:33 UTC. Dois usuários, dois perfis, um administrador ativo e um fator MFA administrativo verificado; nenhum pesquisador ativo; 12 rascunhos, zero ativos, 13 versões, 13 digests distintos, 12 eventos de arquivamento e uma tentativa de convite. Seis tabelas LCM (três públicas e três no schema privado de rascunhos) com RLS. Zero concessões diretas de INSERT/UPDATE/DELETE/TRUNCATE a anon/authenticated nas tabelas verificadas; índice de administrador único presente. Consultas distintas, não um snapshot transacional; não houve login de pesquisadores, teste de RPC, consulta de dados pessoais ou escrita. Histórico de tentativa de convite não comprova por si só todas as barreiras atuais de convites.

## 2. Rebase explícito

A leitura por commit imutável comprovou paridade dos três blobs relevantes entre a revisão histórica selada, a fonte administrativa e main. Os registros são preservados; o rebase não modifica snapshots selados nem transfere aprovações. As cinco entradas locais (três arquivos JSON e dois arquivos do gate/validador) são verificadas por Git blob hash antes de calcular o plano. O piloto reutiliza a implementação canônica de `createReviewGate`.

- Dois caminhos permitidos: data_news.json e data_events.json.
- Comparação explícita das identidades de revisão; digest dos bytes originais e normalizados; vinculação ao caminho, versão sintética, regra de validação e inventário de ativos.
- Os testes usam os dados públicos reais como baseline, acrescentando apenas uma marca sintética de teste em memória. As propostas resultantes nunca são gravadas no arquivo do portal nem persistidas como rascunho real.
- Mudanças de base, arquivo, digest, escopo, esquema, imagem, link e identidade de evento são bloqueadas. Reconciliação local pura recusa ausência de evidência ou divergência, sem retry automático.
- O token e as identidades dentro do gate são marcadores artificiais e não autenticam usuários reais. O campo de revisão canônica observado é apenas um pino local; não substitui leitura de head live no candidato futuro. A comparação do recibo não é assinatura, ledger durável, autorização ou transação distribuída.

## 3. Testes

`node --test 03g18m/rebase-pilot.test.cjs`: 34/34 aprovados. Executado localmente em checkout mínimo reproduzido dos bytes canônicos lidos no GitHub. Não houve chamada de rede pelo piloto, credencial, criação de PR ou implantação. O verificador exige que os arquivos canônicos estejam em seus caminhos normais no checkout.

## 4. Proteção institucional: proposta não aplicada

Verificação direta do ruleset 29071390, ativo para a branch default, lista de bypass vazia. Exige PR e checks core/browser, descarta aprovações antigas, resolve conversas, bloqueia exclusões e force pushes. Não exige aprovação independente (0), aprovação do último push por terceiro ou branch atualizada.

| Controle | Atual | Proposta |
| --- | --- | --- |
| Aprovações obrigatórias | 0 | 1 |
| Aprovação do último push por outra pessoa | Não | Sim |
| Checks em relação à base atualizada | Não | Sim |
| Proteções existentes e lista vazia de bypass | Vigentes | Preservar |

O reforço é dependente de autorização específica e existência de pessoa habilitada; aplicá-lo agora pode impedir merges até que haja revisor. Não modificar regras, criar bypass nem reduzir proteções. Verificar proteção efetiva e comportamento de checks com PR de candidato após autorização. Continuação da 03G.18H/18L, sem alegar inventário completo de regras efetivas.

## 5. Próxima dependência

O rebase e preflight sintéticos podem avançar sem segundo revisor. Falta adaptar a reconciliação persistente 03G.18I/18J aos contratos da revisão canônica, vincular proposta real a rascunho/versão/autor/controle de estado e verificar autenticação, identidade de uma GitHub App operacional restrita e controles efetivos. Preparar especificação de adaptadores e testes de recuperação/confirmação sem provisionar credenciais ou efetuar escrita externa. Para release real, exigir revisão editorial e GitHub humana independente e autorização específica. A trilha dos pesquisadores e convites não se altera.

Manifesto e resultados agregados: [pilot-baseline.json](pilot-baseline.json). 
