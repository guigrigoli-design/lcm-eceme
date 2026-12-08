# Implantação Cloudflare Workers — LCM/ECEME

Estado documentado em 07/12/2026 (horário de Washington; logs UTC de 08/12). Repositório oficial guigrigoli-design/lcm-eceme, branch main. Worker lcm-eceme-prod. Domínio cienciasmilitares.org. GitHub Pages desativado, conforme painel do responsável.

## Configuração operacional

- DNS: domínio raiz associado ao Worker por Custom Domain gerenciado; www, registro A 192.0.2.1, Proxied, TTL Auto. Redirect Rule dinâmica de www para HTTPS no domínio raiz (301, preservação de caminho e query). Não recriar CNAME antigo ou IPs GitHub.
- Workers Builds: branch main, raiz /, build `npm test && npm run build && npm run test:dist`, deploy `npm run deploy:version`. Builds de produção habilitados; builds automáticos de previews de branches desabilitados. Preview URLs protegidas pela política Access Previews only, Cloudflare account members. Produção pública.
- GitHub Pages desativado. Não reabilitar como rollback. Não excluir branches de resguardo. Deploy Hook utilizado para primeiro build: revogação pendente de confirmação pelo operador; não registrar sua URL nem qualquer segredo.
- SMTP, SPF, DKIM, DMARC e eventual MX são pacote específico; não modificar DNS de e-mail sem verificar serviço atual.

## Preparação e validação

- `npm test` valida o código; `npm run build` copia lista explícita em `scripts/public-assets.json` para `dist/`; `npm run test:dist` verifica lista, identidade e testes lógicos no pacote.
- Atualizar manifesto ao adicionar recursos públicos. Excluir credenciais, dados restritos, testes, configurações, documentação e metadados. A área do pesquisador permanece suspensa.
- `npm run deploy:dry-run` valida empacotamento sem publicar; `npm run test:browser` testa a distribuição em navegadores. CI de PR deve concluir antes do merge autorizado.
- Wrangler 4.171.1 fixado nos comandos npm. Domínios e rotas administrados pelo painel. Não habilitar fallback SPA que mascare recursos ausentes.

## Ciclo de publicação

1. Registrar SHA base e backup; desenvolver em dev/*; revisar diff e evidências; obter autorização explícita de merge. Verificar a versão ativa segura para rollback.
2. Merge aprovado na main dispara build de produção, que testa e envia uma versão sem promover tráfego. Conferir SHA e logs. Se necessário, disparar manualmente via mecanismo autorizado; URLs de hooks são credenciais, revogar após uso se temporárias.
3. Homologar URL da versão protegida pelo Access. Confirmar acesso negado sem sessão, navegação pública, idiomas, imagens/JSON, ausência de arquivos internos e condição da área restrita. Não habilitar previews públicos.
4. Com autorização expressa, promover a versão no painel Deployments. Validar domínio público, 301 de www preservando query/caminho, HTTP 404 de arquivos internos/legados e funcionalidade. Registrar evidências.
5. Em caso de regressão, rollback exclusivamente para versão conhecida segura. Não restaurar login/credenciais legados. Reverter código por PR, não force push. Rollback do Worker não restaura banco ou serviços externos.

## Registro de corte

- PR #5, merge 233cd626223c298daa52ffbecb40fad4230c0584, backup/2026-12-07-cloudflare. CI do pacote: 31/31 núcleo, 31/31 dist, 54/54 browser; dry-run aprovado. Runs 47929676587 e 47930102768. Falha histórica do preview por ausência de bloco previews esclarecida e builds de preview desabilitados.
- Primeiro build d523092b-c663-49eb-b239-82814018af54: 31/31 + 31/31, 78 ativos enviados, Wrangler 4.171.1. Nova versão 72b4f6e3-3c9d-4aca-8a19-940764b91851, promovida após homologação manual informada pelo operador. Versão e053b3dc preservada, não certificada como segura para rollback.
- Pós-promoção: domínio raiz e workers.dev HTTP 200; www HTTP/HTTPS 301 com caminho/query preservados; cinco caminhos internos/legados retornaram 404 em testes apresentados pelo operador. DNS sem CNAME anterior e GitHub Pages desabilitado confirmados por capturas. Não constitui auditoria integral de segurança.
- A versão atual é baseline pública sem login legado. Não confundir esta publicação com autorização de reativar a Área do Pesquisador. Ver docs/supabase-audit.md.
