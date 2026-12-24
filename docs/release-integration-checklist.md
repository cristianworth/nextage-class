# Checklist de integração e decisão de liberação do piloto — E5

Este documento consolida o roteiro de verificação integrada, a conferência prévia de migrações, a coleta de evidências, o alinhamento documental e os critérios **Go/No-Go** para a **issue #3 (E5 — Verificar integração e preparar decisão de liberação)** do Nextage Class.

> [!IMPORTANT]
> Este checklist prepara e estrutura a execução de **E5**. Ele **não autoriza** implantação, contratação de serviços, configuração de provedor, aplicação de migração hospedada, criação de identidades, envio externo de mensagens, restauração sobre destino existente ou entrada de dados reais no piloto. Cada uma dessas ações depende de autorização específica prévia.

---

## 1. Pré-requisitos, dependências e limites de escopo

A execução de E5 e a decisão final de liberação dependem da conclusão prévia das frentes bloqueadoras:

1. **E3.3 — Planejar recuperação ([issue #1](https://github.com/cristianworth/nextage-class/issues/1)):** responsável, destino protegido, frequência, retenção, perda aceitável e tempo de recuperação definidos com Cristian, com restauração adequada demonstrada em destino isolado (incluindo limites explícitos para Supabase Auth, segredos e configurações).
2. **E4 / B4 — E-mail e acesso real ([issue #2](https://github.com/cristianworth/nextage-class/issues/2)):** envio operacional viável escolhido e autorizado; projeto e configurações verificados; recebimento, ativação, entrada/saída, recuperação de senha e isolamento dos acessos reais pertinentes (professora e aluno) comprovados.
3. **E3.2 — Preparação da implantação ([roteiro](pilot-deployment-runbook.md), [evidências 3E3](verification-3e3.md)):** imagem Docker e variáveis externas preparadas, com verificação isolada prévia concluída (runner temporário, com dados fictícios).

### Limites obrigatórios

- **Preservar a demo pública:** a demo em GitHub Pages (`VITE_APP_MODE` demonstrativo, armazenamento local próprio, dados fictícios, sem Auth/API/Supabase) permanece independente e intocada.
- **Separar ambientes:** distinguir explicitamente desenvolvimento local, testes isolados (`_tests` com dados fictícios) e o projeto hospedado do **Nextage Class**. Nunca reutilizar banco de desenvolvimento para testes destrutivos e **nunca usar o projeto `GachaManagement`**.
- **Sem publicação ou migração por inferência:** verificação técnica em ambiente autorizado ou imagem local não equivale a autorização automática de uso real nem libera etapas futuras condicionais (4 — Integrações, 5 — Evolução pedagógica, 6 — Expansão) ou acompanhamento pós-uso real como obrigação de implantação.

---

## 2. Verificação prévia de migrações no projeto hospedado

Antes de qualquer alteração de esquema ou conexão definitiva da aplicação no ambiente autorizado:

1. **Confirmar o projeto-alvo:** validar que a URL HTTPS e a string de conexão pertencem exclusivamente ao projeto Supabase separado do **Nextage Class** em São Paulo (nunca `GachaManagement`).
2. **Inspecionar `app.schema_migrations` sem alterar o banco:** comparar o histórico já aplicado no projeto hospedado com as migrações versionadas em `database/migrations/`:
   - `001_account_access.sql`
   - `002_secure_migration_history.sql`
   - `003_teacher_catalog.sql`
   - `004_teacher_schedule.sql`
   - `20261025170946_student_invitations.sql`
   - `20261105130800_teacher_lesson_records.sql`
   - `20261106004532_teacher_lesson_preparation.sql`
   - `20261106013938_lesson_homework.sql`
   - `20261106112647_lesson_course_progress.sql`
   - `20261107161519_student_schedule_requests.sql`
3. **Não presumir sincronia:** no 3B apenas `001` e `002` foram aplicadas no projeto hospedado; migrações locais posteriores (`003` em diante) não devem ser presumidas como presentes.
4. **Validar compatibilidade de rede e lock:** confirmar conectividade TLS e uso de conexão direta (ou pooler em **modo sessão**, nunca modo transação) para suportar os locks de sessão do executor de migrações.
5. **Preparar recuperação antes de aplicar:** garantir cópia de segurança adequada e restauração isolada demonstrada antes de solicitar autorização específica para aplicar migrações no banco hospedado. Lembrar que a inicialização normal da API é separada da migração e que **reversão de código não desfaz alterações de esquema ou dados**.

---

## 3. Roteiro de verificação de integração (ambiente autorizado)

Executar somente após autorização específica para o ambiente hospedado de avaliação, utilizando identidades e registros autorizados para o teste (sem expor segredos, tokens, senhas ou dados privados em logs ou documentos).

### 3.1 Infraestrutura, HTTPS e saúde do serviço

- [ ] **Segredos e build:** confirmar que `Dockerfile` recebeu apenas `VITE_APP_MODE=pilot`, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`, e que `ConnectionStrings__NextageClass`, `Supabase__Url`, `Supabase__SecretKey` e `Supabase__InvitationRedirectUrl` foram fornecidos apenas como variáveis externas de execução no servidor.
- [ ] **HTTPS e roteamento SPA:** abrir a URL HTTPS do serviço, navegar por rotas internas da interface e recarregar a página (HTTP 200 servindo a interface).
- [ ] **Saúde e prontidão:** verificar `GET /api/health/live` (200) e `GET /api/health/ready` (200 com banco acessível; simular ou observar que falha de banco retorna 503 sem vazar detalhes da string de conexão).
- [ ] **Contratos de API desconhecida e não autenticada:** confirmar que `/api/unknown` (e métodos diferentes de GET/HEAD em rotas desconhecidas) retorna `404` sem cair no fallback HTML da SPA, e que `GET /api/session` sem credenciais retorna `401`.
- [ ] **Demo pública preservada:** conferir que a demo pública no GitHub Pages segue acessível, isolada e sem chamadas à API ou ao Supabase.

### 3.2 Fluxo ponta a ponta (frontend → API → banco/Auth)

- [ ] **Autenticação e sessão (`GET /api/session`):** validar que a API verifica assinatura assimétrica via JWKS do emissor configurado, audiência `authenticated`, expiração e vínculo ativo em `app.access_profiles`, retornando apenas `userId`, `displayName`, `role` e `studentId`.
- [ ] **Fluxo da professora (`teacher`):**
  - Entrada, saída e nova entrada com conta real autorizada.
  - Cadastro e edição de aluno (incluindo telefone com DDD e preservação de identidade/data de criação).
  - Envio de convite administrativo (`POST /api/students/{id}/invitation`), conferindo estado de convite e ausência de reenvio duplicado concorrente.
  - Gestão de acervo e sequência principal (livros, unidades, apoios, vínculo principal do aluno).
  - Agenda (aulas pontuais, séries semanais, bloqueios e remarcações).
  - Preparação, registros de encontro, homework/correção e continuidade da sequência.
  - Decisão sobre pedidos do aluno (aprovação, recusa e verificação de conflitos).
- [ ] **Fluxo do aluno (`student`):**
  - Recebimento do convite real, ativação/definição de senha (política mínima conferida), entrada, saída e recuperação de senha.
  - Consulta de próximas aulas, link manual e histórico compartilhado (material e homework).
  - Consulta de acervo do nível atual e unidade sugerida (sem alterar progresso pela leitura).
  - Consulta de disponibilidade e envio de pedidos avulsos e semanais, mantendo estado após recarga e sem reservar horário enquanto pendentes.

### 3.3 Isolamento, permissões e tratamento de falhas

- [ ] **Isolamento entre papéis:** confirmar que conta `student` não acessa endpoints nem dados administrativos de `teacher` (ex.: cadastro, convites, acervo completo, outros alunos) e recebe `403` quando sem permissão ou sem perfil ativo em `app.access_profiles`.
- [ ] **Proteção contra metadados editáveis:** confirmar que `role`/`user_metadata` editáveis no Auth não concedem acesso na API.
- [ ] **Isolamento no PostgreSQL (RLS e privilégios):** confirmar que o schema `app` e suas tabelas não possuem `USAGE` ou políticas públicas para `anon`/`authenticated`.
- [ ] **Falha de envio de convite:** verificar que, após erro iniciado o envio, marcar `needs_review` depende de atualização no banco; se ela falhar (por exemplo, por indisponibilidade), o convite pode permanecer `pending` sem confirmação de envio ou vínculo. Identificar e revisar manualmente tentativas `pending` sem confirmação, consultando o provedor e o vínculo de acesso antes de decidir qualquer ação, sem reenvio automático. Confirmar que não há concessão indevida de acesso e que a ausência de `Supabase__SecretKey` bloqueia antes de registrar tentativa.
- [ ] **Saída e expiração de sessão:** confirmar descarte de estado/formulários ao sair ou trocar de conta, ocultação de conteúdo protegido em falha de saída e comportamento seguro na renovação de token após `401`.

### 3.4 Disponibilidade, latência, observabilidade e recuo

- [ ] **Comportamento de suspensão/retomada (Render Free e Supabase Free):** observar e medir o tempo de retomada após 15 minutos de inatividade no Render Free (~1 minuto esperado), latência entre região do Render e Supabase (São Paulo), consumo frente à cota mensal (750 horas/workspace) e risco de pausa do Supabase Free em 7 dias de baixa atividade.
- [ ] **Armazenamento efêmero:** confirmar que a aplicação não depende de arquivos gravados no sistema de arquivos local do contêiner.
- [ ] **Logs e alertas:** verificar logs disponíveis no ambiente autorizado garantindo ausência de segredos, tokens, senhas, connection strings e conteúdo pedagógico privado; registrar responsável pelo monitoramento e retomada.
- [ ] **Plano de recuo (rollback):** registrar versão/digest da imagem anterior compatível com o banco, variáveis necessárias e responsável pela decisão de recuo; validar procedimento de restauração isolada quando houver mudança de dados/esquema.

---

## 4. Coleta de evidências obrigatórias

Para encerrar a issue #3, todas as evidências abaixo devem ser registradas de forma rastreável (links de execução, capturas ou registros sanitizados, **sem** credenciais, tokens, chaves administrativas ou dados pessoais/pedagógicos sensíveis):

1. **Evidência do fluxo da professora e do aluno** no ambiente autorizado (frontend → API → banco/Auth), cobrindo agenda, acervo, preparação, registros, homework, continuidade e pedidos.
2. **Evidência de acesso e permissões reais** (identidades reais autorizadas de professora e aluno, bloqueio de acesso cruzado, `401` sem sessão, `403` sem perfil ativo, RLS confirmado).
3. **Evidência de envio e recuperação de conta operacionais** (vinculada à conclusão de [E4/B4 #2](https://github.com/cristianworth/nextage-class/issues/2)): provedor/remetente escolhido, recebimento real, ativação, entrada/saída e recuperação de senha concluídas.
4. **Evidência de cópia e restauração adequadas** (vinculada à conclusão de [E3.3 #1](https://github.com/cristianworth/nextage-class/issues/1)): validação frente às metas iniciais (cópia diária, retenção de 7 dias, responsabilidade definida, perda desejada de até 1 dia, recuperação desejada em até 1 dia útil), restauração em destino isolado sem sobrescrever destino existente e registro explícito dos limites de Auth/configuração/segredos.
5. **Matriz de responsáveis, limites, riscos e resposta a falhas:** registro claro de quem opera, quem decide recuo, limites aceitos (conforme [opções de hospedagem](hosting-options-3e.md)) e gatilhos objetivos para migrar de plano ou provedor.

---

## 5. Alinhamento documental e distinção de revisões

Ao concluir a execução técnica e real de E5 (etapa posterior à criação deste checklist), atualizar os documentos abaixo mantendo a separação estrita entre **revisão opcional de uso** e **gates reais obrigatórios B4/3E**:

| Documento | O que atualizar na execução de E5 | Distinção obrigatória |
| --- | --- | --- |
| [`docs/roadmap.md`](roadmap.md) | Atualizar o status de E5 com o resultado da verificação integrada e da decisão Go/No-Go (e mover detalhes extensos para o histórico/evidências). | Verificação técnica e revisão opcional não substituem B4/3E nem autorizam dados reais automaticamente. |
| [`docs/pending-human-testing.md`](pending-human-testing.md) | Manter separadas as revisões pessoais opcionais de uso (3C2, 3C4 homework/progresso, 3D1–3D4, 3E1, 3E2) dos gates reais obrigatórios B4/3E. | Revisão pessoal opcional não bloqueia avanço técnico; B4/3E são obrigatórios antes de dados reais. |
| [`docs/pilot-deployment-runbook.md`](pilot-deployment-runbook.md) e evidência de E5 | Registrar ajustes operacionais observados no ambiente autorizado e vincular o registro final de evidências da execução de E5. | Roteiro não concede autorização implícita de publicação, migração ou envio externo. |
| [`openspec/changes/prepare-pilot-operation-3e/tasks.md`](../openspec/changes/prepare-pilot-operation-3e/tasks.md) | Marcar as tarefas `5.1` e `5.2` somente após execução real no ambiente autorizado e registro da decisão. | Não marcar tarefas antes da verificação real concluída. |

---

## 6. Critérios objetivos Go / No-Go (antes de dados reais)

A decisão de liberar o piloto para uso com dados reais só pode receber **Go** quando **todos** os critérios obrigatórios abaixo forem atendidos:

| Critério | Condição para **Go** | Condição de **No-Go** imediato |
| --- | --- | --- |
| **Dependências E3.3 (#1) e E4/B4 (#2)** | Ambas concluídas, com recuperação isolada demonstrada e envio/ativação/recuperação reais operacionais. | Qualquer pendência em E3.3 ou E4/B4. |
| **Migrações no projeto correto** | Histórico de `app.schema_migrations` conferido no projeto Nextage Class; migrações pendentes aplicadas apenas com autorização específica e backup prévio. | Projeto errado (`GachaManagement`), divergência não explicada de checksum/esquema ou migração sem backup/autorização. |
| **Integração frontend → API → banco/Auth** | Fluxos de professora e aluno verificados no ambiente autorizado com HTTPS, saúde (`/api/health/live` e `/api/health/ready`), `401`/`403`/`404` corretos e demo pública intacta. | Falha de autenticação, erro de rota/API, vazamento de stack/conexão em erro ou impacto na demo pública. |
| **Isolamento e segurança** | RLS ativo sem políticas públicas, `app` sem acesso para `anon`/`authenticated`, segredos fora do build/Git/logs, e isolamento estrito entre `teacher` e `student`. | Qualquer exposição de dado entre papéis, segredo em build/log/Git ou permissão excessiva no banco. |
| **Operação, limites e recuo** | Responsável definido, plano de recuo documentado com versão anterior, comportamento de pausa/latência avaliado e aceito explicitamente para o piloto. | Ausência de responsável, ausência de plano de recuo ou latência/pausa incompatível com o uso combinado com Nara/alunos. |
| **Autorização explícita de dados reais** | Aprovação formal registrada por Cristian para iniciar uso com dados reais após análise dos riscos residuais. | Presunção de aceite automático a partir de testes técnicos, simulados ou demo Pages. |

---

## 7. Registro de evidências e decisão (preencher ao executar E5)

Preencher esta seção durante a execução final da [issue #3](https://github.com/cristianworth/nextage-class/issues/3), sem incluir senhas, tokens, chaves ou dados pessoais reais.

```markdown
### Registro de execução — E5 (Issue #3)

- **Data da verificação:** AAAA-MM-DD
- **Responsável pela verificação:** <nome>
- **Responsável pela decisão de liberação:** Cristian Weissmantel
- **Commit / versão da imagem avaliada:** `<sha / tag>`
- **Versão/imagem anterior para recuo:** `<sha / tag>`
- **Ambiente autorizado verificado:** `<serviço / URL HTTPS pública do piloto, sem segredos>`
- **Projeto Supabase verificado:** Nextage Class (São Paulo) — confirmado diferente de `GachaManagement`

#### Dependências e pré-requisitos
- **E3.3 (#1 — Recuperação):** [ ] Concluído | Evidência: `<link/referência>`
- **E4/B4 (#2 — E-mail e acesso real):** [ ] Concluído | Evidência: `<link/referência>`
- **Migrações hospedadas conferidas:** [ ] Sim | Estado em `app.schema_migrations`: `<resumo>` | Autorização de aplicação (se aplicável): `<data/referência>`

#### Resultado das verificações integradas
- **HTTPS, SPA, `/api/health/live`, `/api/health/ready`, `401`, `404`:** [ ] Aprovado | [ ] Reprovado
- **Fluxo completo da professora (`teacher`):** [ ] Aprovado | [ ] Reprovado
- **Fluxo completo do aluno (`student`):** [ ] Aprovado | [ ] Reprovado
- **Isolamento de papéis, RLS e `user_metadata`:** [ ] Aprovado | [ ] Reprovado
- **Tratamento de falhas (`503`, `needs_review`, recusa sem segredo):** [ ] Aprovado | [ ] Reprovado
- **Disponibilidade, pausa/retomada, latência e logs sanitizados:** [ ] Aprovado | [ ] Reprovado
- **Demo pública preservada:** [ ] Confirmado

#### Riscos residuais e limites aceitos
- `<listar limitações aceitas de Render Free / Supabase Free / e-mail e sinais de reavaliação>`

#### Decisão final antes de dados reais
- **Resultado:** [ ] **GO** (autorizado iniciar piloto com dados reais) | [ ] **NO-GO** (bloqueado) | [ ] **PAUSADO** (aguardando ajuste/autorização)
- **Justificativa e pendências (se houver):** `<texto objetivo>`
- **Autorizações pendentes para próximos passos (se houver):** `<ex.: migração hospedada / envio externo / uso de dados reais>`
```
