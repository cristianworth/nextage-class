# Checklist de Validação Real de Envio e Acesso (E4/B4)

Roteiro objetivo para executar e concluir a **issue #2** (`E4/B4 — Alinhar envio e concluir validações reais de acesso`), alinhado ao estado atual descrito no [README.md](../README.md), em [account-access.md](account-access.md) e em [hosting-options-3e.md](hosting-options-3e.md).

> **Contexto atual:** O acesso real da professora (ativação, definição de senha, entrada, saída e nova entrada) já foi confirmado por uso humano. Recuperação de senha e acesso real do aluno seguem pendentes. Aceite de envio pelo provedor e testes simulados locais não substituem recebimento e fluxo real concluídos.

---

## Pré-condições

1. **Projeto e ambiente corretos:** utilizar o projeto separado do Nextage Class no Supabase (região São Paulo), sem misturar com outros projetos (ex.: GachaManagement) e preservando a demo pública independente (porta `5173`).
2. **Política de acesso ativa:** confirmar que o cadastro público está desativado (`disable_signup=true`), o provedor de e-mail está habilitado e a confirmação de e-mail está mantida.
3. **Configuração somente no servidor:** manter `ConnectionStrings__NextageClass`, `Supabase__Url`, `Supabase__SecretKey` e `Supabase__InvitationRedirectUrl` exclusivamente no ambiente/arquivos privados do servidor (nunca em variáveis `VITE_*` ou no repositório).
4. **Autorização explícita por ação externa:** a existência deste roteiro não autoriza criar identidades, enviar convites/mensagens, configurar provedor/SMTP, contratar serviços, aplicar migrações hospedadas, usar dados reais ou publicar o piloto. Cada ação externa depende de autorização específica de Cristian.
5. **Preservação do que já funciona:** manter íntegros os fluxos já confirmados da professora e os dados de desenvolvimento separados dos testes automatizados.

---

## Roteiro objetivo de validação real

### 1. Conferência do estado atual (somente leitura)

- Conferir o projeto Supabase correto, confirmando `disable_signup=true`, provedor de e-mail habilitado e confirmação de e-mail ativa.
- Conferir as URLs de redirecionamento configuradas para ativação e recuperação no piloto.
- Antes de executar qualquer envio real, reconferir na documentação e na configuração vigentes do SMTP padrão do Supabase se continuam válidos o limite de duas mensagens por hora e a restrição a endereços autorizados da equipe do projeto.
- Registrar o estado observado sem alterar configurações durante esta etapa.

### 2. Alinhamento da solução de envio e destinatários

- Investigar opções viáveis de envio considerando a ausência de domínio próprio e as restrições do SMTP padrão, levantando limites e eventuais custos antes de propor qualquer contratação.
- Alinhar com Cristian a solução de envio escolhida.
- Alinhar identidade, remetente, destinatário de teste e autorização específica antes de criar qualquer conta, disparar convite ou enviar mensagem.

### 3. Configuração autorizada e recuperação real (professora)

- Após autorização por ação, aplicar a configuração de envio escolhida.
- Na tela de acesso do piloto, solicitar recuperação de senha para a conta autorizada da professora.
- Confirmar o recebimento real da mensagem na caixa de entrada, acessar o link de recuperação, definir nova senha (mínimo de 12 caracteres na interface), entrar, sair e entrar novamente.
- Confirmar que links inválidos orientam a solicitar nova recuperação e que a resposta da solicitação não expõe a existência do endereço.

### 4. Convite e acesso real do aluno

- Após autorização específica, cadastrar o aluno de validação pela conta da professora (`POST /api/students`) e enviar o convite (`POST /api/students/{id}/invitation`).
- Conferir que o estado do convite é registrado corretamente na API/interface (sem falso sucesso e sem reenvio automático em caso de `needs_review`).
- Confirmar o recebimento real do convite na caixa de entrada do destinatário autorizado.
- Concluir ativação pelo link de redirecionamento, definir senha, entrar na área do aluno, sair e entrar novamente.

### 5. Permissões, isolamento e limpeza de contexto

- Confirmar que `GET /api/session` retorna apenas `userId`, `displayName`, `role` e `studentId` do vínculo autorizado.
- Confirmar que a conta do aluno recebe `403` em rotas exclusivas de `teacher`, que contas sem perfil ativo no schema `app` recebem `403` e que requisições sem token ou com token inválido recebem `401`.
- Confirmar que sair ou trocar de conta descarta formulários e dados do contexto anterior e que a demo pública permanece inalterada.

---

## Evidências esperadas

Registrar os resultados em documento de verificação próprio (sem senhas, tokens, chaves, endereços de e-mail ou conteúdo privado de mensagens):

1. **Estado conferido do projeto:** confirmação de projeto correto, `disable_signup=true`, URLs de redirecionamento e limites de SMTP observados antes de mudanças.
2. **Decisão de envio alinhada:** opção escolhida com Cristian, premissas de domínio/remetente e eventuais custos verificados.
3. **Fluxos reais executados:** registro objetivo (data, cenário, resultado esperado vs. obtido) de recebimento de e-mail, recuperação de senha, ativação de aluno, entrada/saída e isolamento de permissões.
4. **Lacunas remanescentes:** qualquer ponto ainda não validado ou dependente de autorização futura, sem declarar B4 concluído antes dos resultados reais necessários.

---

## Critérios de conclusão da issue #2

- [ ] Projeto correto, cadastro público, redirecionamentos e restrições atuais de SMTP conferidos e estado observado registrado sem alterações nessa conferência.
- [ ] Solução de envio viável alinhada com Cristian, considerando ausência de domínio próprio e restrições do SMTP padrão, com opções e eventuais custos investigados antes de propor contratação.
- [ ] Identidade, destinatário e autorização específica alinhados antes de qualquer conta, convite ou mensagem.
- [ ] Após autorização por ação, envio configurado e recebimento, ativação, entrada/saída, permissões, recuperação e isolamento reais de professora/aluno verificados conforme aplicável, preservando os resultados já confirmados.
- [ ] Evidências e lacunas registradas sem senhas, tokens, endereços ou conteúdo de mensagens; B4 declarado concluído somente após os resultados reais necessários.
