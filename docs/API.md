# API — Financial Control

Base local: `http://localhost:3333`. Erros usam `{ "code", "message", "details?" }`. Rotas autenticadas exigem `Authorization: Bearer <token>`. IDs de usuário, categoria, lançamento e grupo de parcelas são inteiros sequenciais (`1`, `2`, `3`…).

Para explorar o contrato completo e executar requests localmente, abra a [Swagger UI](http://localhost:3333/api/docs). A spec JSON está em `http://localhost:3333/api/docs.json`; esta página permanece como resumo rápido.

| Método | Rota | Corpo/consulta | Retorno |
|---|---|---|---|
| POST | `/api/auth/register` | nome, sobrenome, email, telefone, senha, confirmação | usuário (201) |
| POST | `/api/auth/login` | `email`, `password` | `token`, usuário |
| GET | `/api/auth/me` | — | usuário |
| PATCH | `/api/users/me` | nome, sobrenome, telefone, senha opcional | usuário |
| GET | `/api/categories` | — | categorias seed |
| GET | `/api/transactions` | `month`, `year`, `categoryIds`, `type` (`INCOME` \| `EXPENSE` \| `INVESTMENT`), `scope=personal|family` opcionais | lançamentos |
| POST | `/api/transactions` | tipo, nome, `amount` em centavos, categoria, pagamento, data | lançamentos criados |
| GET/PATCH/DELETE | `/api/transactions/:id` | campos editáveis / — | lançamento / 204 |
| GET | `/api/dashboard/summary` | `month`, `year` | totais (`openingBalance`, `totalIncome`, `totalExpense`, `totalInvestment`, `balance`) e categorias |
| GET | `/api/credit-card/report` | `month`, `year` opcionais | fatura do mês: totais e listas `credit1x` / `installments` |
| GET | `/api/credit-card/open-invoice` | — | fatura em aberto (totais; não fecha) |
| POST | `/api/credit-card/invoices/close` | `{ "dueDate": "AAAA-MM-DD" }` | conta a pagar (201) |
| GET | `/api/payables` | `month`, `year` opcionais | contas a pagar do mês de vencimento |
| POST | `/api/payables/:id/pay` | `{ "paidAt": "AAAA-MM-DD" ou ISO 8601 }` | conta paga; cria despesa à vista no mesmo valor |
| GET | `/api/family` | — | `{ group }`, sendo `group: null` sem grupo ativo |
| POST | `/api/family/invites` | `email` | convite (201) e criação implícita do grupo |
| GET | `/api/family/invites/received` | — | convites pendentes recebidos (inclui `inviter: { firstName, lastName }`) |
| POST | `/api/family/invites/:id/accept` | — | grupo atualizado |
| POST | `/api/family/invites/:id/decline` | — | 204 |
| DELETE | `/api/family/members/:userId` | — | 204; somente owner |
| POST | `/api/family/leave` | — | 204; owner deve dissolver |
| POST | `/api/family/dissolve` | — | 204; somente owner |
| GET | `/api/notifications` | `unreadOnly` opcional | `{ notifications: { items, unreadCount } }` |
| POST | `/api/notifications/:id/read` | — | 204 |
| POST | `/api/notifications/read-all` | — | 204 |
| POST | `/api/integrations/telegram/link-token` | — | link temporário para conexão (201) |
| GET | `/api/integrations/telegram` | — | estado do vínculo Telegram |
| DELETE | `/api/integrations/telegram` | — | 204; revoga o vínculo e rascunhos pendentes |

Exemplo de criação à vista (`date` aceita `AAAA-MM-DD` ou ISO 8601 com horário; o frontend envia ISO com o horário da operação):

```json
{ "type": "EXPENSE", "name": "Mercado", "amount": 15000, "categoryId": 1, "paymentType": "CASH", "date": "2026-08-12T18:30:00.000Z" }
```

Com `AAAA-MM-DD` apenas, a API aplica o horário atual do servidor no dia informado.
Para crédito à vista (1x), use `paymentType: "CREDIT_1X"` — um único lançamento, sem grupo de parcelas. Compras `CREDIT_1X` e `INSTALLMENT` **não** entram em `totalExpense`, `openingBalance` nem no `balance`; elas só aparecem no cartão de crédito (relatório e fatura em aberto).

Para investir, use `"type": "INVESTMENT"`. Investimentos não entram em `totalExpense` nem no `balance` do dashboard.

`balance` do dashboard é `openingBalance + totalIncome − totalExpense`. `totalExpense` soma só despesas **à vista (`CASH`)**. `openingBalance` é o saldo encerrado do mês anterior (entradas − despesas à vista com `date` anterior ao início do período), positivo ou negativo.

Para parcelar, envie `paymentType: "INSTALLMENT"` e `installmentsCount`. A API distribui as parcelas mensalmente.

`GET /api/credit-card/report` devolve as compras `CREDIT_1X` e as parcelas `INSTALLMENT` agrupadas pelo mês de **vencimento da fatura**. Assim, uma compra feita em julho e vinculada a uma fatura que vence em setembro aparece no filtro de setembro. `CASH` não entra. Sem `month`/`year`, usa o mês da fatura em aberto: o mês seguinte ao vencimento da última fatura fechada; sem fechamento anterior, o mês atual. Na fatura em aberto e nos meses seguintes, as parcelas já cadastradas aparecem imediatamente projetadas pelo ciclo de fechamento (ou pelo mês calendário sem fechamento anterior), sem esperar a data da parcela chegar. Ao fechá-la, suas linhas passam a constar no mês do vencimento informado.

`GET /api/credit-card/open-invoice` soma os lançamentos em aberto do ciclo atual da fatura (mesma regra da fatura aberta em `/api/credit-card/report`, já incluindo parcelas previstas para o ciclo). A fatura **não** fecha sozinha: só `POST /api/credit-card/invoices/close` com `dueDate` cria a conta a pagar (snapshot) com o que tem `date` até o momento do fechamento. Sem linhas em aberto: `422 EMPTY_OPEN_INVOICE`.

`GET /api/payables` filtra pelo mês/ano do **vencimento**. Sem período, usa o mês atual. Não há `POST /api/payables` nesta versão.

`POST /api/payables/:id/pay` paga uma conta pendente. O corpo exige `paidAt`. A API cria um lançamento `EXPENSE` com `paymentType: "CASH"`, no valor da conta e na categoria **Outros**, e marca a conta como `PAID`. Como a despesa é à vista, ela entra em `totalExpense` e reduz o `balance`. Conta inexistente ou de outro usuário: `404 NOT_FOUND`. Conta já paga: `422 PAYABLE_ALREADY_PAID`.

Lançamento já vinculado a fatura fechada não pode ser excluído nem ter valor/pagamento alterados (`422 INVOICE_LOCKED`).

## Grupo familiar e notificações

O primeiro convite válido cria o grupo e torna quem convidou o único owner. O convidado precisa já ter cadastro e pode aceitar ou recusar em sua própria conta. Erros específicos incluem `USER_NOT_FOUND`, `CANNOT_INVITE_SELF`, `ALREADY_IN_FAMILY_GROUP`, `INVITE_ALREADY_PENDING` e `INVITE_NOT_PENDING`.

No relatório, `scope=personal` é o padrão e mantém a resposta legada. Com `scope=family`, somente membros ativos podem consultar os lançamentos ativos de todos os membros; cada item passa a incluir `member: { id, firstName, lastName }`. Sem grupo ativo, a API retorna `403 FAMILY_SCOPE_FORBIDDEN`.
