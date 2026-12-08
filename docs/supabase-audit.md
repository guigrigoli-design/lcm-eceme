# Supabase — auditoria inicial e transição do Pacote 02

Data: 07/12/2026. Base main 233cd626223c298daa52ffbecb40fad4230c0584. Auditoria remota em leitura, sem mudança de dados, perfis, funções, segredos ou configuração.

## Estado confirmado

- Ambientes LCM-ECEME-DEV e LCM-ECEME-PROD segregados, ativos, PostgreSQL 17, região sa-east-1.
- Três tabelas public: lcm_profiles, lcm_access_audit, lcm_invite_attempts. RLS ativa; grants de SELECT para authenticated, sem grants de tabela para anon nem escrita direta para authenticated identificados. Políticas de perfil próprio ativo/sessão válida ou administrador; leitura de trilhas condicionada a administrador. Validar comportamento efetivo de RPCs e privilégios herdados em testes.
- Quatro migrações em ambos: access_foundation, single_admin_invite_audit, admin_profile_management, session_cutoff. Versões temporais locais/DEV/PROD divergem; reconciliar histórico sem reaplicar automaticamente.
- Doze definições de funções SQL com hashes equivalentes entre ambientes; Edge Function lcm-invite ativa em ambos, hash de código equivalente, verify_jwt=true. O estado do envio de convites, SMTP, redirects e políticas Auth não foi confirmado nesta auditoria; status ACTIVE não significa que convites estejam habilitados.
- Security Advisor: aviso de leaked password protection desabilitada em ambos. Ver https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection. Não contratar plano pago sem autorização.
- Não há buckets Storage. Projetos acadêmicos compartilhados não fazem parte da base auditada.

## Trabalho anterior

PR #3 (dev/02-seguranca, referência auditada 3f88083d27a518f78462ea97bac48cf48d9b324e) permanece rascunho. Contém fundação SQL, testes de autorização, Auth/MFA, administração, convites, recuperação, saneamento HTML e bundle de dependências. Documentação histórica registra homologações anteriores até 204 verificações aprovadas. Não extrapolar esses resultados para main atual, novo Worker ou futura integração. Recuperar escopo aprovado (administrador único, MFA TOTP administrativo, convites exclusivos do administrador, plano gratuito) e conciliar com instruções vigentes. Preservar branch original e seus registros.

## Gate de integração

1. Comparar PR #3 com main e com os candidatos de homologação anteriores; inventariar divergências e dependências. Criar novo backup e branch de integração a partir da main vigente, sem merge direto da PR antiga.
2. Reconciliar manifestos de ativos, build vendor, lockfile, CSP/headers, testes e configuração separada DEV/PROD. Garantir que protótipos, segredos e arquivos internos não sejam publicados; não reutilizar código de login legado. Não remover controles existentes de CI/CD.
3. Auditar definições, grants efetivos e configuração Auth/Edge, sem extrair segredos. Conferir signup/anon desativados, confirmação de email, TOTP, URLs de retorno exatas, origem oficial e estado de convites. Mapear migrações e gatilhos reais; não executar db push sem reconciliação.
4. Validar em DEV com usuários sintéticos e CI local: login/recuperação, MFA AAL2, autorização por perfil e domínio, tentativas de acesso indevido, revogação, corrida de convite, segurança HTML, CSP, regressão pública e distribuição. Verificar SMTP sem enviar a usuários reais. Não guardar tokens ou dados pessoais em logs, artefatos ou Git.
5. Homologar candidato em Preview URL protegida pelo Access, com configuração DEV isolada. Planejar corte PROD e rollback para portal público seguro. Confirmar revogação das credenciais antigas e do hook exposto; avaliar histórico de segredos separadamente com autorização.
6. Exigir autorização de merge e de publicação e evidências atuais antes de reativar login. Convites reais somente após autorização específica, SMTP e testes. Não migrar dados locais para contas reais automaticamente. Backend compartilhado de projetos constitui pacote posterior.

Referências: https://supabase.com/docs/guides/api/securing-your-api e https://supabase.com/docs/guides/database/postgres/row-level-security. Auditoria de metadados não substitui teste de autorização efetivo.
