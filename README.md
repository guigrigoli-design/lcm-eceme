# LCM-ECEME

Portal do Laboratório de Ciências Militares da ECEME — https://cienciasmilitares.org/

Repositório oficial: branch main. Hospedagem: Cloudflare Workers (GitHub Pages desativado). Área do Pesquisador publicada e homologada em 08/12/2026. Autenticação Supabase com MFA administrativo; novos convites bloqueados.

## Desenvolvimento e publicação

- [Protocolo permanente](AGENTS.md)
- [Implantação, homologação e rollback](docs/cloudflare-deployment.md)
- [Auditoria inicial do Supabase e transição do Pacote 02](docs/supabase-audit.md)
- [Encerramento e evidências do Pacote 02](docs/pacote-02-encerramento.md)
- [Plano do Pacote 03 — Administração do conteúdo institucional](docs/pacote-03-plano.md)

`npm test`, `npm run build`, `npm run test:dist`, `npm run deploy:dry-run`, `npm run test:browser`. O modo público gera dist/ por lista explícita; o perfil autenticado gera dist-auth-release/. Workers Builds usa `npm run worker:build` e `npm run worker:upload`. Não publicar a raiz do repositório. Merge e promoção de versão dependem de autorização e evidências de testes.
