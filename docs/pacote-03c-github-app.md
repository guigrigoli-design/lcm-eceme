# Pacote 03C — integração isolada GitHub App

Candidato dependente da PR #19, sem instalação, segredo real, endpoint hospedado ou autorização de promoção. Repositório canônico fixado por nome e ID 1137151282.

## Fluxo
Após validação da proposta, digest aprovado, sessão administrativa e SHA canônico, o servidor gera JWT RS256 com iat retroativo de 60 s e exp de 480 s; solicita token de instalação exclusivamente para o repositório definido e permissões Contents write, Pull requests write e Metadata read. Rejeita escopo/permissões inesperados, expiração fora dos limites, respostas grandes ou inválidas. Suporta tokens opacos antigos e formato stateless ghs_APPID_JWT. Não expõe token ao cliente, não renova automaticamente durante uma submissão nem repete operações incertas. Credenciais e transporte são dependências explícitas de backend; sem valores reais no código.

## Antes de ativar
Criar App dedicada inicialmente em repositório de teste separado (exige versão parametrizada e revisão independente, pois este candidato fixa o repositório institucional), selecionar apenas o repositório autorizado; desabilitar webhooks se não necessários e não conceder Administration, Actions, Workflows ou bypass de regras. Confirmar proteção efetiva de main contra push direto e merge automatizado, inclusive pela App: o token Contents write e Pull requests write não é por si só restrito a rascunhos. Configurar chave privada exclusivamente em cofre de backend, rotação e revogação; jamais inserir em chat, código, frontend ou logs. Testar emissão real, permissões, isolamento de ambiente e expiração antes de habilitar endpoint. Se a API não confirmar o escopo de forma verificável, interromper e revisar o contrato; não relaxar automaticamente. Validar journal durável, reconciliação e aprovação humana autenticada; nenhuma integração hospedada nesta PR.

Referências oficiais: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app e https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app . A adoção do formato stateless iniciada em 27/04/2026 motiva a revisão do validador de token. API version 2022-11-28 mantida para compatibilidade com o writer; revisar antes de ativar.

## Reconciliação após integração da PR #19
Base main 704e2b2f67d7774e261b646b396024231bb2841c. Revisão anterior d639abe1 aprovada em CI específica e regressão. PR #20 redirecionada para main e nova CI acionada; merge e instalação não autorizados.
