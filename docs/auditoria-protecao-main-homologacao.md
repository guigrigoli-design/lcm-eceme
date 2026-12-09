# Auditoria de proteção de main e preparação de homologação isolada
Ponto de controle: após merge autorizado #20, main 3b64a5541fda6aada566ed6df270bb804005e807.
## Evidência da API GitHub (somente leitura)
- GET /repos/guigrigoli-design/lcm-eceme/branches/main: protected=false; protection.enabled=false; required_status_checks.enforcement_level=off; contexts/checks vazios.
- GET /repos/guigrigoli-design/lcm-eceme/rulesets?includes_parents=true: lista vazia.
- GET /repos/guigrigoli-design/lcm-eceme/branches/main/protection: 403 Resource not accessible by integration.
- GET /repos/guigrigoli-design/lcm-eceme/rules/branches/main: endpoint não aceito pelo conector.
- Metadata: repositório público, default main, auto-merge desabilitado. Desabilitar auto-merge não impede merge manual/API.
Conclusão: proteção efetiva não demonstrada; evidência direta indica main desprotegida. BLOQUEIO à instalação de App institucional. Não alterar regras nesta etapa.
## Correções propostas para revisão do proprietário
Settings > Rules > Rulesets > New branch ruleset (ou Settings > Branches). Criar regra ativa para refs/heads/main; exigir PR e checks de CI identificados pelo nome exato, exigir aprovação humana independente, descartar aprovações obsoletas, impedir force push e exclusão, verificar política de bypass e impedir a App de escrever diretamente/mesclar. Antes de exigir aprovação independente, confirmar disponibilidade de revisor e plano; não bloquear o único mantenedor sem recuperação planejada. Não adicionar bypass indiscriminado. Após mudança autorizada, repetir GET e testar negação em repositório descartável, não em main institucional.
## Ambiente isolado
Nome proposto lcm-content-sandbox; privado, vazio, sem fork, sem material institucional, sem vínculo Cloudflare/Supabase hospedado, sem secrets copiados e sem deploy. A criação de repositório não está exposta no conector atual; não criado. Preparar fixture de dados inteiramente sintética, validar localmente. O código institucional fixa nome e ID; futura variante de homologação deve ser configurada exclusivamente no servidor e passar por revisão antes de receber credencial real. Não instalar App ainda. Não copiar .env ou configurações de produção. Executar CI somente read-only. Para proteção de branch privada, verificar plano GitHub e disponibilidade de regras antes de escolher ambiente de teste; se indisponível, manter teste sem credencial de escrita e não relaxar o gate institucional.
Referências: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets ; https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches .
