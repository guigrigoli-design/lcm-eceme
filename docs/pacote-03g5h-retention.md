# 03G.5H • Simulação local de retenção

Base da PR 26 em 056595441348088aa092030a816546ad1369b610. Resguardo backup/2026-12-12-03g5h-retention. Desenvolvimento dev/03g5h-retention.

## Uso

No ensaio governado do 03G.5G, configurar authorizeGovernance para a ação específica retentionReport e fornecer readRetentionPolicy no lado confiável. A sessão administrativa exige AAL2. Invocar await simulator.governance.retention({bearer}). O chamador não escolhe a data, o banco, os prazos ou os bloqueios. O serviço usa o relógio configurado no simulador e uma conexão de leitura ao arquivo governed.sqlite. Não há rota pública.

A configuração conservadora abaixo mantém todos os registros. Os prazos institucionais permanecem em aberto.

    {rules: {}, holds: {all: true, digests: [], appointments: []}}

O provedor deve fornecer a relação completa e vigente de bloqueios de auditoria. O relatório não cria nem mantém essa relação. Sem inventário de bloqueios ou sem regra da classe, os registros são preservados. Se o provedor falhar ou a configuração for inválida, o relatório falha sem emitir candidatos. Um bloqueio de designação alcança as operações vinculadas. As designações vinculadas e as confirmações permanecem protegidas independentemente dos prazos.

Cada regra admite archiveDays e opcionalmente reviewDays, inteiros positivos em períodos de 24 horas. O segundo deve superar o primeiro. Atingir reviewDays indica análise humana futura. O relatório não verifica arquivamento anterior, não autoriza descarte e não executa ações sobre arquivos.

| Grupo | Unidade e início da contagem |
|---|---|
| completed | Uma operação, a partir da conclusão |
| reviewed | Uma operação reconciliada, a partir da decisão |
| appointments | Uma designação sem vínculo, a partir do término ou da revogação registrada |
| confirmations | Uma confirmação de aprovação, sempre preservada |
| unresolved | Uma operação pendente ou inconsistente, sempre preservada |

Eventos de uma mesma operação são avaliados em conjunto. A contagem considera o fim do segundo registrado pelo SQLite. O programa preserva operações sem evidência de controle, com sequência inconsistente ou datas incoerentes. Não somar esses grupos como se fossem arquivos físicos. O relatório não inclui os bancos de ensaio anteriores, cópias de segurança, sistemas hospedados ou dados do site público.

## Leitura do resultado

Cada grupo informa total, preserve, archiveCandidate e disposalReview. As três últimas contagens são mutuamente exclusivas. reasons contabiliza o motivo principal de cada preservação. O resultado é agregado, sem identificadores, hashes pessoais, tokens ou conteúdo das propostas. Um relatório com poucos casos ainda pode revelar volumes de atividade. Restringir sua circulação.

## Testes e reversão

    node --test tests/content-review-*.test.cjs

No ensaio local em Node 24.24.0, 92 casos aprovados nas cinco suítes de escrita, simulação, persistência, governança e retenção. A nova suíte passou em dez repetições adicionais de 13 casos. A comparação byte a byte verificou a preservação dos arquivos da amostra. Nenhum prazo de teste é um prazo institucional.

Antes da integração, fechar a PR sem merge para abandonar a funcionalidade. Nenhuma migração ou eliminação de registros é necessária.
