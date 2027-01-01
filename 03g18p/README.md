# 03G.18P — Composição privada do observador DEV

**Estado:** composição local executável, validada; não carregada nem implantada. A referência canônica continua em `bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015`. Nenhuma alteração na Central já implantada, no portal, no banco, em usuários, convites, permissões ou produção.

## Composição e fronteiras

- `observer-composed.cjs` liga o observador 03G.18O aos dois módulos de verificação administrativa realmente usados no estágio privado do runtime anterior (blobs idênticos ao manifesto 03G.9A), e ao leitor canônico 03G.17, sem reescrever esses módulos.
- O verificador consulta o Auth e a RPC de sessão do DEV com o mesmo bearer; exige AAL2, perfil ativo, sessão atual e identidade correspondente. A leitura de catálogo confirmou a cadeia de funções da RPC, inclusive a validação do cutoff do perfil.
- O token GitHub de leitura só seria utilizado nas duas rotas GET fixadas: metadados do repositório e referência `main`. Os arquivos públicos embutidos são conferidos por hashes Git; nunca há transferência do bearer Supabase para GitHub.
- O único POST de publicação permitido pelo adaptador é a operação `inspect`, assinada no servidor. A saída contém só metadados e sinalizadores impeditivos; não oferece decisão, confirmação de revisão, submissão ou publicação.
- O transporte é explicitamente injetado pelo servidor, sem fetch implícito, sem segredo no código, sem service_role, sem cookies e sem redirects seguidos. Não há listener, UI, Worker ou pipeline de deploy neste pacote.
- A construção verifica a origem dos arquivos com o manifesto `source-pins.json`. Os dois módulos privados não são enviados ao GitHub; o estágio permanece local, com diretório 0700 e arquivos 0600.

## Execução reproduzível, exclusivamente local

1. Reunir os arquivos GitHub em uma pasta de entradas, respeitando exatamente caminho, commit e blob do manifesto. Fornecer a pasta do runtime privado homologado (com os dois arquivos nos caminhos indicados). Não copiar credenciais.
2. Executar, a partir do diretório raiz deste candidato:

```sh
node --test 03g18p/prepare-private.test.cjs
LCM_18P_BUILD=explicit-private-local-only node 03g18p/prepare-private.cjs /caminho/entradas /caminho/runtime-privado
cd /caminho/privado/resultante
node --test 03g18p/observer-composed.test.cjs 03g18o/dev-observer.test.cjs 03g18m/rebase-pilot.test.cjs 03g18n/persistent-pilot.test.cjs
```

A construção é offline e não consulta nem retorna credenciais. Todos os testes de transporte usam JWTs, respostas e segredo sintéticos; o código de autenticação, o leitor canônico, os dados canônicos e a porta editorial são os reais, verificados por blob. Os testes não comprovam autenticação hospedada.

## Evidência e próximo gate

165 testes aprovados (33 composição, 6 integridade, 126 regressão). Em cada caso positivo, 21 chamadas no transporte simulado: oito Auth, oito RPC de sessão, uma identidade GitHub, três HEAD (consultas GET da ref) e uma inspeção. A medição não é do Worker hospedado e não inclui a camada Cloudflare Access; ela constitui limite de referência para teste de recursos posterior.

O próximo gate é a integração controlada em candidato privado da Central DEV, exclusivamente para observação: camada Cloudflare Access, rota de inspeção isolada, testes de navegador locais e testes de orçamento de recursos. Uma posterior homologação autenticada no ambiente hospedado depende da preparação de versão e da autorização pertinente, sem habilitar operações de escrita. Não há revisão humana independente confirmada, nem proposta atual aprovada. Nenhum gate de publicação é liberado.
