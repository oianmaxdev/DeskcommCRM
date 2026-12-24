# PipeMax — desenvolvimento para a High Media

Reunião: 07/01/2027. Base verificada: main do fork, commit 144dcb4.

## Requisitos confirmados por Ian

- Uma identidade visual para todos os clientes.
- Todos os integrantes autorizados da agência têm acesso completo ao portal.
- Agência cria e gerencia perfis, planos e funcionalidades.
- Portal reúne clientes ativos, expirados e em teste.
- Retirar prospecção, agenda (calendário/agendamentos), telefonia, propostas comerciais e financeiro interno do cliente (lista confirmada pelo Ian).
- Manter campanhas de disparo em massa, tarefas e lembretes de follow-up.
- A cobrança das assinaturas do PipeMax é separada do financeiro do cliente e deve continuar disponível para a agência.
- Preservar paginação dos PDFs: mudar somente identidade visual.

## Incremento em desenvolvimento

1. Diagnóstico automático: não considerar `insufficient` como última execução válida; não iniciar a geração enquanto não houver leitura elegível no período. Erro de consulta não deve ser interpretado como ausência de relatório.
2. PDF: marca da instalação por `marcaDaSaida(null)`, independente da marca do cliente. Tamanhos, fontes, margens e regras de quebra preservados; marca em posição fixa e cores nos títulos e caixas.
3. Portal: aproveitar `/app/settings/organizacoes` e `/api/v1/agencia/clientes`; busca por nome e filtro de situação do acesso no banco, paginados e restritos ao vínculo da agência. A contagem de vagas permanece independente do filtro.

**Este incremento não equivale à entrega das seis frentes.** Falta homologação em banco real e em navegador. Não há release nem deploy associados automaticamente a este documento.

## Continuação necessária

### Portal e gestão centralizada

CONFIRMADO no código: o módulo `agencias` já tem criação idempotente de clientes, vínculos exclusivos, sessão auditada de acesso ao cliente e autorização por `fn_agencia_pode_gerir`.

O portal atual exige vínculo direto de administrador com a organização da agência. Não trocar esse guard por acesso público nem promover usuários de clientes. Para cumprir a regra de acesso igual da equipe, provisionar os integrantes autorizados com a mesma permissão da agência; ajustar gestão/convites e provar revogação. Não criar hierarquia comercial de superadministrador/administrador/account manager.

Ainda faltam: expor estados comerciais (teste/expirado) a partir de `cobranca_assinaturas`, separadamente do status de acesso (`organizations.status`); criar/trocar planos pelo portal com autorização da agência; gerenciamento da equipe; regra única de identidade visual também no CRM (hoje o resolvedor permite sobreposição por organização). Não rotular cliente suspenso como assinatura expirada: são fatos diferentes.

### Remoção de funcionalidades

Agenda: retirada confirmada pelo Ian. Mapear calendário, agendamentos, sincronizações externas, ferramentas de marcação e notificações antes de desabilitar. Preservar `crm_tasks` e seus prazos, que sustentam o follow-up do Supervisor. A remoção ainda não foi implementada neste incremento.

Prospecção possui menu, tela, API, ferramentas de IA e cron (`docker/scheduler/entrypoint.sh`). A remoção deve cobrir todas essas portas e encerrar campanhas pendentes, preservando histórico. Esconder o link sozinho não cumpre o pedido. Fazer como política da distribuição, com regressão para impedir que atualização upstream reative o recurso. Telefonia, propostas e financeiro interno: retirada também confirmada pelo Ian. Mapear módulos, telas, APIs, ferramentas e consumidores automáticos antes de bloquear. Cobrança de assinaturas do PipeMax continua na gestão da agência. Todas essas remoções ainda estão pendentes de implementação e homologação.

### Estabilidade da demonstração

A demo anterior está no WSL da máquina do Ian (`~/pipemax-demo`), não neste ambiente de desenvolvimento. Para homologar a candidata:

- Executar `bash scripts/pipemax/verificar-demo.sh` na máquina da demo (verifica apenas disponibilidade HTTP, não credencial ou IA).
- Criar checkpoint antes de substituir qualquer imagem ou snapshot.
- Confirmar versão do app, worker e scheduler; checar credencial pela tela, sem copiar token de renovação entre organizações.
- Restaurar o cenário preservando credencial atual; verificar os scripts reais antes de executá-los.
- Confirmar isolamento da Meta: receptor local, resolução bloqueada e credenciais fictícias. Não enviar para a Meta real.
- Validar: primeira rodada sem dados não grava relatório automático vazio; após a primeira leitura o diagnóstico automático fica disponível sem aguardar sete dias.
- Ensaio completo: análise de Raquel, movimentação e marcos; tarefas; aprovações de valor/ganho; eventos qualificação antes de compra, sem duplicidade.
- Baixar resumo e detalhado e comparar páginas com a versão aprovada; restaurar estado pré-reunião e desligar scheduler ao finalizar.
- Manter vídeo final como contingência da apresentação.

