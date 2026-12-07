# Implantação Cloudflare Workers — LCM/ECEME

Worker existente: `lcm-eceme-prod`. Domínio: `cienciasmilitares.org`. Branch: `main`.

## Preparação e validação

- `npm test` valida o código-fonte; `npm run build` copia somente a lista explícita em `scripts/public-assets.json` para `dist/`; `npm run test:dist` verifica lista, identidade dos arquivos e testes lógicos no diretório de publicação.
- Atualize a lista explícita ao adicionar novos recursos públicos. Nunca inclua credenciais, dados restritos, testes ou configurações. A área do pesquisador permanece suspensa.
- `npm run deploy:dry-run` valida a configuração e o empacotamento sem publicar; `npm run test:browser` testa a distribuição em navegadores (requer Playwright e seus browsers instalados).
- O Wrangler está fixado em 4.171.1 nos comandos npm; a instalação pelo npx depende da disponibilidade do registro npm. Rotas e domínios permanecem administrados pelo painel Cloudflare. Não habilite fallback SPA para arquivos ausentes: este site navega por estado interno e deve responder 404 para recursos inexistentes.

## Primeira publicação — somente após testes e autorização

1. Registrar a versão atualmente ativa no painel Workers & Pages > lcm-eceme-prod > Deployments; verificar se ela é segura para rollback (não reativar versões com autenticação legada ou credenciais expostas). Manter GitHub Pages até homologação.
2. Após aprovação e merge da PR, configurar Workers Builds: raiz do repositório, branch main, build `npm test && npm run build && npm run test:dist`, deploy `npm run deploy:version`, previews de branches desabilitados inicialmente. Esse deploy apenas envia uma versão, sem promover tráfego. Habilitar builds somente após esses parâmetros estarem confirmados. Se necessário, iniciar build manual pelo painel.
3. Verificar a versão enviada pela URL de versão quando disponível; validar páginas públicas, idiomas, imagens, JSON, ausência de arquivos internos e aviso de manutenção. Confirmar domínio/HTTPS/redirecionamento e promover a versão somente com autorização. Verificar produção após promoção. Se URL de versão não estiver disponível, definir método de homologação separado antes de promover.
4. Em caso de regressão, selecionar no painel Deployments uma versão anterior comprovadamente segura e executar Rollback; revalidar domínio e funcionalidades. Reverter mudanças de código por PR, não por force push. Rollback não restaura dados externos. Manter o upload de versões sem promoção automática até que o processo de qualidade e aprovação esteja consolidado.

Não alterar DNS, GitHub Pages, Supabase, credenciais ou código funcional neste pacote.
