# Pacote 02C — recuperação da interface de autenticação em distribuição isolada

Base main: ba3c02498a8cce4e66cce3e78a34363d4ddee6a6. Código de referência: 4d2881a9d09d30a6c460e203f2b13792dbb9bc4a (homologação anterior). Backup: backup/2026-12-07-pre-auth-interface. Branch: dev/02-auth-interface.

Recupera controlador Auth, página de login, CSS e testes unitários anteriores. SDK Supabase 2.120.0 local, lockfile recuperado, scripts de produção preservados. Build separado dist-auth-preview copia os 78 ativos públicos, insere acesso à página de homologação apenas nessa cópia (PT/EN/ES no menu), adiciona SDK local e configuração gerada. Não altera dist/, manifesto ou wrangler.jsonc. Build aceita somente localhost:54321 com chave anon/publicável ou DEV hospedado com chave publicável; rejeita PROD. Nunca publicar a raiz, dist-auth-preview ou configuração experimental no Worker de produção. A página de autenticação permanece em português nesta revisão; tradução integral pendente.

Escopo de autenticação: login, MFA TOTP, perfil autorizado, logout, recuperação e administração por RPC; convites deliberadamente ocultos e sem chamada ao endpoint até aprovação da PR #9 e migração v2; dados acadêmicos compartilhados não fazem parte do pacote. Não importar localStorage legado. CSP estrita na página de autenticação; noindex e no-store no preview não substituem Access. Testes CI utilizam stack Supabase local com contas sintéticas, sem envio de e-mail externo; controlador anterior (13 casos) e novo smoke browser de Auth/MFA/autorizações. Não registrar credenciais, tokens, segredos TOTP nem capturas de login. Teste de e-mail real local, recuperação por link, revogação e interface integral ainda necessários. Configuração hospedada e publicação protegida exigem aprovação posterior.

PR #9: revisão 02de222e com 41/41 testes handler/adaptador, 43/43 SQL e dois cenários de concorrência aprovados em pelo menos um job (147164042071); não foi incorporada a esta branch independente. Migração v2 e Edge hospedada ainda não alteradas. Merge da PR #7 na main confirmado e build Cloudflare bem-sucedido, sem promoção de versão.

Nenhuma mudança remota ou custo adicional.
