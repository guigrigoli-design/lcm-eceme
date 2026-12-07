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
