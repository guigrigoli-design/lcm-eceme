# 03G.9A — Ativação funcional por etapas, DEV protegido

Decisão do mantenedor: iniciar o funcionamento efetivo em DEV protegido, sem aguardar a conclusão do segundo revisor; PROD somente depois de testes funcionais. Este pacote é uma alteração no repositório institucional, em ramo de integração separado de main.

## Primeira entrega

- Classificação das 65 publicações conforme o plano já aprovado (D1=24, D2=19, D3=22), sem modificar ordem, títulos, autores, links, contadores ou outros campos.
- Projeção de 79 ativos (56 PNG), mesma distribuição pública funcional antes homologada, sem pacote experimental 95, sem novas imagens ou redistribuição de recursos de terceiros. SHA-256 esperado integral: 87d38dbea5fc1ec77ed8fada6d7c3a45f98416a710e2e31abbd033788a6446ec.
- Build autenticado separado, com origem DEV expressamente verificada, autenticação existente Supabase, AAL2 para administradores, consulta de perfis existente, convites e interface de alteração de perfis desabilitados. A restrição de interface não altera privilégios de RPC já existentes: não substitui autorização do servidor.
- CI testa e constrói sem chave real e remove o preview sintético, sem upload ou pipeline PROD. Os scripts e configurações Wrangler existentes de PROD ficam idênticos. Nenhum SQL novo é aplicado.

## Construir a versão funcional

Em checkout privado deste ramo, Node 22, dependências fixadas: npm ci --ignore-scripts --no-audit --no-fund. Definir LCM_DEV_FUNCTIONAL_BUILD=explicit-dev-only e LCM_DEV_PUBLISHABLE_KEY com a chave publicável real de DEV, sem gravá-la em Git. Executar node scripts/build-operational-dev.cjs. O build gera dist e dist-auth-preview. O preview é um candidato estático **não é o Worker integrado**; não substituir o serviço lcm-eceme-dev por ele. A composição precisa preservar as três rotas de preparação administrativas existentes quando instaladas, o snapshot privado, a proteção Access e os bindings vigentes. Nenhuma publicação é automática. Verificação real de sessão em DEV e reversibilidade antes de ativação.

## Bloqueios concretos e sequência

A consulta nominal ao projeto Supabase DEV verificou ACTIVE_HEALTHY, cinco migrações históricas e três tabelas LCM de autenticação; nenhuma tabela de fila, rascunhos ou decisões persistentes instalada. A verificação de sessão administrativa está executável por authenticated, não por anon. Não reaplicar as cinco migrações. Os adaptadores de gravação da central permanecem locais e necessitam adaptação específica, permissões mínimas, nova migração aditiva DEV e verificação funcional. Acesso ao painel Cloudflare pediu nova autenticação: deployment e bindings do Worker atual não reconfirmados.

Próximo: reconectar Cloudflare, inspecionar a versão DEV efetiva, preservar e integrar o Worker administrativo e as rotas, publicar primeiro a versão testável protegida; testar login e MFA; em seguida implementar a persistência editorial no banco DEV sem modificar usuários existentes ou liberar convites. Não confundir aprovação técnica de DEV com autorização para PROD.
