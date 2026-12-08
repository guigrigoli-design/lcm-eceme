# Pacote 03 — Administração do conteúdo institucional
Data: 08/12/2026. Base a1e5d618b290afd7f17442205b3daa987da31d01. Escopo proposto para revisão; não autoriza mudança em PROD.

## Objetivo
Permitir atualização segura, pelo administrador autenticado, do conteúdo público hoje mantido em JSON, sem editar código manualmente. Preservar a identidade institucional, três idiomas, dados históricos, revisão e rollback. Não confundir cadastros públicos com contas Auth. Não alterar o Pacote 02 nem habilitar convites.

## Inventário real
| Fonte | Quantidade/estrutura | Campos e observações |
|---|---|---|
| data_intro.json | objeto pt/en/es | textos institucionais |
| data_news.json | 2 | title, desc trilíngues; image |
| data_events.json | 1 | id, active, day, month, type, title, desc, time, material_link |
| data_domains.json | 3 | id, title, description, image |
| data_coordinators.json | 5 | order, name, role, lattes, photo, bio |
| data_emeriti.json | 1 | name, photo, lattes, bio |
| data_researchers.json | 43 | domain_id, name, lattes, photo, role |
| data_publications.json | 65 | subarea_id, title, authors, journal, year, link, downloads |
| data_theses.json | 25 | type, year, title, researcher, file_link, downloads |
| data_ic.json | coords 4, docs 3, students 2 | estrutura composta, papéis e biografias multilíngues; datas e links |
| data_projects.json | arquivo vazio (1 caractere) | excluído do manifesto e do carregamento; não importar, publicar ou transformar automaticamente |

Dez fontes públicas, 78 ativos na base estática. Contagens são fotografia do commit, não cotas. Metadados de publicações e teses não devem ser traduzidos automaticamente. Campos downloads existentes preservados; sem inferir contagem de acessos real. Conteúdo de contato e outros textos podem estar fixos nos módulos/HTML e exigem inventário específico antes de migrar.

## Arquitetura proposta
GitHub main continua fonte canônica do conteúdo público. O site permanece estático e acessível independentemente do Supabase para leitura pública. Fluxo administrativo: sessão AAL2 validada no servidor -> formulário restrito -> validação de esquema e referências -> prévia segura -> alteração versionada em branch/PR -> CI -> aprovação explícita de merge -> Workers Builds cria versão -> promoção explícita. Não escrever diretamente na main. Não enviar chaves de escrita GitHub ao navegador. Avaliar GitHub App restrita ao repositório com permissão mínima e credenciais apenas no servidor, ou fluxo inicial de exportação de JSON/diff para PR assistida. Sem contratar serviço pago, instalar App, criar credencial ou alterar banco nesta preparação. A escolha de integração e eventual persistência de rascunhos precisa de teste DEV e decisão de governança antes da implantação. Não duplicar fontes canônicas, não publicar conteúdo por leitura direta de rascunho.

## Etapas
1. 03A — contrato de dados e segurança de renderização: inventário por campo, tipos, limites, validação de idiomas, escape contextual em texto/atributo, URLs https ou caminhos locais allowlisted, rejeição de javascript/data não autorizados, HTML ativo, controles de estilo/URL em imagens. Preservar HTML institucional legítimo mediante allowlist explícita se necessário. Testar conteúdo legado e payloads sintéticos. js/app_core.js carrega 10 JSON; index usa x-html; módulos interpolam valores em HTML e atributos (notícias background-image e pesquisadores img são exemplos). Não adicionar edição antes de tratar esses pontos.
2. 03B — piloto de notícias e eventos: formulário trilíngue, lista, criar/editar/arquivar quando suportado, prévia, validação, preservar IDs/ordem. Inicialmente usar imagem já existente e links validados. Exportar alteração versionável sem publicação; testar sem credenciais de escrita.
3. 03C — integração segura de revisão: autorização servidor com sessão vigente/AAL2, allowlist de paths, controle de concorrência pelo SHA, diff mínimo, auditoria de ator/horário/estado, nenhum segredo no cliente, PR e CI. Tratar repetição, conflito, falha de rede e revisão humana. Rascunhos persistentes somente após decisão e RLS.
4. 03D — expandir para introdução, domínios, coordenação, eméritos, pesquisadores públicos, publicações, teses e iniciação científica. Preservar vínculos por domínio/subárea, ordem e contagens. Cadastro de contas e gestão colaborativa de projetos permanecem pacotes separados.
5. 03E — homologação DEV, regressão pt/en/es desktop/mobile, auditoria, teste de rollback, candidato protegido, aprovação de merge e promoção independente. Sem alteração automática do conteúdo em produção.

## Aceitação
- Todos os registros e referências vigentes preservados na baseline; diff de alterações intencionais revisável; idiomas sem perda e sem tradução indevida de metadados.
- Visitante, pesquisador e coordenador não conseguem criar/alterar conteúdo institucional nem invocar RPC/API administrativa; administrador sem AAL2 ou com sessão revogada é negado no servidor.
- Testes de conteúdo malicioso, URL inválida, perda de tradução, conflito de SHA, dupla submissão, falha de CI e rede, rollback. O site público mantém versão anterior em caso de falha de edição ou indisponibilidade de backend.
- Nenhum token de escrita, dado de projeto ou arquivo interno na distribuição. Manter convites bloqueados. Reutilizar pipeline de release e protocolo AGENTS.
- Não há estimativa percentual de desenvolvimento nesta etapa. Plano e inventário são entregáveis; nenhuma interface de edição, backend ou integração GitHub App foi implementada ainda.