## Destino e integração

Correção do agendamento e suporte à marca no PDF: núcleo reutilizável. Ajustes do portal: módulo de agências existente. Política High (identidade fixa, acesso da equipe, recursos removidos): distribuição; ainda não implementada neste incremento.

## Living System Checklist — incremento

1. Entrada: scheduler oficial e leituras de `supervisor_runs`; marca da instalação; busca no portal.
2. Saída: `geraDiagnostico` grava `supervisor_reports`; PDF baixado pela rota existente; lista de organizações autorizadas.
3. Registro: persistência do diagnóstico e auditoria existente do executor/criação/abertura. Busca e exportação são leitura.
4. Tela: Supervisor › Diagnóstico e Configurações › Portal de parceiros.
5. Porta: entrada existente no `lib/navigation/catalogo.ts`.
6. Anti-morte: tentativa vazia não consome a janela; próxima rodada reavalia após leitura.
7. Configuração: frequência no Supervisor; marca em `/admin/marca`; filtros no portal.
8. Continuidade: diagnóstico orienta gestor; ações com aprovação mantêm fluxo existente.
9. Retorno: falha do agendamento registrada no logger; tentativas seguintes preservadas; erro de busca com botão Tentar novamente.
10. Mapa: peças existentes; nenhuma tabela ou canal novo. A relação cron → diagnóstico → relatório já consta em `docs/architecture/supervisor-comercial.architecture.json`.

## Estado em 22/12/2026 (segundo incremento)

O que está no código (branch `feat/pipemax-agencia-refinamento`):

- **Recursos retirados** — política única em `lib/distro/recursos-retirados.ts`, aplicada no
  `proxy.ts` (página → `/app`, API/cron → 410 `feature_removed`), no menu (`permitidos()`), no
  agente (`allTools`/`TOOL_CATALOG`), nos módulos (`modulosLigados`), na telefonia
  (`telefoniaEmUso`) e na lista de recursos opcionais. Telas que embutiam atalhos (Conexões,
  Kanban, Inbox, Radar, follow-up, exclusão de contato) deixaram de oferecê-los. Nada é apagado.
  Regressão: `tests/unit/distro-recursos-retirados.test.ts` varre o disco e reprova rota nova sob
  prefixo retirado. Specs e2e dos recursos retirados estão em `FORA_DO_CI` com o motivo.
- **Identidade única** — `lib/distro/identidade.ts`: o resolvedor ignora a marca da organização e
  a action que a grava recusa; a tela de Aparência por empresa saiu.
- **Funcionalidades por cliente** — `lib/distro/funcionalidades.ts`: Disparos em massa,
  Supervisor Comercial e Integração com a Meta, gravadas em `organization_modules`
  (`pipemax_*`; ausência = liberado). Cobrança no servidor: `requireRole` responde 403
  `feature_not_in_plan` nas APIs; cron de campanhas, rodada do Supervisor e envio à Meta pulam a
  organização (e fecham se não conseguirem ler).
- **Portal** — situação comercial (de `cobranca_assinaturas`, "teste expirado" derivado da data)
  separada da situação do acesso (`organizations.status`), com filtro pelas duas; painel
  Gerenciar com plano (planos cadastrados pelo dono da instalação; mesmas regras de
  `trocarPlanoDaOrg`) e funcionalidades. Rotas: `GET /api/v1/agencia/planos`,
  `PUT /api/v1/agencia/clientes/[id]/plano`, `GET|PUT /api/v1/agencia/clientes/[id]/funcionalidades`,
  todas com `requireAgencia` + vínculo direto + auditoria.
- **Equipe da agência** — sem hierarquia nova: integrante autorizado = `admin` da organização da
  agência, gerido pela tela de Equipe dela (convidar, revogar). Todos têm o mesmo acesso.

Limitações conhecidas:

- O menu ainda mostra Disparos/Supervisor/Conversões para cliente sem a funcionalidade; a API
  recusa (403). Esconder a porta exige estender as capacidades da organização.
- Honorários usa rotas `/api/v1/financeiro/*` e fica indisponível junto com o Financeiro.
- Contato com agendamento antigo segue bloqueado para exclusão (regra do servidor), sem tela de
  Agenda para resolver.
- O worker `workers/voice-agent` não foi alterado; sem tronco/telefonia não há chamada a atender.
- Rotas com token de integração (bearer) que não passam pelo `requireRole` não recebem o portão
  de funcionalidade.
