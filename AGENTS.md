# AGENTS.md — Protocolo permanente de desenvolvimento LCM/ECEME
Versão 1.2 — 2026-12-08

## Princípios obrigatórios
- Preservar funcionalidades, dados e identidade visual institucional. Evolução incremental; evitar reescritas desnecessárias.
- Consultar o HEAD atual e os arquivos relevantes antes de cada intervenção. Não assumir que uma versão anterior permanece vigente.
- Antes de cada pacote de alterações, registrar o SHA do commit base e criar uma branch backup/<data>-<identificador> a partir dele. Não alterar nem excluir as referências de resguardo sem autorização. Backups Git preservam código e arquivos versionados, não dados de serviços externos ou localStorage. Evitar duplicar ou divulgar segredos; quando credenciais forem expostas, rotacioná-las e tratar seu histórico e backups de maneira segura.
- Trabalhar em branch dev/<escopo>, nunca escrever diretamente em main. Agrupar apenas alterações coerentes, com risco delimitado e reversão simples. Revisar diferenças e usar Pull Request. Não efetuar merge/publicação sem autorização e evidência de testes adequados.
- Não executar force push nem reescrever o histórico para rollback ordinário. Preferir revert por PR, preservando o histórico; avaliar migrações e dados separadamente.
- Se testes necessários não puderem ser executados, registrar o bloqueio e manter a alteração fora de produção.

## Referência de arquitetura (atualização de 2026-12-08)
- SPA estática: index.html + Alpine.js 3.13.3, Tailwind via CDN, Font Awesome 6.4.2, js/app_core.js e 10 módulos js/modules/view_*.js. Idiomas pt/en/es; cores #1e3a2c e #c5a059.
- Núcleo: lcmApp(), loadAllModules(), renderCurrentView(), estado global e fontes públicas em JSON. A árvore main atual não contém os scripts legados nem data_access.json. Não restaurar esses arquivos nem autenticação local.
- Área do Pesquisador: publicada e homologada em 08/12/2026, PR #13, main a1e5d618, Worker 92aa2923. A autenticação usa Supabase PROD, MFA AAL2 obrigatório para administrador e permissões verificadas no servidor. Convites mantidos bloqueados no frontend e na Edge Function. Não reintroduzir senhas antigas nem importar automaticamente localStorage. Dados compartilhados de projetos constituem pacote separado. Ver docs/pacote-02-encerramento.md. Não publicar segredos no repositório.
- Domínio oficial: cienciasmilitares.org; hospedagem Cloudflare Workers, Worker lcm-eceme-prod, GitHub Pages desativado. Repositório e branch main são a fonte de verdade. Ver docs/cloudflare-deployment.md e docs/supabase-audit.md.
- Pipeline: `npm run worker:build` e `npm run worker:upload`. Modo public padrão gera dist/ pelo manifesto; perfil authenticated explicitamente configurado em Workers Builds gera dist-auth-release/ com Auth PROD e convites fechados. Revisar inclusões de arquivos, testar código e distribuição, dry-run e navegadores. Upload cria versão sem promoção. Preview URLs protegidas pelo Cloudflare Access; previews automáticos de branches desativados.
- Supabase DEV e PROD independentes. Auditar e testar em DEV com identidades sintéticas antes de qualquer mudança em PROD. Reconciliar migrações locais/remotas e preservar as existentes; nunca executar db push indiscriminadamente. RLS e grants explícitos; administrador com MFA AAL2; nenhuma chave de serviço no cliente. Verificar settings Auth/SMTP e política de convites antes do corte.
- Backup inicial: backup/2026-12-06-baseline, commit 60da326336dbd6a6fb5147e781967803a1fe2b8e (versão original, não certificada como livre de defeitos).

## Testes e critérios de aceitação
1. Registrar escopo, arquivos, risco e comportamento esperado; verificar regressões já existentes na baseline.
2. Validar sintaxe de JS, JSON ativo e integridade das referências entre HTML, módulos, dados e arquivos; preservar esquemas e registros.
3. Executar testes unitários/lógicos das funções alteradas, incluindo casos inválidos, persistência e permissões, usando dados sintéticos.
4. Executar testes funcionais reais em navegador (preferencialmente Playwright/CI): inicialização sem erros não tratados, navegação de todas as seções, alternância pt/en/es, links e imagens, área de login e operações de projeto/CRediT quando aplicáveis. Simular falhas de rede/JSON e armazenamento quando pertinente.
5. Testar desktop (1280 e 1440 px) e mobile (360, 390 e 430 px), tablet (768 px), orientação e interação por toque/teclado. Verificar Chromium, Firefox e WebKit quando disponíveis. Emulação não substitui validação física quando necessária.
6. Verificar menu móvel, ausência de overflow horizontal, textos legíveis, botões acessíveis, formulários, modais roláveis e foco. Conferir carregamento e console. Comparar com baseline e registrar falhas pré-existentes separadamente.
7. Usar CI automatizada em PR, testes de regressão e revisão de diff. Registrar comandos, resultados e limitações; não declarar testes aprovados sem evidência. Se houver falha introduzida, corrigir e repetir antes de merge.
8. Após autorização de merge, verificar implantação efetiva e smoke tests em produção; se regressão relevante, interromper novas mudanças e propor revert do pacote usando o ponto de resguardo.

## Ordem sugerida (revisável)
- Infraestrutura de testes e documentação de qualidade.
- Responsividade e menu mobile, correções visuais isoladas e regressão.
- Segurança/autenticação, permissões e tratamento seguro de HTML. Tratar a exposição histórica de credenciais e sua revogação como prioridade; não depender de mudanças cosméticas para resolver segurança.
- Persistência compartilhada somente após decisão sobre backend e governança dos dados.
- Robustez, desempenho, i18n, acessibilidade, busca e indicadores.

## Registro de cada pacote
SHA base | branch backup | branch dev | escopo | arquivos | testes executados e evidências | resultados | riscos/pendências | PR | aprovação | deploy | rollback.

## Pacote 03 — conteúdo institucional
Planejamento em docs/pacote-03-plano.md. GitHub permanece fonte canônica do conteúdo público até decisão expressa diferente. Separar perfis Auth dos cadastros públicos. Não promover edição livre de HTML ou URLs sem tratamento seguro dos renderizadores, validação dos dados e testes de autorização. Rascunhos e alterações futuras devem preservar revisão humana e promoção controlada. Não incluir dados de projetos na distribuição.
