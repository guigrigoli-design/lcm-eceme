# Pacote 02 — reconciliação do backend com Cloudflare

Base main: 233cd626223c298daa52ffbecb40fad4230c0584. Origem do código recuperado: PR #3, 3f88083d27a518f78462ea97bac48cf48d9b324e. Resguardo: backup/2026-12-07-pre-backend-reconciliacao. Branch: dev/02-backend-reconciliacao.

## Escopo desta etapa
Recuperar sem reescrever a fundação SQL existente, a Edge Function e testes isolados. Não recuperar arquivos do login antigo, protótipo auth-dev, páginas acadêmicas locais, configuração frontend, pipelines de publicação antigos ou dependências do navegador neste pacote. Preservar manifestos, scripts de distribuição, suspensão da Área do Pesquisador e CI Cloudflare. Nenhum código recuperado faz parte do dist/. Workflow novo executa handler e SQL exclusivamente em runner isolado, sem link a projetos hospedados, sem SMTP real e sem deploy de funções. A PR #3 permanece histórica e não deve ser integrada diretamente.

## Mapeamento de migrações (consulta remota em 07/12/2026)
| Nome | Arquivo local (prefixo) | DEV | PROD |
|---|---|---|---|
| access_foundation | 20261206000100 | 20261207033352 | 20261207072248 |
| single_admin_invite_audit | 20261207041000 | 20261207040903 | 20261207072252 |
| admin_profile_management | 20261207042000 | 20261207041608 | 20261207072256 |
| session_cutoff | 20261207043000 | 20261207042031 | 20261207072300 |

A equivalência dos nomes não prova equivalência integral do DDL. A auditoria anterior constatou hashes iguais de 12 funções SQL e políticas/grants correspondentes em DEV/PROD; ainda falta comparar todas as definições locais com o estado remoto, índices, constraints e triggers. Não executar db push, migration repair, reset remoto ou deploy da função antes da reconciliação e autorização. Os quatro arquivos são reproduções da PR #3 para teste local, não novas migrações remotas. Referência: https://supabase.com/docs/guides/deployment/database-migrations.

## Riscos e pendências
- lcm-invite verifica sessão antes/depois do envio, mas operações service-only de reserva/conclusão recebem ator sem contexto de sessão completo; existe janela residual de concorrência. Revisar antes de habilitar convites. Não alterar produção nesta etapa.
- Redirect atual da função aponta para /auth-dev.html, página não publicada na main. Antes de publicar login, definir callback oficial, configuração por ambiente e origem permitida, revisar SMTP e estado efetivo do flag de convites. Não presumir que ACTIVE significa envio habilitado.
- Auth hospedado: confirmar settings, MFA, cadastro público/anon, recuperação, revogação e usuário administrativo. Advisor: leaked password protection desabilitada. Não contratar recursos pagos.
- Compatibilização da interface: recuperar somente arquivos revisados, adequar bundle local com lockfile, CSP e manifesto; testes de regressão públicos, autenticação real local e homologação protegida em DEV antes de corte PROD. Não restaurar autenticação legada ou dados compartilhados via localStorage.
- Os testes deste pacote devem executar em CI; aprovação não equivale a homologação de produção.

Nenhuma escrita em Supabase DEV/PROD nem mudança de DNS/Cloudflare autorizada neste pacote.

## Auditoria complementar e atualização da base
- PR #6 integrada à main em 1394f7dbd8349ee777812723c317071967a56095. Esta atualização incorpora a base documental sem substituir os 14 arquivos do pacote; código público e distribuição permanecem inalterados.
- CI da revisão d4277a71d4fea73d916aa504216b9a2723125fde: 31 testes do núcleo, 31 da distribuição, 54 browser, 24 handler e 29 SQL, total 169/169 por conjunto, dry-run Wrangler aprovado. Runs 47970283549 e 47970283655 (PR); 47970245945 e 47970246112 (push). Nova revisão exige nova CI.
- Auditoria de catálogos DEV/PROD em leitura: 10 constraints, 5 índices, 2 triggers habilitados, privilégios efetivos de tabela e 12 funções SQL com definições equivalentes entre ambientes. As 12 funções possuem corpos correspondentes aos arquivos SQL recuperados, comparados após normalização de espaços e caixa. Não constitui comparação integral de DDL local/remoto nem validação funcional da hospedagem. RLS ativa; anon sem SELECT e authenticated sem INSERT/UPDATE/DELETE nas três tabelas; índice parcial único para administrador. Nenhuma alteração remota executada.
- Mantém-se a necessidade de confirmar settings Auth/SMTP e estado de convites, resolver histórico de migrações e testar a janela residual de concorrência antes de publicação. Não copiar dados ou segredos para logs e não reativar login.
