# 03G.5E • Persistência local de simulações

Base da PR 23 em 86d362e51a430be975074c0c362707359139d142.
Resguardo backup/2026-12-12-03g5e-local-journal. Branch dev/03g5e-local-journal.
A proposta depende de dev/03g5d-isolated e deve permanecer em rascunho até a reconciliação com 03G.5C.

## Uso no ensaio

Com Node 24 ou Node 22 atualizado com node:sqlite disponível, importar createPersistentSimulator de tools/content-review/simulate-approved.cjs. Usar os provedores confiáveis do 03G.5D. A aplicação de teste escolhe um diretório absoluto, privado, dedicado, fora do repositório e da distribuição pública. Em Unix, o diretório deve pertencer ao usuário do processo e ter modo 0700. Em Windows, restringir o acesso com as permissões do sistema. Usar o mesmo diretório local em todos os processos do ensaio. Não aceitar caminhos fornecidos pelo navegador.

    const simulator = createPersistentSimulator(providers, privateDirectory)
    try {
      const result = await simulator.simulate(request)
      console.log(result.kind, result.stages)
    } finally {
      simulator.close()
    }

O construtor createSimulator original permanece em memória. Não há conversão automática entre os modos. O simulador persistente falha se o banco estiver indisponível. Nenhum serviço hospedado, transporte Git, credencial real ou rota pública é necessário.

## Garantias e limites

Cada evento é uma transação SQLite independente. A inserção da sequência zero reserva o digest de forma atômica. O digest cobre caminho, revisão base e conteúdo. Duas propostas com esses mesmos valores compartilham a reserva. Uma nova revisão ou novo conteúdo gera outro digest. O mecanismo não bloqueia por ID de proposta e não coordena bancos ou máquinas diferentes.

O arquivo simulation.sqlite contém digest, sequência, etapa e data UTC. A aplicação só adiciona registros. Não há garantia contra alteração direta do arquivo por quem controla a máquina. A política de retenção permanece em aberto.

Para inspecionar, consultar simulator.history(digest) antes de fechar a conexão. Uma lista vazia indica ausência de reserva nesse arquivo. completed indica simulação concluída. Qualquer outro final pode indicar execução em andamento ou interrompida. Conferir se o processo ainda está ativo, preservar o arquivo e reconciliar manualmente o histórico antes de qualquer nova decisão. O sistema não libera reservas por tempo, não retoma operações e não apaga registros. Não trocar de diretório para contornar um bloqueio.

## Evidência local e reversão

    node --test tests/content-review-persistence.test.cjs tests/content-review-simulate-approved.test.cjs tests/content-review-write.test.cjs

Node 24.24.0, 49 casos aprovados. A suíte de oito casos de persistência passou em dez repetições adicionais. Inclui dois processos sincronizados antes da reserva e saída abrupta de outro processo antes da árvore simulada. O workflow content-write inclui as três suítes.

Para retirar a proposta antes de integração, fechar a PR sem merge e preservar o resguardo. Fechar as conexões e manter o arquivo local sob a política aplicável. A interface 03G.5C, o PostgreSQL hospedado e a recuperação automática estão fora deste ensaio.
