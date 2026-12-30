# 03G.18C — Reconciliação de prontidão da publicação controlada

Candidato de DEV, exclusivamente de leitura. Base fixada: 95b5961f2c522d5f007f72545c7245a42ce136b4.
Não é uma rota administrativa, grant, automação de merge ou implantação. A classificação final é sempre **PUBLICATION_BLOCKED**. O candidato não contém cliente de escrita, segredo, chamada de rede ou autorização de publicação.

## O que foi integrado

- 03G.17U.1: evidência histórica da revisão técnica por identidade distinta, MFA, aprovação/rejeição no DEV, rascunhos arquivados e restauração do administrador único.
- 03G.18A: pré-voo sintético de seis etapas, com assinaturas e journal locais.
- 03G.18B.2: observação histórica de upload sem promoção, promoção e rollback de Worker sintético isolado.
- 03G.18B.5: autenticação de App efêmera, escopo limitado, negativa de token externo e atualização direta da main, criação de draft PR e revogação de token; posterior exclusão da App e segredo.
- Leitura atual do DEV (somente agregados por SELECT) e GitHub (heads, PR #148, jobs e três rulesets observados).
- Reutilização de assessRuleset, sem alterar o candidato anterior.

Os cinco recibos históricos são verificados pela igualdade dos blobs Git fixados. A captura presente é uma observação, não uma declaração assinada por um serviço. O hash da captura permite identificar seus bytes, não garante sua autenticidade. A data e o escopo são validados; a validade diagnóstica de uma nova captura é limitada a 15 minutos. O arquivo de captura é histórico, portanto, em execução posterior, a CLI deve exigir atualização dos fatos atuais. A suíte reproduz a captura no momento fixado, não simula sua atualidade.

## Resultado da auditoria direta (30/12/2026)

- DEV: 4 usuários Auth, 1 administrador (ativo), 16 rascunhos, 0 ativos, 1 proposta aprovada, 1 rejeitada, 0 aprovações vinculadas a rascunho ativo, 2 registros de tentativa de convite; índice original confirmado. Comparação de contagens não atesta individualmente cada usuário, conteúdo ou configuração de convite.
- GitHub: ambas as main intactas; PR sintético #148 aberto, rascunho, não mesclado, mesmo head; jobs do teste autenticado concluídos com sucesso. A autoria atual retornada é ghost após exclusão da App, não nova prova de identidade.
- Ruleset institucional 29071390 ativo, sem bypass observado, mas 0 aprovações obrigatórias, aprovação do último push desabilitada e checks não estritos. As regras individuais observadas não constituem inventário exaustivo da proteção efetiva.
- A negativa de atualização direta da main não comprova negativa no endpoint de merge de PR.
- Cloudflare: apenas evidência histórica; não houve nova leitura ou operação de Worker neste pacote. Prévia privada da candidata não confirmada. IDs completos e hash do artefato remoto não foram atestados.
- Nenhuma proposta real está autorizada. Revisão editorial em DEV foi testada tecnicamente; revisão substantiva e aprovação GitHub independentes da futura versão permanecem pendentes. Não há App operacional provisionada.

## Execução

```sh
node --test 03g18c/release-readiness.test.cjs 03g18/release-preflight.test.cjs 03g18b/worker-fixture.test.mjs
node 03g18c/release-readiness.cjs 03g18c/read-only-observation.json
```

Node 24, sem dependências adicionais. A CLI apresenta o diagnóstico em JSON e termina com código 2 porque a publicação está deliberadamente bloqueada. A execução offline não atualiza as observações. Para uma nova auditoria, coletar em leitura as mesmas informações de fontes autorizadas, com timestamp novo (sem preencher manualmente um timestamp para reutilizar fatos antigos).

## Próximos portões

1. Homologar uma prévia protegida de candidata no Worker isolado e identificar de forma independente seus bytes/versão, sem trocar tráfego.
2. Planejar teste negativo do endpoint de merge com App descartável de escopo exclusivo e ciclo de credencial que permita revogação; não usar a identidade excluída.
3. Ensaio integrado, idempotente e conciliável para uma proposta sintética única, vinculando aprovação, PR, commit, artefato, prévia, promoção e reversão. Nenhuma aprovação de rascunho arquivado poderá ser reaproveitada.
4. Fixar separadamente os critérios de governança da main e obter aprovação substantiva independente antes da publicação institucional.

Sem alteração do Supabase, do Cloudflare, da main, dos convites, de permissões ou do PROD. O workflow de CI proposto é somente de testes.
