# 03G.18R — Composição privada do runtime e sessão da Central DEV

**Status:** grafo servidor completo recomposto e exercitado em Node, overlay administrativo composto e contrato de sessão homologado localmente. **Não é um pacote implantável.** Nenhum Worker foi carregado, promovido ou alterado.

## Proveniência e montagem

- Base canônica LCM: `bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015`. Pai: `e591ff03758e5bada0d4678428df1ecb8df22deb`.
- Foram recuperados os 20 blobs do manifesto original do runtime protegido no repositório sandbox, inclusive os seis modelos cujas cópias locais divergiam, o entrypoint e a referência Wrangler. Os 50 registros complementares do manifesto foram verificados; as dependências de 03G.18P/03G.18Q continuam pinadas.
- A montagem privada contém 66 arquivos (mais o recibo local), 41 dependências alcançáveis a partir do entrypoint de teste, 23 arquivos no overlay da Central e 11 arquivos da árvore isolada do observador. Utiliza snapshot artificial selado, RSA sintético e transporte injetado; não contém segredo real, usuário real, snapshot institucional, nem executa rede externa.
- O entrypoint original permanece byte a byte preservado. Como o Node atual exige atributo de importação JSON, apenas o entrypoint de teste local recebe esse atributo. A referência de Wrangler é guardada com nome não operacional; nenhuma execução Wrangler foi efetuada. O grafo foi carregado em Node, não em workerd.
- O runtime servidor, o snapshot e o observador não são inseridos no overlay público. A montagem não oferece um `dist-auth-preview` completo: faltam o SDK vendor, a configuração de autenticação gerada, folhas de estilo/ativos externos ao overlay e os demais assets públicos verificados da versão operacional. Não se pode usar seu snapshot artificial para um deploy.

## Sessão e segurança

`central-compose.cjs` inclui um painel oculto e inerte, montado somente no DEV com convites e escrita de perfil bloqueados. Reutiliza exatamente a ponte institucional já existente, sem segundo cliente Supabase, segundo listener de autenticação, armazenamento de JWT ou nova autorização. O painel é revogado junto à Central, inclusive em logout, perda de papel, sessão inválida ou AAL1; resposta tardia não reaparece.

O servidor composto executou a rota `/api/admin/publication/observe` com 22 chamadas de transporte sintético, usando o Access assinado e o verificador administrativo reais. Snapshot legado e listagem de rascunhos foram exercitados com o handler legítimo; a inspeção legada de publicação permaneceu bloqueada com seu binding prévio desligado. O recurso de observação exige ativação explícita. Não foi liberado nenhum gate de publicação.

## Execução local reproduzível

Preparar quatro diretórios de entrada com os blobs nos caminhos e revisões constantes dos manifestos. `runtime` contém os 20 blobs verificados do antigo manifesto original; `sandbox` contém os modelos, fixtures e transformações pinados; `host` contém a página e controlador da revisão operacional; `public` reúne os arquivos GitHub dos manifestos dos pacotes 03G.18P/Q/R. Os objetos originais privados não são republicados neste pacote.

```sh
LCM_18R_BUILD=explicit-synthetic-local-only node 03g18r/prepare-private.cjs /entrada/public /entrada/runtime /entrada/sandbox /entrada/host
LCM_18R_STAGE=/diretorio/dest LCM_18R_Q_STAGE=/diretorio/qstage node --test 03g18r/candidate.test.cjs 03g18r/session-integration.test.cjs
```

O primeiro comando devolve os dois caminhos temporários. O estágio é exclusivamente local (diretórios 0700, arquivos 0600). O grafo servidor e o contrato da interface foram executados em Node/VM. O executável Chromium continua ausente e Wrangler/workerd também não estão instalados; portanto os testes não provam execução no navegador, borda, CPU ou empacotamento final de Cloudflare. A homologação real em navegador e a composição do inventário integral de assets ainda são gates, não meras formalidades.

## Evidência

231 testes completados, 231 aprovados (26 novos; 205 regressões). Auditoria de 2027-01-01 em Supabase DEV exclusivamente SELECT: 4 usuários, 1 administrador ativo com MFA, 2 pesquisadores, 16 rascunhos arquivados, 17 versões, 0 propostas com rascunho ativo, 8 tabelas com RLS, 0 tabelas com escrita direta por anon/authenticated, 0 RPCs de convite executáveis por esses papéis e índice original preservado.

Próximo gate: concluir inventário do pacote operacional a partir do CI/estágio autorizado, com SDK e assets completos; executar Chromium funcional e Wrangler/workerd em ambiente autorizado; comprovar que snapshot e configurações correspondem à versão institucional, sem substituir por dados fictícios. Somente então avaliar autorização específica de upload DEV sem promoção. Não requer segundo revisor para essas verificações técnicas; publicação permanece bloqueada.
