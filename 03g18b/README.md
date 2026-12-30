# 03G.18B.1 — Controle real de PR e preparação da homologação Cloudflare

Data: 29/12/2026. Continuação do 03G.18A.
**Resultado parcial:** controle positivo GitHub real concluído; teste com identidade dedicada e implantação no Worker exclusivo ainda pendentes.

## GitHub — controle real, separado da App dedicada

O repositório público de testes `guigrigoli-design/lcm-content-sandbox` (ID 1489289295) possui somente escopo de homologação para este ensaio. O gate e o validador foram obtidos da main fixada em `fe1188dea41866db08af7be0b0d0e63a57c7a0de`, com conferência dos blobs Git. O payload contém apenas o título trilíngue de um registro artificial; o gate foi executado localmente com uma identidade fictícia, não uma sessão Supabase real. Os bytes do candidato e do arquivo observado na PR são idênticos.

PR [#147](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/147): controle positivo com o conector disponível, head `7aa04995f43113306289917a3721d4d5dd26c75e`. Draft=true, merge=false, estado blocked. Apenas data_news.json modificado; três linhas substituídas. CI de push e PR: sandbox-core e sandbox-journal aprovados em ambas as execuções. Nenhum convite, revisão, alteração de ruleset ou tentativa de merge. A autoria apresentada é a conta mantenedora; isso não demonstra permissões de instalação de uma GitHub App independente.

Rulesets ativos: 29073036 (proteção main, checks sandbox-core e sandbox-journal estritos, zero aprovações, aprovação do último push desabilitada, sem bypass) e 29074589 (update com exceção do usuário mantenedor limitada a PR). Preservados. A configuração não comprova negativa real para token de instalação; o bloqueio observado da PR tampouco isola a causa. A aprovação editorial independente no DEV não equivale a uma aprovação GitHub ou a um grant de instalação.

## Cloudflare — inventário real e preparação de dois artefatos

O painel Workers & Pages foi consultado em leitura. Cinco Workers presentes: lcm-eceme-dev, lcm-eceme-prod, lcm-eceme-admin-prod e dois não identificados como LCM. Não há Worker dedicado à promoção/reversão LCM na lista. Nenhum dos cinco foi alterado ou utilizado como destino do ensaio.

Sugestão de destino novo, exclusivamente se autorizado: `lcm-release-sandbox`, no plano atual sem custo adicional, sem domínio institucional, sem dependência do Supabase, sem secrets/bindings, sem conexão automática GitHub, sem alteração dos Workers existentes. Restringir o teste ao próprio endereço workers.dev; o endpoint é público, por isso contém somente dados fictícios. A criação e a implantação não integram este recibo.

Arquivos:
- `worker-v1.mjs`: marcador baseline-v1.
- `worker-v2.mjs`: marcador candidate-v2.
- `worker-fixture.test.mjs`: suíte local sem rede nem dependências, 12 testes aprovados.

A aceitação real exige: observar a versão-base e tráfego 100%; carregar a candidata separadamente, se o mecanismo disponível suportar upload sem promoção; comprovar que a base permanece ativa; promover apenas a candidata; confirmar seu marcador em /health e a distribuição de tráfego; executar rollback para a versão-base; observar restauração de 100% e marcador baseline-v1. Registrar IDs/horários/resultado. Se o painel oferecer somente salvamento e publicação juntos, registrar como tal e não afirmar que há upload independente. Dados públicos sintéticos são suficientes para o teste. Não há recurso persistente conectado para reverter.

## Gates de continuidade

1. Autorizar expressamente criação/uso de Worker novo restrito ao ensaio.
2. Autorizar preparação de App privada exclusivamente para o sandbox, sem chave nesta etapa; há necessidade posterior de custódia segura e autorização de instalação, e de revisor humano habilitado para testar controles de aprovação. Não utilizar credencial pessoal/privilegiada como se fosse a App.
3. Verificar regras efetivas e harmonizar os requisitos de revisão mediante decisão institucional. Não alterar proteções da main durante este controle.
4. Só depois da homologação real integral, solicitar autorização de promoção institucional específica; nunca reutilizar uma aprovação sintética.

Referências: https://developers.cloudflare.com/workers/versions-and-deployments/ ; https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/ ; https://docs.github.com/en/apps/using-github-apps/installing-your-own-github-app .

Nenhuma operação em PROD, alteração de Supabase, reativação de convites, mudança em main ou autorização de publicação efetiva integra este pacote.
