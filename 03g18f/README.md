# 03G.18F — Identificação e verificação do código-fonte remoto

Base: `36c1a5bc2cbcc67e3807a33cab45aed4b60eadf9`. Auditoria real em leitura do Worker **sintético isolado** `lcm-release-sandbox`, em 30/12/2026 (America/New_York; UTC 31/12). Nenhum deploy, mudança de configuração, acesso ao Supabase, alteração dos usuários, convites, DEV institucional, PROD ou main. Nenhuma autorização de publicação.

## Evidência recolhida

| Versão | UUID completo, copiado da linha de Deployments | Bytes UTF-8 | SHA-256 do texto |
| --- | --- | ---: | --- |
| Base | ab49ab34-ff16-492a-9ef1-a4c2a56393f1 | 819 | 918984a0bd822f6b456ca69980d944a625f68331ec25dc0bf135369941347280 |
| Candidata | 41158c47-7a88-4b24-aebe-84c22213e434 | 820 | c47b9a429908f66bc51f2df1f07a76486f430fe289c92b3b663f4ff3462ec765 |

A interface mostrou ambas Ready, base ativa com 100% do tráfego, candidata sem alocação. Isso foi observado novamente após a leitura dos arquivos. UUIDs foram copiados individualmente usando o controle da própria tabela de versões, capturando MIME text/plain. O editor identificou o arquivo worker.js; foram selecionadas as versões existentes, a base em modo somente leitura. O editor da candidata mantinha Deploy desabilitado e não houve nenhuma alteração de conteúdo. Em cada versão, selecionou-se integralmente o código e copiou-se o texto simples, preservando a representação UTF-8, incluindo LF terminal. As capturas estão em captures/; comparam-se byte a byte aos arquivos 03G.18B, cujo blob foi consultado no GitHub e conferido localmente. São dados fictícios sem credenciais.

O menu Download... da candidata foi tentado; não houve confirmação de download concluído no navegador. As capturas são **texto do editor** e não downloads binários nem respostas da API de versões. O SHA-256 aqui atesta os bytes UTF-8 recuperados pelo editor em comparação ao código original. Não atesta, por si, inventário integral dos módulos, metadados da configuração, bytes brutos devolvidos pela API ou bytecode do runtime. O artefato local gerado em 03G.18E é diferente destes dois Workers históricos; não se deve reconciliá-los artificialmente como uma cadeia real única.

## Reexecução

```sh
node 03g18f/verify-source-attestation.cjs
node --test 03g18f/verify-source-attestation.test.cjs 03g18e/trace-rehearsal.test.cjs 03g18c/release-readiness.test.cjs 03g18/release-preflight.test.cjs 03g18b/worker-fixture.test.mjs
```

18 testes novos, 152 testes locais no conjunto, 152 aprovados. O verificador reconcilia os bytes e os recibos históricos fixados; o resultado é diagnóstico, não reconsulta o Cloudflare nem libera publicação. Workflow de testes somente em leitura, sem credenciais persistidas.

## Próximo passo

Para a prova independente dos bytes da API, a documentação oficial de Get Worker Version prevê a leitura de uma versão específica, com inclusão dos módulos (conteúdo codificado em base64) e permissão Individual Workers Content Read-Only. Referência: https://developers.cloudflare.com/api/workers/versions/methods/get/ . Será necessário acesso autorizado à operação, com escopo exclusivamente ao Worker de sandbox e sem permissão de escrita, se tal escopo puder ser efetivamente configurado na conta. Não foi criado token neste pacote. A eventual autenticação deverá ser tratada em fluxo separado, sem colocar credenciais em código, logs, recibos ou chat. A origem, a identidade, os módulos e metadados deverão ser reconciliados independentemente; não interpretar a resposta de saúde como prova do bytecode.

Continuam bloqueados a publicação institucional, a revisão efetiva independente, o teste negativo real do merge, a App operacional, as proteções efetivas e o ensaio integrado real. As provas históricas 03G.18B/D de prévia e rollback não foram repetidas neste pacote.
