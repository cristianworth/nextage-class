# Verificação e plano de recuperação do piloto — E3.3

Documento de planejamento e checklist operacional para a recuperação do piloto do Nextage Class ([issue #1](https://github.com/cristianworth/nextage-class/issues/1), tarefa 3.3 de [prepare-pilot-operation-3e](../openspec/changes/prepare-pilot-operation-3e/tasks.md)). Ele consolida o ponto de partida da **DEC-63** ([decisões](decisions.md)), os limites entre dados da aplicação, identidades/Auth e configurações, os passos reproduzíveis em destino isolado, os critérios de falha/rollback e as lacunas que permanecem abertas antes do uso com dados reais.

> [!IMPORTANT]
> Este documento **não** autoriza acessar ou restaurar dados reais, criar ou alterar serviços hospedados, aplicar migrações no Supabase nem publicar o piloto. A [demo pública](public-demo.md) permanece independente e preservada.

## 1. Escopo, responsáveis e metas (DEC-63)

### Escopo coberto pelo plano

1. **Dados da aplicação (PostgreSQL, schema `app`)**: 13 tabelas atuais versionadas e inspecionadas no ensaio [E1](verification-3e1.md):
   - Cadastros e acesso: `app.students`, `app.access_profiles`, `app.student_invitations`.
   - Acervo e sequência: `app.books`, `app.materials`.
   - Agenda: `app.schedule_series`, `app.schedule_segments`, `app.schedule_lessons`, `app.schedule_blocks`.
   - Pedagogia e solicitações: `app.lesson_records`, `app.lesson_plans`, `app.scheduling_requests`.
   - Estrutura: `app.schema_migrations` (além de restrições, índices, RLS e permissões do schema `app`).
2. **Identidades e autenticação**: usuários, credenciais, sessões e configurações do **Supabase Auth** (cadastro público desabilitado, redirecionamentos permitidos, chaves de assinatura e provedor SMTP).
3. **Configurações operacionais e versão executável**: variáveis externas da API, variáveis públicas de build do frontend e referência do commit/imagem compatível com o estado de `app.schema_migrations`.

Fora do escopo: a demo pública no GitHub Pages (estática, com dados fictícios no navegador) e o projeto `GachaManagement` (que nunca deve ser usado ou alterado).

### Responsáveis e metas de partida

Em 10/11/2026, Cristian aceitou como **ponto de partida** (DEC-63), sujeito à verificação de viabilidade no ambiente aprovado:

| Item | Definição de partida (DEC-63) | Estado atual e observações |
| --- | --- | --- |
| **Responsável** | Cristian | Responsável pela guarda das cópias, segredos, decisão de restauração e autorizações externas. Assistência técnica atua apenas sob autorização específica e sem dados reais sem consentimento. |
| **Destino protegido isolado** | A definir e confirmar fora do servidor e fora do projeto Supabase de origem | **Em aberto para dados reais.** O diretório local `work/recovery` usado no ensaio E1 gera `.dump` sem criptografia e serve **apenas** para dados fictícios. |
| **Frequência** | Diária | Depende de execução externa (manual ou agendada fora do Render Free), pois o Supabase Free não possui backup automático contratado. |
| **Retenção** | 7 dias | Manter ao menos 7 cópias diárias válidas e verificáveis no destino protegido, sem sobrescrever histórico recente em caso de falha. |
| **Perda aceitável desejada (RPO)** | Até 1 dia | **Meta desejada, não garantia.** Se a cópia diária falhar ou ficar corrompida sem detecção, a perda real pode superar 1 dia. |
| **Tempo de recuperação desejado (RTO)** | Até 1 dia útil | **Meta desejada, não garantia.** Inclui restauração do banco, reconciliação de Auth/configurações, subida da API e validação de acesso. |

### Destino protegido isolado — requisitos mínimos

Antes de usar o piloto com alunos e dados reais, o destino das cópias deve atender a todos os critérios abaixo:

- **Isolamento da origem e do runtime**: fora do sistema de arquivos efêmero do Render Free, fora do projeto Supabase de origem e fora do repositório Git.
- **Proteção contra leitura indevida**: arquivo criptografado em repouso ou protegido por criptografia antes do armazenamento, com acesso restrito ao responsável (Cristian).
- **Separação de ambientes**: não misturar cópias do piloto real com bancos locais de desenvolvimento (`nextage_class`) ou de teste (`*_tests`).
- **Imutabilidade básica da janela de retenção**: cada cópia deve receber identificador datado único (sem sobrescrever a cópia válida anterior).

## 2. Limites explícitos por camada

Conforme o [inventário E1](pilot-recovery-inventory.md) e a análise de [opções de hospedagem](hosting-options-3e.md), uma cópia PostgreSQL isolada **não** recupera o sistema inteiro sozinha:

| Camada | O que a cópia PostgreSQL (`app`) preserva | O que **não** é preservado e limite operacional |
| --- | --- | --- |
| **Dados da aplicação (`app`)** | Linhas, relacionamentos, JSONB pedagógico (snapshots históricos, homework, progresso), UUIDs de `access_profiles.user_id` e histórico de `app.schema_migrations`. | Não inclui objetos externos nem arquivos fora do banco. Em restauração sobre projeto novo, compatibilidade de versão e extensões/permissões precisa ser conferida. |
| **Identidades e Auth (Supabase Auth)** | Apenas os vínculos locais (`app.access_profiles` e `app.student_invitations`). | **Não** exporta nem recria usuários em `auth.users`, senhas, tokens, `disable_signup=true`, URLs de redirecionamento permitidas, chaves JWKS ou SMTP. No plano Free, se o projeto Auth for perdido ou recriado, será necessário recriar/reconvidar identidades e atualizar `app.access_profiles.user_id` para os novos UUIDs emitidos pelo provedor (nunca confiar em `user_metadata` editável). |
| **Configurações e segredos** | Nada. | Variáveis externas de execução (`ConnectionStrings__NextageClass`, `Supabase__Url`, `Supabase__SecretKey`, `Supabase__InvitationRedirectUrl`), variáveis de build (`VITE_APP_MODE=pilot`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), configurações do Render e referência do commit/imagem precisam de guarda segura separada sob responsabilidade de Cristian. |

### Limites específicos do plano gratuito escolhido para avaliação

- **Supabase Free**: pode pausar projetos após 7 dias de baixa atividade e não inclui backups automáticos gerenciados ([supabase-pilot.md](supabase-pilot.md)). Para `pg_dump`/`pg_restore` e migrações, considerar compatibilidade de rede (conexão direta recomendada para locks de sessão e dump, ou pooler em modo sessão quando aplicável).
- **Render Free**: armazenamento local é efêmero e a instância dorme após 15 minutos sem tráfego ([hosting-options-3e.md](hosting-options-3e.md)). Nenhuma cópia deve permanecer no container. O despertar da instância (~1 minuto) também impacta a janela de validação pós-recuperação.

## 3. Passos reproduzíveis para validação em destino isolado

> [!WARNING]
> **Regra absoluta:** nunca restaurar sobre um banco ou projeto existente sem autorização específica de Cristian. Toda validação deve usar um destino **novo e isolado**.

### A. Ensaio local reproduzível com dados fictícios (já disponível — E1)

Para validar a mecânica de cópia, recusa de destinos inseguros e integridade das 13 tabelas localmente (sem tocar dados reais ou serviços hospedados):

Pré-condição: configurar `work/postgres/server-env.json` para `127.0.0.1` antes de executar `scripts/test-recovery.ps1` ou `scripts/recover-test-database.ps1`. Ambos mantêm os bancos locais `*_tests` e os arquivos `.dump` após a execução para inspeção; `nextage_class` e destinos existentes são recusados.

1. Iniciar o PostgreSQL local isolado e executar a suíte de recuperação fictícia:
   ```powershell
   ./scripts/start-local-database.ps1
   ./scripts/test-recovery.ps1
   ```
2. Conferir que o script [test-recovery.ps1](../scripts/test-recovery.ps1) valida automaticamente:
   - Criação de origem e destino novos com sufixo `_tests` e aplicação de migrações via API (`--migrate`).
   - População das 13 tabelas do schema `app` com fixture fictícia.
   - Exportação e restauração via [recover-test-database.ps1](../scripts/recover-test-database.ps1) com comparação de contagem e hash MD5 por tabela.
   - Preservação intacta da origem.
   - Recusa explícita de: destino ausente, banco de desenvolvimento como origem (`nextage_class`), sobrescrita de arquivo `.dump` existente, origem igual ao destino, destino já existente e arquivo `.dump` inválido.

### B. Checklist de validação em destino isolado compatível com o piloto (antes de dados reais)

Executar somente após autorização específica de Cristian para o ambiente alvo, usando credenciais em variáveis de sessão/ambiente (nunca em logs ou Git):

- [ ] **1. Pré-voo e identificação**: registrar rótulo explícito da origem e do destino isolado novo (confirmando que não é desenvolvimento, `GachaManagement` nem ambiente em uso). Confirmar versão do commit/imagem e listar `app.schema_migrations` da origem.
- [ ] **2. Cópia da origem sem alteração**: gerar exportação do banco de origem (conexão direta recomendada) para arquivo datado e validar leitura estrutural com `pg_restore --list` antes de mover para o destino protegido. Usar `pg_dump -n app` para excluir schemas gerenciados como `auth`, `storage` e `realtime`.
- [ ] **3. Guarda protegida**: armazenar a cópia no destino protegido aprovado (criptografada e com acesso restrito a Cristian), mantendo a retenção mínima de 7 dias sem apagar a última cópia válida anterior.
- [ ] **4. Preparação do destino isolado novo**: provisionar banco/instância isolada vazia (ou projeto de ensaio autorizado). Confirmar que o destino está vazio antes da restauração.
- [ ] **5. Restauração controlada**: restaurar o arquivo no destino isolado com interrupção imediata em erro (`--exit-on-error`). Confirmar que `app.schema_migrations` no destino corresponde exatamente ao esperado pela versão da API. Antes de restaurar, validar as permissões e roles esperadas pelas migrações iniciais no destino; usar `pg_restore -n app --exit-on-error` para restringir a restauração ao schema `app`.
- [ ] **6. Reconciliação de Auth e configurações isoladas**: configurar variáveis externas da API apontando para o destino isolado e para o projeto Auth de ensaio (sem usar segredos reais em ambiente de teste). Verificar `disable_signup=true` e URLs de redirecionamento permitidas. Caso os usuários de Auth sejam novos no destino isolado, registrar o procedimento de reconciliação de `app.access_profiles.user_id` para os novos UUIDs de Auth das identidades de teste. Verificar também a consistência de `role`, `student_id` e eventuais registros pendentes em `app.student_invitations`.
- [ ] **7. Conferência funcional mínima pós-restauração**:
  - Comparar contagem de registros nas 13 tabelas do schema `app` entre origem e destino isolado.
  - Verificar `GET /api/health/live` (200) e `GET /api/health/ready` (200 sem expor connection string).
  - Verificar `GET /api/session` sem token (401), com token sem perfil ativo no schema `app` (403) e com perfil vinculado (200).
  - Conferir leitura de aluno, acervo, agenda, registro histórico, homework e pedido de agendamento no destino isolado.
- [ ] **8. Confirmação de não impacto na origem**: verificar que a origem permaneceu inalterada durante todo o ensaio.

## 4. Critérios objetivos de falha e rollback

### Critérios de falha da cópia ou do ensaio de restauração

A verificação deve ser declarada **reprovada** se ocorrer qualquer uma das condições abaixo:

1. Erro de execução (`exit code != 0`) no `pg_dump`, `pg_restore --list` ou `pg_restore --exit-on-error`.
2. Tentativa de restaurar em banco já existente, ou origem igual ao destino.
3. Divergência na contagem ou no conteúdo/hash de qualquer uma das 13 tabelas do schema `app` entre origem e destino restaurado.
4. Divergência em `app.schema_migrations` entre o banco restaurado e as migrações esperadas pela versão da API em execução.
5. Alteração observada no banco de origem durante o procedimento.
6. Falha de `GET /api/health/ready` ou resposta inconsistente de autorização em `GET /api/session` (ex.: 401/403 não respeitados após reconciliação de Auth).
7. Cópia armazenada sem proteção/criptografia exigida ou com exposição de credenciais/dados pessoais em logs.

### Regras de contenção e rollback

- **Durante ensaio em destino isolado**: se a restauração falhar após criar ou popular parcialmente o destino isolado, o banco/destino isolado deve ser marcado como **inválido/incompleto** e descartado — nunca reutilizado ou promovido. A origem permanece intacta.
- **Em incidente futuro no piloto real** (conforme [roteiro de implantação](pilot-deployment-runbook.md)):
  - **Reversão de código sozinha não desfaz migrações de banco.** Se uma nova versão da API falhar após alterar o schema ou dados, interromper a liberação no Render, não forçar inicialização com versão incompatível e avaliar o recuo com Cristian.
  - Só executar restauração a partir da última cópia válida verificada após **autorização explícita de Cristian**, preferencialmente validando primeiro a cópia em destino isolado antes de substituir ou apontar o ambiente principal.

## 5. Registro de evidências esperadas e proteção das cópias

### Modelo de registro (sem segredos ou dados pessoais)

Cada execução de verificação (local ou hospedada isolada) deve registrar apenas metadados técnicos e resultados objetivos:

- **Data/hora e responsável**: quem executou e quem validou.
- **Identificação segura**: rótulo do ambiente de origem e do destino isolado novo (sem URLs privadas completas, senhas, tokens ou connection strings).
- **Versão verificada**: SHA do commit/imagem da API e última migração registrada em `app.schema_migrations`.
- **Integridade da cópia**: confirmação de `pg_restore --list`, tamanho aproximado e status de armazenamento no destino protegido (criptografia e retenção de 7 dias).
- **Resultado da comparação**: status das 13 tabelas do schema `app` e confirmação de origem intacta.
- **Resultado da API/Auth**: status de `/api/health/live`, `/api/health/ready`, `/api/session` (401/403/200) e observações sobre reconciliação de identidades.

### Proteção e verificação contínua das cópias

- Cópia gerada sem teste de `pg_restore --list` e sem ensaio periódico de restauração em destino isolado **não** comprova recuperabilidade.
- Segredos operacionais (`Supabase__SecretKey`, `ConnectionStrings__NextageClass`, tokens de provedor) devem ter cópia segura separada dos dumps do banco, pois sem eles a restauração da aplicação não conclui dentro do RTO desejado.

## 6. Lacunas remanescentes (pendentes antes de dados reais)

Os itens abaixo permanecem abertos e explicam por que a conclusão técnica local do E1 e este planejamento ainda não encerram a prontidão operacional da issue #1:

1. **Definição e confirmação do destino protegido externo**: escolher e confirmar com Cristian onde ficarão os backups diários criptografados para dados reais (fora do `work/recovery` local sem criptografia e fora do Render/Supabase).
2. **Ensaio hospedado em destino isolado**: demonstrar o procedimento de exportação e restauração contra uma instância/projeto isolado compatível com o Supabase hospedado (após autorização específica para cada ação externa).
3. **Estratégia prática para recuperação do Supabase Auth**: validar na prática o procedimento para recriar/reconvidar identidades e atualizar `app.access_profiles.user_id` em caso de perda do projeto Auth no plano Free, alinhado ao fluxo real de e-mail/SMTP do **E4 / B4**.
4. **Impacto operacional das limitações gratuitas no RPO/RTO**: medir em ambiente autorizado o efeito de pausa do Supabase Free (7 dias sem atividade) e do despertar/latência do Render Free sobre a rotina diária de cópia e sobre a meta de recuperação de até 1 dia útil.
