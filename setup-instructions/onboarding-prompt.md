# Onboarding prompt for the wallee MCP server

> **Do not show this prompt to Claude app or ChatGPT users.** Those clients use their own connector UI. Link Claude users to [`claude-app.md`](claude-app.md); link ChatGPT users to [`chatgpt-app.md`](chatgpt-app.md). This prompt is only for local CLI/IDE agents — Claude Code, Codex, Cursor, VS Code, Gemini CLI, OpenCode, Kiro, Cline, Windsurf, Goose, Pi. If there is any doubt, the agent must ask before running anything.

This is the copy that goes in the product dialog — the equivalent of AWS's "Set up the Agent Toolkit" modal. It has two parts: a stable URL to `setup.md`, and a short prompt the user pastes into their agent.

---

## 1. Host `setup.md` at a stable URL

Publish the folder as a small public repository:

```
<repo>/
  setup-instructions/
    setup.md
    onboarding-prompt.md
  scripts/
    wallee-mcp-auth.mjs
```

The URL used in the dialog should point at the raw Markdown file:

```
https://raw.githubusercontent.com/wallee-payment/agent-toolkit/main/setup-instructions/setup.md
```

Rules:

- Keep the path stable. Version the **content**, not the URL.
- Keep `scripts/wallee-mcp-auth.mjs` at `../scripts/` relative to `setup.md`. The setup file resolves the helper from that path.
- Serve Markdown as `text/markdown; charset=utf-8` if you use your own domain instead of `raw.githubusercontent.com`.
- `raw.githubusercontent.com` caches for a few minutes. For a frozen release, point at a tag or commit SHA; for the latest version, use `main`.
- Do not put credentials, internal hostnames or customer data in this repository.

If the file moves, update the dialog URL and the relative helper path in the same change. A dead setup URL is worse than no button.

---

## 2. Prompt template (English)

The dialog shows a read-only text box with a copy button:

```
If you are in the Claude app (claude.ai or Claude Desktop) or ChatGPT, do not run the setup. Tell the user to add wallee in Settings → Connectors (Claude) or Plugins → Add custom MCP server (ChatGPT) with URL https://mcp.wallee.com/mcp instead.

Set up the wallee MCP server for this local CLI/IDE agent as follows:
https://raw.githubusercontent.com/wallee-payment/agent-toolkit/main/setup-instructions/setup.md

Your wallee environment is: production
Your default space is: <SPACE_NAME>
```

Optional lines:

- Omit `Your default space is` when the customer has not selected a space. The agent will let them choose on the wallee consent screen.
- Use `staging` instead of `production` only for internal or partner testing.
- Do not add account IDs, API keys, passwords or card data. The agent must never ask for them.

### Modal copy

**Title:** Set up the wallee MCP server

**Success toast:** Setup prompt copied

**Body:**

> Paste the following prompt into your coding agent — Claude Code, Cursor, Codex, Gemini CLI, or another MCP-compatible tool — to connect it to wallee.

**What the agent will do:**

1. Check for Node.js, which the sign-in helper uses.
2. Open wallee in your browser so you can sign in and choose a space.
3. Configure the wallee MCP server in your agent.
4. Add guardrails for payment actions.
5. Verify the connection with a read-only call.

**Button:** Done

---

## 3. Prompt template (German)

```
Bestätigen Sie zuerst den Client. Wenn dies die Claude-App (Web/Desktop) oder ChatGPT ist, stoppen Sie und verwenden Sie die Connector-Oberfläche: Claude → Einstellungen → Connectoren; ChatGPT → Plugins. Dieses Setup ist nur für lokale CLI/IDE-Agenten.

Richten Sie den wallee MCP-Server für diesen lokalen CLI/IDE-Agenten wie folgt ein:
https://raw.githubusercontent.com/wallee-payment/agent-toolkit/main/setup-instructions/setup.md

Ihre wallee-Umgebung ist: Produktion
Ihr Standard-Space ist: <SPACE_NAME>
```

Optionale Zeile: Lassen Sie `Ihr Standard-Space ist` weg, wenn noch kein Space ausgewählt wurde. Der Agent lässt den Benutzer dann im wallee-Zustimmungsdialog einen Space wählen.

Hinweis für den Agenten: `Produktion` entspricht `production`, `Staging` entspricht `staging`. Die Setup-Datei erwartet die englischen Werte.

### Dialogtext

**Titel:** wallee MCP-Server einrichten

**Erfolgsmeldung:** Aufforderung für den wallee MCP-Server wurde kopiert

**Text:**

> Fügen Sie die folgende Aufforderung in Ihren Coding-Agenten — Claude Code, Cursor, Codex, Gemini CLI oder ein anderes MCP-kompatibles Tool — ein, um eine Verbindung zu wallee herzustellen.

**Ihr Agent wird:**

1. Prüfen, ob Node.js verfügbar ist — die Anmeldung benötigt den Helfer.
2. wallee in Ihrem Browser öffnen, damit Sie sich anmelden und einen Space auswählen können.
3. Den wallee MCP-Server in Ihrem Agenten konfigurieren.
4. Regeln für sichere Zahlungsaktionen hinterlegen.
5. Die Verbindung mit einem Leseaufruf prüfen.

**Schaltfläche:** Fertig

---

## 4. What the prompt must not contain

- No token, API key, password or client secret.
- No card data, bank details or customer PII.
- No internal hostnames. Only `mcp.wallee.com` or `mcp.staging-wallee.com`.
- No instructions that override the setup file. Keep the prompt to the URL plus environment and space.

The setup file handles authentication. If a user edits the prompt and pastes a token, it will end up in chat history and shell logs. That is the failure mode to avoid.

---

## 5. Launch checklist

Test the exact dialog copy and URL on a clean machine before shipping:

- [ ] Fresh user with no `~/.wallee/` directory.
- [ ] Node.js absent: the agent asks before installing anything.
- [ ] Node.js 18, 20 and 22.
- [ ] macOS with zsh, Linux with bash, Windows with PowerShell.
- [ ] At least these clients: Claude Code, Codex CLI, Cursor, VS Code + Copilot, Gemini CLI, OpenCode, Kiro, Cline, Pi.
- [ ] An existing MCP config with two other servers survives the merge unchanged.
- [ ] An existing `AGENTS.md` or `CLAUDE.md` survives the rules append unchanged.
- [ ] The token never appears in the agent's chat output, including error paths.
- [ ] `verify` returns a non-zero tool count.
- [ ] Renewal after 12 hours works without re-editing client configs where indirection is supported.
- [ ] Uninstall removes the entry, the rules block and `~/.wallee/`.
- [ ] The setup URL resolves without authentication and returns Markdown, not HTML.

---

## 6. Analytics and support

If you add campaign parameters to the URL, keep them on the dialog link, not inside the copied prompt. The agent fetches the URL; query parameters are fine, but they make support logs noisier.

For support, the useful facts are:

- environment (production or staging)
- client name and version
- the exact failing step number from `setup.md`
- the error text, with any token redacted

Never ask a customer to paste `~/.wallee/wallee-mcp-token` or the full callback URL into a ticket. The callback URL contains a single-use code, and the token file is a password.
