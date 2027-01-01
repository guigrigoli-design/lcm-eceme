# 03G.18Q — Rota protegida do observador DEV

**Estado:** candidato de integração local validado, sem instalação, promoção ou alteração do Worker vigente. A rota proposta é `POST /api/admin/publication/observe`, separada dos fluxos legados de inspeção e revisão. Está desligada por padrão; exige uma variável de modo explícita e bindings válidos, somente no ambiente DEV.

## Fronteiras verificadas

- `observer-http.cjs` usa o verificador Cloudflare Access original, conferido por blob; valida assinatura RS256, emissor, AUD, identidade permitida, validade e obtenção de JWKS. O observador 03G.18P revalida a sessão Supabase com AAL2 e o perfil administrativo. O endpoint responde metadados, não conteúdo, identidades, segredo ou confirmação de revisão.
- Método POST, origem exata, JSON limitado a 512 bytes, identificador de proposta de 64 caracteres hexadecimais, no-cache, quatro inspeções concorrentes. Não aceita operação, URL de destino, cookie como credencial interna ou decisão do cliente. Não segue redirecionamento e não repete a inspeção.
- 22 chamadas externas por caso positivo: 1 JWKS, 8 Auth, 8 RPC de sessão, 1 identidade GitHub, 3 refs canônicas e 1 inspeção. Limite de defesa de 22 por invocação na rota nova. O teto documentado de 50 subrequests por invocação do Workers Free deixa margem nominal de 28. CPU, memória, latência, configuração real da conta e comportamento da borda exigem medição hospedada; o teste não prova conformidade integral. Fonte: https://developers.cloudflare.com/workers/platform/limits/
- `observer-worker.cjs` intercepta somente o caminho exato, e delega as rotas anteriores sem alteração da requisição, bindings ou contexto. Isso preserva os mecanismos existentes; não representa desativação dos fluxos legados já implantados.
- O estágio reconstrói o runtime 03G.17 a partir dos arquivos e transformações previamente identificados por hash. `wireRuntime` acrescenta o adaptador no export original; a reconstrução e a transformação foram verificadas sintaticamente e por reversibilidade do texto. O diretório de dependências do observador é isolado para não substituir o gate histórico da Central.
- `observer-browser.js` disponibiliza um painel de consulta somente leitura para futura montagem na Central com o provedor de sessão vigente. O painel não contém controles de aprovação, rejeição, publicação ou armazenamento persistente; invalida respostas tardias. Ainda não foi inserido no HTML hospedado.

## Reprodução offline

Reunir os arquivos públicos nos caminhos e commits dos manifestos 03G.18P e 03G.18Q. Fornecer o runtime privado anteriormente homologado. Não copiar chaves, JWT reais, snapshot privado ou configuração de produção.

```sh
node --test 03g18p/prepare-private.test.cjs 03g18q/prepare-private.test.cjs
LCM_18Q_BUILD=explicit-private-local-only node 03g18q/prepare-private.cjs /caminho/entradas /caminho/runtime-privado
cd /caminho/privado/resultante
node --test 03g18q/observer-http.test.cjs 03g18q/browser-unit.test.cjs 03g18p/observer-composed.test.cjs 03g18o/dev-observer.test.cjs 03g18m/rebase-pilot.test.cjs 03g18n/persistent-pilot.test.cjs
node --check 03g18q/wired-runtime-source.cjs
python 03g18q/browser-test.py
```

O último comando requer Playwright e Chromium funcional. Neste ambiente, a inicialização falhou antes da navegação (wrapper Chromium existente, executável ausente). O fixture RSA e o transporte são exclusivamente sintéticos; nenhum serviço real recebeu chamada. Os quatro testes do contrato DOM/AJAX passaram, mas **não substituem a execução real em navegador**.

## Próximo gate

Preparar a composição integral privada do Worker, colocar o estágio de dependências em `03g18q/runtime-isolated/` sem copiar fixtures/arquivos de teste para assets, validar o empacotamento com o runtime de Cloudflare, integrar o painel ao ciclo de sessão efetivo e executar Chromium funcional. Só então avaliar autorização para upload isolado DEV, sem promoção de tráfego. Não há revisão humana independente confirmada nem autorização de publicação.
