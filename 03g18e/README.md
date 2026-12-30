# 03G.18E — Rastreabilidade de conteúdo e artefato (ensaio local)

Base verificada: `3c4467bbb1a4ef4c1098def6a4c6e730658cfbd7` (03G.18D). Este pacote complementa, não substitui, os portões de 03G.18A/03G.18C. A publicação permanece **PUBLICATION_BLOCKED**, inclusive após um resultado local positivo. Nenhuma credencial, Supabase, API do GitHub/Cloudflare ou conexão de rede integra a rotina.

## O que se executa de fato

1. Cria repositório Git descartável, sem remoto, com dados de notícia fictícios, sem importar conteúdo institucional. Produz commit-base real local, commit de proposta e commit de merge local com dois pais. O gate canônico vigente calcula a representação e o digest do plano; o alvo institucional que esse gate retorna é deliberadamente descartado. Apenas bytes e digest do plano são aproveitados em escopo fictício.
2. Assina a aprovação fictícia com chave Ed25519 efêmera, vinculando-a a um identificador de ensaio exclusivo, versão ativa, autor e revisor distintos, base, conteúdo bruto e plano. A chave privada não é gravada nem publicada. A chave pública da execução acompanha o recibo, sem constituir âncora de confiança de produção.
3. Reconstrói os hashes de objetos Git a partir dos bytes efetivos dos commits, árvore binária e único blob permitido; verifica pais, conteúdo canônico do merge e vínculo ao head revisado. O PR é um registro local fictício, não um PR real ou aprovação GitHub.
4. Gera um módulo Worker determinístico a partir dos bytes do commit de merge, calcula SHA-256 do código efetivo, copia esses bytes para armazenamento de versões em memória e confirma a igualdade dos bytes recuperados; usa UUIDs completos **locais**, não IDs remotos do Cloudflare.
5. Executa o módulo local gerado em memória (sem HTTP externo) e verifica o retorno de /health e o SHA-256 dos bytes devolvidos por /data_news.json. Ensaia upload sem promoção, negativa de prévia anônima (401 sintético), prévia autenticada (flag local), promoção, rollback e verificação final; os seis recibos encadeiam hashes SHA-256. Nenhum tráfego remoto é alterado.
6. Verifica os dois registros históricos 03G.18C/03G.18D por blob Git fixado, preservando a prévia Cloudflare real do sandbox como prova separada, **não vinculada** ao artefato local.

## Reexecução

Node 24, Git em Linux; não há dependências de terceiros para estas suítes. Use:

```sh
node --test 03g18e/trace-rehearsal.test.cjs 03g18c/release-readiness.test.cjs 03g18/release-preflight.test.cjs 03g18b/worker-fixture.test.mjs
node 03g18e/trace-rehearsal.cjs
node 03g18e/trace-rehearsal.cjs --verify 03g18e/local-trace-receipt.json
```

- 39 testes novos; 134 testes no conjunto local, 134 aprovados, 0 falhas.
- Nova execução gera IDs e assinaturas de ensaio distintos; os mesmos bytes e objetos Git determinísticos produzem iguais hashes de conteúdo e artefato.
- O recibo contém os bytes do artefato/objetos locais, a chave **pública**, observações e resultado. A verificação recalcula os vínculos e compara o relatório armazenado.
- A verificação é idempotente e sem efeitos externos: não repete merge, upload ou promoção real. A cadeia tem integridade internamente verificável, mas não é inviolável ante substituição integral da evidência/chave nem prova atomicidade distribuída.
- A CLI retorna sucesso para uma prova **local** íntegra. Não é um gate que habilita publicação; todos os flags de efeitos externos permanecem falsos. O workflow é somente de testes, leitura, sem credenciais persistidas.

## Pendências não dispensadas

- Capturar UUIDs completos, metadados e bytes do artefato remoto por fonte autorizada independente e reconciliar com um build real, sem promoção.
- Homologar uma única proposta sintética ponta a ponta em sandbox real; obter identidade operacional de escrita, testar negativa real de merge da App e completar proteção efetiva.
- Obter proposta ativa e revisão editorial substantiva independente e aprovação GitHub independente, sem reaproveitar registros arquivados.
- Autorizações específicas para ações reais; manter PROD, restrição de administrador único, usuários e convites bloqueados. Nenhuma alteração desses recursos integra este pacote.

O resultado técnico local não autoriza executar o mesmo fluxo no ambiente institucional.
