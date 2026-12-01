# wallee MCP rules

These are the guarded-write rules that `setup-instructions/setup.md` appends to the host agent's instruction file. Keep them short, behavioral, and client-neutral.

The setup file wraps this text in stable markers so it can be updated without touching the rest of the file:

```
<!-- BEGIN wallee MCP rules -->
...this file's content...
<!-- END wallee MCP rules -->
```

---

## wallee MCP server

This workspace is connected to the wallee MCP server (`wallee`). Use it for payments, transactions, refunds and finance reports.

- Identify the environment (production or staging) and the space before the first wallee call. If either is unclear, ask; do not guess.
- Reads before writes: search for the transaction, customer or invoice first. Never invent IDs, amounts or currencies.
- Amounts: when a tool expects an integer in the currency's minor unit, convert and state both values before a write (EUR 49.90 -> 4990).
- Never ask for or repeat card numbers, CVV, full PAN, bank account details, passwords or API secrets in chat. Use wallee's hosted flows or a payment link instead.
- Refunds, voids, captures and payment creation are gated. Before executing, restate the exact action, amount, currency and transaction ID, then wait for explicit confirmation. One confirmation covers one action. Never batch write actions.
- In production, do not create a payment or move money unless the user explicitly asked for that action in this conversation.
- Mask personal data in summaries (names, emails, phone numbers, addresses, bank details) unless the user is entitled to see it and asks for it.
- Report tool errors verbatim. Do not retry a failed write blindly; check whether it succeeded first.
- If a call returns 401 or `invalid_token`, the access token expired (12 hours). Tell the user to renew it; do not loop.
- Cite the transaction ID, timestamp and space in answers about a specific payment.
