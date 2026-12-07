# Pacote 02 — Segurança (escopo aprovado 06/12/2026)
Base: 890fb278362c1cd265c7652a639f0e4deec77c7a
Resguardo: backup/2026-12-06-pre-pacote-02
Branch: dev/02-seguranca

## Decisões aprovadas
Supabase, apenas plano gratuito; convites exclusivos de administrador; visitante, pesquisador, coordenador, administrador; MFA TOTP obrigatório para administrador e opcional para pesquisador. Nenhum recurso pago. Aprovação do escopo não autoriza deploy.
## Etapa 02-A
Migração SQL com perfis, RLS, contexto de autorização, MFA administrativo por AAL2 no banco, auditoria de alteração de perfil. Visitante é anônimo, não um perfil cadastrado. Perfil inexistente/inativo não concede acesso. Nenhuma permissão de escrita direta ao cliente. Coordenador exige domínio 1–3; moderação de projetos será definida no backend de projetos. Criação/ativação de perfis nesta fase é operação confiável via painel/SQL; funções de convite e administração pela interface ainda não implementadas. Auditoria inicial não cobre todas as ações de Auth e não identifica operador do painel automaticamente.
## Configuração hospedada (pendente)
Criar projeto Free de teste com autorização institucional, sem dados reais. Desativar cadastro público e anônimo, habilitar confirmação de email e TOTP, configurar URLs de retorno exatas. Nunca utilizar service_role/secret no frontend, no Git ou em mensagens; somente URL e chave publishable quando necessário. Configurar SMTP próprio autorizado, com plano gratuito validado. SMTP padrão só envia a endereços da equipe e tem limites severos; não serve para convites gerais. Free pode pausar por inatividade. CLI local/CI não requer projeto hospedado. Não executar migração remota até confirmar projeto de teste. 
## Próximas etapas
02-B: integração Auth, convite/recuperação, MFA, sessão e fallback da área pública; 02-C: gestão administrativa com autorização AAL2 no servidor; 02-D: segurança HTML e operações; 02-E: migração, remoção do acesso legado e testes completos. Backend de projetos compartilhados permanece pacote 05; não prometer RLS de dados ainda locais. Não migrar senhas antigas; tratar como comprometidas, revogar/rotacionar inclusive em outros serviços, e avaliar histórico/backups sem apagamento unilateral. Até cutover a área antiga continua insegura: não usar dados sensíveis. Não aprovar publicação sem teste de ponta a ponta e autorização expressa.
## Testes
supabase db start; supabase test db; supabase stop --no-backup. Apenas dados fictícios. Preservar 81 testes de regressão existentes. Validar fluxos reais de convite, recuperação, MFA, logout e revogação em staging.

## 02-B — Protótipo isolado
auth-dev.html é uma página experimental, não vinculada ao menu existente. O SDK 2.120.0 é carregado por CDN com versão fixa apenas nessa página; antes da produção, revisar integridade/supply chain e preferir bundle local com lockfile. Configuração DEV usa apenas chave publishable. Sessão em memória (recarregar encerra a sessão local), identidade verificada por getUser, contexto RPC, MFA TOTP, fluxo de senha/recuperação. Sem cadastro público no protótipo. O Auth hospedado precisa ser configurado no painel: desativar inscrições/anon, configurar TOTP, URLs exatas do ambiente de teste e SMTP autorizado; não considerar o fluxo de e-mail homologado. O protótipo não deve ser publicado nem receber dados reais. Ainda não há integração com o painel acadêmico. Testes mockados não substituem integração real. Migração remota access_foundation registrada como 20261207033352; reconciliar versionamento antes de uso da CLI remota.

## 02-B — Integração real local (CI)
Workflow auth-integration.yml inicia Auth/PostgREST/PostgreSQL/Mailpit via CLI local, cria identidades sintéticas e testa autorização, RLS, MFA TOTP, revogação, e-mails de convite/recuperação capturados localmente e login/logout em Chromium desktop e WebKit mobile. Não usa projeto hospedado nem envia e-mails externos. SDK 2.120.0; lockfile/bundle do frontend pendentes antes da produção. Configuração hospedada e fluxos completos de link de convite/recuperação permanecem pendentes.

## Diagnóstico de integração 02-B
Primeira execução local (47744318346): cadastro público e senha incorreta bloqueados, conta válida não chegou ao estado autorizado. Adicionados diagnósticos restritos a etapa/código de erro (sem e-mail, senha, token ou segredo) e separada a sessão do teste de senha inválida para identificar a causa. Não se declara correção nem homologação antes do novo resultado.
