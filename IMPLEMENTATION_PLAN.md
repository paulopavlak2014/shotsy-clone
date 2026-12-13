# Plano de implementação — Shotsy 2.0

Este plano separa o que foi **entregue agora** do que exige **decisão de produto**.
Ele segue a ordem do briefing, mas marca explicitamente o ponto que não pode ser feito
sem risco de perda de dados.

## Status das fases

| Fase | Entrega | Status |
| --- | --- | --- |
| 1. Auditoria | `AUDIT_REPORT.md` com evidências e gravidade | ✅ concluída |
| 2. Bugs/inconsistências | correções 1.0.8–1.0.10 + admin fictício removido | ✅ nesta rodada |
| 3. Arquitetura/banco multiusuário | contas, `user_id`, isolamento no backend | ⏸ **decisão pendente** |
| 4. Segurança da infra existente | scrypt, hash de sessão, CSRF, CORS, rate limit, auditoria, headers | ✅ realizada |
| 5. Redesenho do frontend | sidebar, novo layout, dashboard ampliado | ⏳ não iniciada |
| 6. Novas funcionalidades | diário, calendário, compartilhamento, relatórios por período | ⏳ não iniciada |
| 7. Painel admin | sessões/auditoria reais; usuários dependem da fase 3 | 🟡 parcial |
| 8. Performance | índices locais já existentes; paginação de histórico | 🟡 parcial |
| 9. Testes | 24 testes (API + regras) + roteiro manual | ✅ nesta rodada |
| 10. Docs/produção | README, DEPLOY, CHANGELOG, AUDIT, plano | ✅ nesta rodada |

---

## Por que a fase 3 não foi implementada

O app é **local-first**: os dados de saúde vivem no SQLite do dispositivo e nunca chegam ao
servidor. “Multiusuário com isolamento no backend” pressupõe o contrário — que os dados
estejam no servidor, ligados a uma conta.

Implementar isso agora exigiria:

1. **Contas** (cadastro, login, recuperação, verificação de e-mail).
2. **Sincronização** dos dados locais para a nuvem, com resolução de conflitos
   (mesmo registro editado offline em dois aparelhos).
3. **Migração dos dados existentes** de cada instalação para a conta — upload silencioso
   de dados de saúde é inaceitável; precisaria de consentimento explícito.
4. **Banco novo** (PostgreSQL) com `user_id` em todas as tabelas e autorização em cada query.
5. **LGPD**: base legal, consentimento, retenção, exclusão, portabilidade e registro de
   operações — além de criptografia em repouso.
6. **Compatibilidade**: manter o app funcionando offline e não quebrar quem já usa.

Fazer isso “de uma vez”, sem aprovação, violaria a própria regra do projeto de não colocar
dados em risco. Por isso a fase ficou **bloqueada por decisão**, com o desenho abaixo pronto
para execução.

---

## Opções de arquitetura

### Opção A — Manter local-first (recomendada no curto prazo)
- Sem contas, sem nuvem; dados só no dispositivo.
- Ganhos desta rodada já aplicados: segurança do admin, integridade, testes, docs.
- Limitações: sem sincronização, sem multiusuário, sem analytics real.
- Risco de dados: **mínimo** (nada muda no armazenamento do usuário).

### Opção B — Contas + sincronização (Shotsy 2.0 completo)
- Backend PostgreSQL com `users` e `user_id` em todas as tabelas pessoais.
- Sessões de usuário com JWT curto + refresh revogável (ou cookie opaco).
- Sincronização opt-in: o usuário escolhe “ativar nuvem”; os dados locais são enviados
  **uma vez, com confirmação**, e o app passa a operar online-first com cache local.
- Isolamento garantido no backend: toda query filtra `user_id` extraído da sessão
  (nunca de parâmetro do cliente).
- Testes de isolamento: dois usuários, tentativa de ler/alterar recurso alheio → 404/403.

#### Schema proposto (resumo)

```sql
users            (id uuid pk, email citext unique, password_hash, created_at, status)
user_settings    (user_id fk, key, value, updated_at, pk(user_id,key))
user_medications (id uuid pk, user_id fk, medication_id fk, ...)
injections       (id uuid pk, user_id fk, user_medication_id fk, ...)
side_effects     (id uuid pk, user_id fk, user_medication_id fk, ...)
weight_entries   (id uuid pk, user_id fk, ...)
reminders        (id uuid pk, user_id fk, ...)
exports          (id uuid pk, user_id fk, ...)
audit_log        (id, user_id, action, at, ip, ua, detail)
```

- Índices compostos `(user_id, scheduled_at)`, `(user_id, measured_at)`.
- `ON DELETE CASCADE` a partir de `users` (exclusão de conta).
- Regra de ouro: nenhuma rota aceita `user_id` do corpo/URL; sempre da sessão.
- Admin **não** lê dados pessoais; acesso de suporte exigiria consentimento registrado
  (feature separada, com prazo e auditoria).

#### Migração segura (quando aprovada)

1. Criar PostgreSQL e as tabelas novas (sem tocar nos dados locais).
2. Lançar app com “criar conta” **opcional** e feature flag `cloud_sync=false`.
3. No app, tela “Ativar sincronização”: explica o que sobe, pede consentimento e mostra
   prévia dos registros; upload idempotente com IDs estáveis.
4. Marcar local como `synced_at`; conflitos por `updated_at` + versão.
5. Só então ligar leitura na nuvem para contas ativas; quem não ativar continua local.
6. Exportação/exclusão de conta no painel do usuário; retenção de 30 dias para exclusão.

Nada disso é feito sem aprovação explícita.

---

## Próximas fases (ordem sugerida)

1. **TLS no host** (Caddy/Nginx) e cookies `Secure` de fato.
2. **Redesign**: shell com sidebar no desktop, tabs no mobile, dashboard com período
   (7/30/90 dias), estados de carregamento/vazio padronizados.
3. **Diário e calendário** (100% local, sem backend): tabela `journal_entries`, tela por data,
   eventos no calendário, lembretes locais.
4. **Compartilhamento controlado**: começa local (gerar PDF resumido); compartilhamento online
   só depois de contas e criptografia.
5. **Multiusuário** conforme Opção B, com dupla aprovação e migração gradual.

## Critérios de aceite (fase 3)

- [ ] Dois usuários não conseguem ler/alterar dados um do outro (testes automatizados).
- [ ] Nenhuma rota aceita `user_id` do cliente.
- [ ] Upload dos dados locais só ocorre com consentimento e é idempotente.
- [ ] Exclusão de conta remove dados em cascata e é auditada.
- [ ] App continua funcionando offline.
