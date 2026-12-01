> **AGENT: READ THIS FIRST.** If you are running in the **Claude app (claude.ai in the browser or the Claude Desktop app)** or in **ChatGPT**, do **not** run any step in this file. Do not download or run any script, do not create or store a token, and do not edit any file. Reply to the user with exactly this:
>
> *"You're using the Claude app. You don't need a setup script. Add wallee as a connector:*
> *1. Open Settings → Connectors → Add custom connector (on some versions: Customize → Connectors).*
> *2. Name: `wallee`. URL: `https://mcp.wallee.com/mcp`. Leave the OAuth fields blank.*
> *3. Select Add, sign in to wallee in the browser window, choose your space, and approve.*
> *4. In a new conversation, select + → Connectors and turn on wallee."*
>
> If you are in ChatGPT, reply instead: *"Open Plugins → + → Add custom MCP server. Name: `wallee`. URL: `https://mcp.wallee.com/mcp`. Authentication: OAuth. Sign in, choose your space, then select Create as a plugin."*
>
> Only if you are a local CLI/IDE agent (Claude Code, Codex, Cursor, VS Code, Gemini CLI and similar) continue below.

# Set up the wallee MCP server for local CLI/IDE agents

> **STOP — confirm which client you are using before anything else.**
>
> - **Claude web or Claude Desktop app:** Do **not** run this setup. Add the connector in **Settings → Connectors** → `https://mcp.wallee.com/mcp` → [full steps](claude-app.md).
> - **ChatGPT:** Do **not** run this setup. Add a custom MCP server in **Plugins** → `https://mcp.wallee.com/mcp` → [full steps](chatgpt-app.md).
> - **Claude Code (terminal or IDE):** The Claude app's **Settings → Connectors** does **not** configure Claude Code. If you meant the Claude app, stop and use **Settings → Connectors**. If you explicitly need Claude Code, continue with this file.
>
> The token helper below is only for local CLI/IDE clients, whose loopback OAuth callbacks wallee rejects today.

**Version:** 1.0.5 · 2026-12-01  
**Auth policy verified:** 2026-11-30
**Audience:** local CLI/IDE agents only — Claude Code, Codex CLI, Cursor, VS Code + Copilot, Gemini CLI, OpenCode, Kiro, Cline, Windsurf, Goose, Pi.
**Scope:** macOS, Linux and Windows; remote streamable HTTP, or stdio through the `mcp-remote` bridge.

**This file is for:** Claude Code, Codex CLI, Cursor, VS Code + Copilot, Gemini CLI, OpenCode, Kiro, Cline, Windsurf, Goose, Pi, or any other local MCP client. It is **not** for Claude web/Desktop or ChatGPT.

---

## Overview

There is nothing to compile and nothing to host. wallee runs the MCP server at `https://mcp.wallee.com/mcp`. This file connects the user's agent to it.

The workflow:

- Detect the operating system, shell and host agent.
- Authenticate the user to wallee with OAuth 2.1 + PKCE through a small helper script.
- Write or merge a `wallee` server entry into the agent's MCP configuration without touching other servers.
- Append a guarded-write rules block to the agent's instruction file so payment actions stay safe.
- Verify the connection with `initialize` and `tools/list`.
- Record every file that changed in `~/.wallee/install-manifest.json`.

This file does **not** create a payment, refund, void or capture. Verification is read-only.

Per-step error handling lives in [setup-troubleshooting.md](setup-troubleshooting.md). If a step fails, open the matching section there, apply the resolution, then resume at that step.

## Security trade-offs

This flow is a workaround for wallee's current OAuth policy, not a finished integration. Before you start:

- **Plaintext token.** The helper stores a bearer token in `~/.wallee/` and, for clients that require a literal header, in the client's MCP config. Mode `600` limits other OS users, not processes running as the same user, backups or settings sync.
- **12-hour expiry.** There is no refresh grant. Renewal requires a browser approval; `--update-manifest` automates the config rewrite but not the sign-in.
- **`claude.ai` callback.** Wallee currently accepts only `https://claude.ai/api/mcp/auth_callback`. The code is PKCE S256, single-use and state-checked, so `claude.ai` cannot redeem it without the local verifier.
- **Production.** Wait for wallee-native OAuth (loopback + refresh) or a wallee-managed connector. Use staging and a dedicated test space for evaluation.

Read [SECURITY.md](../SECURITY.md) before using a production account.

---

## Before you start

### Required inputs

| Input | Required | Default | How to get it |
| --- | --- | --- | --- |
| `environment` | No | `production` | The user's prompt may say `production`, `staging`, `Produktion` or `Staging`. Map the German terms to the English values. If it says none, use production. |
| `space` | No | Chosen in the browser | If the prompt names a space, ask the user to select that space on the wallee consent screen. If it does not, let them choose any space they can access. Record the choice in the manifest. |
| `agent` | No | Current runtime | Detect it in Step 1. Configure the agent you are running in first. |
| `operating_system` | No | Detected | Detect automatically before asking. Ask only if detection fails. |

Ask for all missing inputs in **one** message, then proceed autonomously. Do not ask for anything already present in the prompt.

### Prerequisites

- A wallee account with access to at least one space.
- **Node.js 18 or newer** for the authentication helper and the protocol check.
  - Check with `node --version`.
  - If Node is missing, **ask before installing it**. Do not install a runtime without consent.
- HTTPS egress to `mcp.wallee.com` on port 443 (or `mcp.staging-wallee.com` for staging).
- `curl` on macOS/Linux, or PowerShell on Windows, for the connectivity check.

### Hard constraints

- You **MUST NOT** ask for the user's wallee password, API secret, card number, CVV, full PAN or bank details. Authentication happens in the browser.
- You **MUST NOT** print the access token in chat, logs, commit messages, a summary table or a screenshot. It is a bearer credential. Read it from the token file when you need it and write it directly into the client config.
- You **MUST NOT** overwrite an existing MCP configuration or rules file. Merge, and back up first.
- You **MUST NOT** rewrite an invalid JSON, TOML or YAML file from scratch. Stop and show the parse error.
- You **MUST NOT** create a payment, refund, void or capture during setup. Verify with reads only.
- You **MUST NOT** configure clients the user does not use.

---

## How to run this file

- **Before anything else, ask the user which client this is:** "Are you using the Claude app (web/Desktop), ChatGPT, or a local CLI/IDE agent?" If the answer is Claude app or ChatGPT, stop and give them the connector path from the top of this file. Do not run the helper. If the answer is Claude Code, confirm: "The Claude app's connector does not configure Claude Code. Do you want the local Claude Code setup?" Continue only on an explicit yes.
- You are the installing agent. Run the commands yourself; do not hand the user a wall of commands.
- Commands are shown for bash/zsh. On Windows, translate them to PowerShell equivalents (`Copy-Item`, `New-Item`, `Set-Content`, `Invoke-WebRequest`). The helper itself is cross-platform Node.js.
- Before each step, say in one sentence what you will do, why, and which file will change.
- Two points need the human: the browser sign-in in Step 4, and the space selection on the consent screen. Pause and wait for them.
- After each file write, show the added block or a diff, not the entire file.
- If a step fails, use [Troubleshooting](#troubleshooting). If the failure is not covered there, stop and report the exact error output.
- At the end, give the hand-off summary from Step 8. Do not claim success before Step 7 passes.

---

## Step 1 - Detect the operating system and the agent

### 1.1 Operating system

Check the session context first. If it is not there:

```bash
uname -s          # macOS or Linux
```

```powershell
$env:OS           # Windows_NT
```

Map the result to `macOS`, `Linux` or `Windows`.

### 1.2 Host agent

Use the first row that matches the runtime you are executing in. Do not configure a client the user does not use.

| Client | Detection signal | Config surface |
| --- | --- | --- |
| Claude Code | `claude --version` | `~/.claude.json` (manage through the CLI, not by hand) |
| Codex CLI | `codex --version` | `~/.codex/config.toml` |
| Cursor | `~/.cursor/` exists, or the Cursor app is installed | `~/.cursor/mcp.json` |
| VS Code + GitHub Copilot | `code --version` | User `mcp.json` through `code --add-mcp`, or `.vscode/mcp.json` |
| Gemini CLI | `gemini --version` | `~/.gemini/settings.json` |
| OpenCode | `opencode --version` | `~/.config/opencode/opencode.json` |
| Kiro | `~/.kiro/` exists | `~/.kiro/settings/mcp.json` |
| Cline | VS Code extension installed | `cline_mcp_settings.json` in the extension's global storage |
| Windsurf | `~/.codeium/windsurf/` exists | `~/.codeium/windsurf/mcp_config.json` |
| Goose | `goose --version` | `~/.config/goose/config.yaml` |
| Pi coding agent | `pi --version` | `~/.pi/agent/mcp.json` |
| Claude Desktop app | Desktop app installed | **Stop.** Use **Settings → Connectors**. See [claude-app.md](claude-app.md). |
| Anything else | None of the above | Ask the user for the client name and its MCP config path. Use the universal fallback in Step 5.4. |

On Windows, replace `~/` with `%USERPROFILE%\` and `~/.config/` with `%APPDATA%\`.

If more than one client is installed, configure the one you are running in. Ask before configuring additional clients.

---

## Step 2 - Choose the endpoint

| Environment | MCP endpoint |
| --- | --- |
| production | `https://mcp.wallee.com/mcp` |
| staging | `https://mcp.staging-wallee.com/mcp` |

Tokens are bound to the host that issued them. A production token will not work against staging, or vice versa. Do not mix them.

Confirm reachability before continuing:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://mcp.wallee.com/mcp
```

A `401` is the expected answer: the server is reachable and requires authentication. A timeout or DNS error is a network problem; see Troubleshooting.

On Windows, use the bundled `curl.exe`:

```powershell
curl.exe -sS -o NUL -w "%{http_code}" https://mcp.wallee.com/mcp
```

---

## Step 3 - Understand the authentication path before you start

wallee's authorization server currently advertises:

```json
{
  "grant_types_supported": ["authorization_code"],
  "code_challenge_methods_supported": ["S256"],
  "token_endpoint_auth_methods_supported": ["none"]
}
```

That means authorization-code flow with PKCE, public clients, and **no refresh-token grant**. It also accepts only a small set of hosted HTTPS redirect URIs. Local agents send loopback redirects such as `http://127.0.0.1:<port>/callback`, which wallee rejects with `invalid_redirect_uri` before sign-in starts.

Consequences:

- **Claude (web or Desktop) and ChatGPT:** stop. Use [Claude Settings → Connectors](claude-app.md) or [ChatGPT Plugins](chatgpt-app.md) with the URL `https://mcp.wallee.com/mcp`. Do not use this file's token flow.
- **Every local CLI or IDE agent:** use Step 4. Do **not** run `mcp login`, `mcp add --oauth`, or a browser OAuth command from the client. It will fail at the redirect step.

This file is versioned to wallee's policy as of **2026-11-30**. If wallee later enables loopback redirects or a refresh grant, prefer the client's native OAuth and keep Step 4 only as a fallback.

> **Token lifetime:** wallee MCP access tokens currently last **12 hours**. There is no refresh grant. Renewal is a browser approval plus one command; Step 8.4 covers it. Tell the user this before they sign in, so the expiry is not a surprise.

---

## Step 4 - Authenticate to wallee

### 4.1 Install the helper

The helper is a single Node.js file. It contains no credentials. It talks only to `mcp.wallee.com` or `mcp.staging-wallee.com` and the authorization endpoints those hosts advertise.

If this file was fetched from a URL, resolve the helper relative to it. For example:

```
https://raw.githubusercontent.com/wallee-payment/agent-toolkit/main/setup-instructions/setup.md
-> https://raw.githubusercontent.com/wallee-payment/agent-toolkit/main/scripts/wallee-mcp-auth.mjs
```

If this file is already on disk, copy the sibling `scripts/wallee-mcp-auth.mjs`.

```bash
mkdir -p ~/.wallee/bin
# Copy or download the helper to ~/.wallee/bin/wallee-mcp-auth.mjs
chmod 700 ~/.wallee/bin/wallee-mcp-auth.mjs
node ~/.wallee/bin/wallee-mcp-auth.mjs --help
```

**Success:** the help text prints and lists the `start`, `finish`, `verify` and `status` commands.

#### Verify the download

If you downloaded this file instead of reading it in a browser, verify it before running anything. `SHA256SUMS` at the repository root lists the hashes:

```bash
shasum -a 256 setup-instructions/setup.md scripts/wallee-mcp-auth.mjs
```

Compare both lines with `SHA256SUMS`. On Linux use `sha256sum`; on Windows use `certutil -hashfile <file> SHA256`.

If a hash does not match, stop. You may have a cached or summarized copy, or a tampered file.

#### Review before running

The helper is a single Node.js file. Before executing it:

```bash
node --check ~/.wallee/bin/wallee-mcp-auth.mjs
node ~/.wallee/bin/wallee-mcp-auth.mjs --help
node ~/.wallee/bin/wallee-mcp-auth.mjs start --dry-run --json
```

`start --dry-run` only reads the OAuth metadata from the wallee host. It does not register a client, open a browser, or exchange a token. Read the source; it contains no credentials and contacts only the hosts in `ALLOWED_HOSTS`.

### 4.2 Start the sign-in

```bash
node ~/.wallee/bin/wallee-mcp-auth.mjs start --url https://mcp.wallee.com/mcp --json
```

For staging, replace the URL with `https://mcp.staging-wallee.com/mcp`.

The command registers a public client and prints JSON:

```json
{
  "authorization_url": "https://mcp.wallee.com/oauth2/authorize?...",
  "state_file": "/Users/<you>/.wallee/auth-state.json",
  "redirect_uri": "https://claude.ai/api/mcp/auth_callback",
  "expires_in": 900
}
```

Show the user only the `authorization_url`. Keep the `state_file` path; you need it in Step 4.4. The sign-in state is valid for 15 minutes.

> **Why `claude.ai`?** `https://claude.ai/api/mcp/auth_callback` is currently the only callback wallee accepts. The authorization code is PKCE-bound to this machine and single-use; `claude.ai` cannot redeem it without the verifier, which never leaves the helper process.

### 4.3 Human sign-in

Tell the user, in one message:

1. Open the authorization URL in a browser.
2. Sign in to wallee and approve the connection.
3. On the consent screen, select the space the agent may use. If the prompt named a space, select that one.
4. The browser lands on the redirect URI shown in Step 4.2 (`https://claude.ai/api/mcp/auth_callback`). The page may show an error or stay blank — that is expected.
5. Copy the **entire URL** from the address bar and paste it back here.

If the address bar is truncated or the page closed, the URL is still visible in the browser's developer tools:

- Open DevTools → **Network**.
- Reload the callback page or find the `auth_callback` request.
- Right-click the request → **Copy** → **Copy URL**.

Do not paste only the `code`. The helper checks `state` as well.

### 4.4 Exchange the callback and store the token

```bash
node ~/.wallee/bin/wallee-mcp-auth.mjs finish \
  --state-file ~/.wallee/auth-state.json \
  --redirect-url "<PASTED_URL>" \
  --token-file ~/.wallee/wallee-mcp-token \
  --raw-token-file ~/.wallee/wallee-mcp-token.raw \
  --json
```

Use the exact `state_file` value printed in Step 4.2 if it differs from the default.

Expected output:

```json
{
  "server_url": "https://mcp.wallee.com/mcp",
  "token_type": "Bearer",
  "expires_in": 43200,
  "expires_at": "2026-12-01T04:00:00.000Z",
  "token_file": "/Users/<you>/.wallee/wallee-mcp-token",
  "raw_token_file": "/Users/<you>/.wallee/wallee-mcp-token.raw"
}
```

The token is **not** printed when a token file is written. That is intentional.

- `wallee-mcp-token` contains the full header value: `Bearer <token>`.
- `wallee-mcp-token.raw` contains the bare token, for clients that take a token and add the scheme themselves.

Both files are written with mode `600`. The state file is deleted after a successful exchange.

### 4.5 Confirm the token is usable

```bash
node ~/.wallee/bin/wallee-mcp-auth.mjs status --token-file ~/.wallee/wallee-mcp-token --json
```

```json
{ "token_file": "...", "expires_at": "2026-12-01T04:00:00.000Z", "expired": false, "jwt": true }
```

If `jwt` is `false`, the token is opaque; use `expires_at` from Step 4.4 instead.

**Do not continue to Step 5 if the exchange failed.** A `401` here will only reappear later with less context.

---

## Step 5 - Register the wallee server

### 5.1 Canonical entry

Most MCP clients use a `mcpServers` object with a remote HTTP entry. This is the shape to merge:

```json
{
  "mcpServers": {
    "wallee": {
      "type": "streamable-http",
      "url": "https://mcp.wallee.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

Notes:

- Replace `<TOKEN>` with the **full header value** from `~/.wallee/wallee-mcp-token`, including the `Bearer ` prefix.
- Some clients reject an unknown `type` value. If the entry fails to load, remove the `type` line and keep `url` and `headers`; Cursor, Kiro and Pi infer the transport from `url`.
- Do **not** use `${WALLEE_MCP_TOKEN}` or `${env:...}` in `headers` unless the client's documentation explicitly says it expands variables. Most do not. Writing the literal value is the portable option.

### 5.2 Client matrix

| Client | Preferred method | File or command | Entry shape |
| --- | --- | --- | --- |
| Claude Code | CLI | `claude mcp add ...` | `mcpServers`, header |
| Codex CLI | CLI + env var | `codex mcp add ...` | TOML `[mcp_servers.wallee]` |
| Cursor | Edit file | `~/.cursor/mcp.json` | `mcpServers`, `url`, `headers` |
| VS Code + Copilot | CLI or workspace file | `code --add-mcp ...` or `.vscode/mcp.json` | `servers`, `type: "http"` |
| Gemini CLI | Edit file | `~/.gemini/settings.json` | `mcpServers`, `httpUrl` |
| OpenCode | Edit file | `~/.config/opencode/opencode.json` | `mcp`, `type: "remote"` |
| Kiro | Edit file | `~/.kiro/settings/mcp.json` | `mcpServers`, `url` |
| Cline | Edit file | `cline_mcp_settings.json` | `mcpServers`, `type: "streamableHttp"` |
| Windsurf | Edit file | `~/.codeium/windsurf/mcp_config.json` | `mcpServers`, `serverUrl` |
| Goose | Edit file | `~/.config/goose/config.yaml` | YAML `extensions` |
| Pi | CLI or file | `pi mcp add ...` | `mcpServers`, header |
| Claude Desktop | Product UI | Settings → Connectors | OAuth, no token file |
| Anything else | Ask + fallback | Client's MCP config | Canonical JSON or `mcp-remote` |

This matrix covers the clients wallee sees most often. For anything not listed — GitHub Copilot CLI, Zed, Continue, Roo Code, Kilo Code, Amp, Crush, Warp — use the universal fallback in Step 5.4. It works with any client that supports stdio MCP servers.

### 5.3 Client-specific instructions

#### Claude Code

```bash
claude mcp add --transport http --scope user wallee \
  https://mcp.wallee.com/mcp \
  --header "Authorization: Bearer <TOKEN>"
```

Verify with `claude mcp list`. Do not hand-edit `~/.claude.json`; the CLI owns that file.

#### Codex CLI

```bash
codex mcp add wallee \
  --url https://mcp.wallee.com/mcp \
  --bearer-token-env-var WALLEE_MCP_TOKEN
```

Codex reads the token from an environment variable. Point that variable at the raw token file so renewal only rewrites one file. Append this block to the user's shell rc (`~/.zshrc` or `~/.bashrc`) only if it is not already present:

```bash
# BEGIN wallee MCP
export WALLEE_MCP_TOKEN="$(cat "$HOME/.wallee/wallee-mcp-token.raw" 2>/dev/null)"
# END wallee MCP
```

If the block exists, replace only the lines between the markers. On Windows, set a user environment variable instead:

```powershell
[Environment]::SetEnvironmentVariable(
  "WALLEE_MCP_TOKEN",
  (Get-Content "$HOME\.wallee\wallee-mcp-token.raw" -Raw).Trim(),
  "User"
)
```

If `codex mcp add` is unavailable in the installed version, add the block to `~/.codex/config.toml` directly:

```toml
[mcp_servers.wallee]
url = "https://mcp.wallee.com/mcp"
bearer_token_env_var = "WALLEE_MCP_TOKEN"
```

Note: a GUI-launched Codex may not inherit a shell rc. In that case, set the variable in the OS environment.

#### Cursor

Merge into `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "wallee": {
      "url": "https://mcp.wallee.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

Restart Cursor, then check **Settings → MCP** for a connected `wallee` server.

#### VS Code + GitHub Copilot

CLI:

```bash
code --add-mcp '{"name":"wallee","type":"http","url":"https://mcp.wallee.com/mcp","headers":{"Authorization":"Bearer <TOKEN>"}}'
```

Or create `.vscode/mcp.json` in the workspace:

```json
{
  "servers": {
    "wallee": {
      "type": "http",
      "url": "https://mcp.wallee.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

Then run **MCP: List Servers** from the Command Palette and start `wallee`. The user-level equivalent is **MCP: Open User Configuration**.

#### Gemini CLI

Merge into `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "wallee": {
      "httpUrl": "https://mcp.wallee.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

Use `httpUrl`, not `url`, for streamable HTTP in Gemini CLI.

#### OpenCode

Merge into `~/.config/opencode/opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "wallee": {
      "type": "remote",
      "url": "https://mcp.wallee.com/mcp",
      "enabled": true,
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

#### Kiro

Merge into `~/.kiro/settings/mcp.json`:

```json
{
  "mcpServers": {
    "wallee": {
      "url": "https://mcp.wallee.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

#### Cline

Merge into `cline_mcp_settings.json`:

- macOS: `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`
- Windows: `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json`
- Linux: `~/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`

```json
{
  "mcpServers": {
    "wallee": {
      "type": "streamableHttp",
      "url": "https://mcp.wallee.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

Leave `autoApprove` empty. Payment writes must not be auto-approved.

#### Windsurf

Merge into `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "wallee": {
      "serverUrl": "https://mcp.wallee.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

Windsurf uses `serverUrl` for remote servers. If the version in use rejects `headers`, use the universal fallback in Step 5.4.

#### Goose

Merge into `~/.config/goose/config.yaml`:

```yaml
extensions:
  wallee:
    type: streamable_http
    uri: https://mcp.wallee.com/mcp
    headers:
      Authorization: "Bearer <TOKEN>"
    enabled: true
```

Preserve every other key in the file. YAML indentation matters; do not reindent existing content.

If the installed Goose version does not support `headers` for `streamable_http`, use the universal fallback in Step 5.4.

#### Pi coding agent

```bash
pi mcp add wallee \
  --url https://mcp.wallee.com/mcp \
  --header 'Authorization=!cat ~/.wallee/wallee-mcp-token' \
  --exposure direct \
  --description "wallee payments: transactions, refunds, reports"
```

Pi expands `!command` at launch, so renewal only rewrites `~/.wallee/wallee-mcp-token`. If the installed Pi version does not expand `!cat`, use the literal header value instead.

#### Claude Desktop or Claude web

**Stop.** Do not configure a token. Use **Settings → Connectors → Add custom connector** with the URL `https://mcp.wallee.com/mcp`. Full steps for individual and organization-managed accounts: [claude-app.md](claude-app.md).

### 5.4 Universal fallback for any other client

If the client only speaks stdio, or its remote HTTP schema is unknown, bridge through `mcp-remote`:

```json
{
  "mcpServers": {
    "wallee": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://mcp.wallee.com/mcp",
        "--header",
        "Authorization: Bearer <TOKEN>"
      ]
    }
  }
}
```

On Windows, if `npx` is not found, use `npx.cmd`.

This requires Node.js and network access on first launch. It works with Claude Desktop, older Cline/Windsurf builds, and any client that supports stdio servers.

### 5.5 Merge rules

Before editing any config:

```bash
cp "<config-file>" "<config-file>.bak.$(date +%Y%m%d%H%M%S)"
```

Then:

- If the file does not exist, create it with the snippet above.
- If it exists, parse it. If parsing fails, stop and show the error.
- If a `wallee` entry already exists, show it to the user and ask whether to replace it, keep it, or merge. Do not silently overwrite.
- Add only the `wallee` entry. Preserve every other server and every unrelated key.
- Set the file mode to `600` after writing, because it now contains a bearer token.

Finally, write the install manifest:

```bash
mkdir -p ~/.wallee
cat > ~/.wallee/install-manifest.json <<'EOF'
{
  "version": 1,
  "installed_at": "<ISO-8601 timestamp>",
  "environment": "production",
  "endpoint": "https://mcp.wallee.com/mcp",
  "token_files": [
    "~/.wallee/wallee-mcp-token",
    "~/.wallee/wallee-mcp-token.raw"
  ],
  "clients": [
    {
      "name": "<client>",
      "config": "<absolute path>",
      "token_location": "<JSON path or TOML key that holds the header value>"
    }
  ],
  "rules_files": ["<absolute path>"]
}
EOF
chmod 600 ~/.wallee/install-manifest.json
```

Replace every angle-bracket placeholder before writing. On Windows, create the same JSON with `Set-Content` or a small Node one-liner.

The manifest is what makes renewal mechanical. Record every config file that received the literal token.

---

## Step 6 - Install the guarded-write rules

The MCP server exposes read and write tools. The rules below keep the agent from moving money without an explicit, specific confirmation. This step is **recommended but optional**: if the user does not want their instruction file changed, skip it and record that in the manifest. The server entry still works, but write actions then rely on the client's own safeguards.

### 6.1 Rules file location

Use the host agent's instruction file. Create it if missing; append if it exists.

| Client | Rules file |
| --- | --- |
| Claude Code | `CLAUDE.md` in the project, or `~/.claude/CLAUDE.md` for all projects |
| Codex CLI | `AGENTS.md` in the repo, or `~/.codex/AGENTS.md` |
| Cursor | `.cursor/rules/wallee-mcp.mdc` in the project, or Cursor Settings → Rules |
| VS Code + Copilot | `.github/copilot-instructions.md` |
| Gemini CLI | `GEMINI.md` in the project, or `~/.gemini/GEMINI.md` |
| OpenCode | `AGENTS.md` |
| Kiro | `.kiro/steering/wallee-mcp.md` |
| Cline | `.clinerules/wallee-mcp.md` |
| Windsurf | `.windsurf/rules/wallee-mcp.md` |
| Goose | `AGENTS.md` in the project |
| Pi | `AGENTS.md` |
| Unknown | `AGENTS.md` in the project |

If the project is a Git repository, tell the user that the rules file will appear as a change.

### 6.2 Rules block

Fetch the canonical rules from `../rules/wallee-mcp-rules.md` relative to this file (same host and branch). If the fetch succeeds, wrap that text in the markers below when appending it to the client's instruction file.

If the fetch fails, use this inline fallback:

```markdown
<!-- BEGIN wallee MCP rules -->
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
<!-- END wallee MCP rules -->
```

### 6.3 Idempotency

- If both markers exist, replace only the content between them.
- If one marker exists, stop and ask; the file was edited by hand.
- If neither exists, append a blank line and then the block.
- Do not overwrite the rest of the file. If the file already has project rules, they take precedence where they conflict.

---

## Step 7 - Verify the connection

### 7.1 Protocol check

```bash
node ~/.wallee/bin/wallee-mcp-auth.mjs verify \
  --token-file ~/.wallee/wallee-mcp-token \
  --json
```

Expected:

```json
{
  "server_url": "https://mcp.wallee.com/mcp",
  "server": { "name": "...", "version": "..." },
  "protocol_version": "2025-06-18",
  "tool_count": 42,
  "tools": [{ "name": "search_transactions", "description": "..." }]
}
```

**Pass condition:** the call succeeds and `tool_count` is greater than zero.

If `tool_count` is zero, the token is valid but the user has no space entitlement, or the consent selected a space with no tools. Re-run Step 4 and select a different space.

### 7.2 Client check

Restart the agent so it reloads the MCP configuration. Then use the client's own listing command:

| Client | Check |
| --- | --- |
| Claude Code | `claude mcp list` |
| Codex CLI | `codex mcp list` |
| Cursor | Settings → MCP |
| VS Code | Command Palette → **MCP: List Servers** → `wallee` → Start |
| Gemini CLI | `/mcp` in a session |
| OpenCode | `opencode mcp list` (if available) or the MCP panel |
| Kiro | MCP Servers panel |
| Cline | MCP Servers panel |
| Windsurf | Cascade → MCP |
| Goose | `goose configure` → Extensions |
| Pi | `pi mcp list`, then `/mcp` in a session |

**Pass condition:** `wallee` appears and is connected with a non-zero tool count.

### 7.3 Read-only smoke test

Ask the agent:

> Show my last five transactions.

or, if the account is empty:

> Search transactions from the last seven days, limit five.

**Pass condition:** the answer comes from wallee and either lists transactions or correctly reports that there are none. A zero-result answer is a pass; a `401`, `403` or tool-not-found is a failure.

Do **not** run a refund, void, capture or payment as part of setup.

---

## Step 8 - Hand off

### 8.1 Summary

Give the user a short table:

| Item | Value |
| --- | --- |
| Environment | production or staging |
| Endpoint | `https://mcp.wallee.com/mcp` |
| Space | the name they selected |
| Token file | `~/.wallee/wallee-mcp-token`, expires at `<time>` |
| Client config | the file you changed |
| Rules file | the file you changed |
| Verification | tool count and server name from Step 7.1 |

Then say:

> Setup is complete. Restart your agent so it reloads the MCP configuration. Try a read-only question first:
>
> Show my last five transactions.
>
> When that works, ask for a report, for example: Revenue per terminal last month.

### 8.2 What was installed

- `~/.wallee/bin/wallee-mcp-auth.mjs` - the authentication helper. No credentials.
- `~/.wallee/wallee-mcp-token` - header value, mode 600.
- `~/.wallee/wallee-mcp-token.raw` - bare token, mode 600.
- `~/.wallee/install-manifest.json` - the list of files that changed.
- The agent's MCP config entry and, if accepted, the rules block.

### 8.3 Security notes to pass on

- The token is a bearer credential. Do not commit it, paste it into tickets, or share terminal output.
- Config files that contain the token should be mode `600`. If the client syncs settings to the cloud (Cursor Settings Sync, VS Code Settings Sync), exclude the MCP config or disable sync for it.
- The authorization code is PKCE-bound and single-use. The helper's `state` check prevents a callback from a different sign-in attempt.
- Removing the token file revokes nothing on the server side. To revoke access, remove the connection in wallee, then delete the local token files.
- Read [SECURITY.md](../SECURITY.md) for the full threat model, residual risks and the production recommendation.

### 8.4 Renewal (every 12 hours)

wallee MCP tokens currently expire after 12 hours and there is no refresh grant. Renewal is:

1. Run Step 4.2 again. A new `authorization_url` and state file are created.
2. Have the user approve in the browser and paste the new callback URL.
3. Run Step 4.4 again with the same token file paths, plus `--update-manifest`:

   ```bash
   node ~/.wallee/bin/wallee-mcp-auth.mjs finish \
     --state-file ~/.wallee/auth-state.json \
     --redirect-url "<PASTED_URL>" \
     --token-file ~/.wallee/wallee-mcp-token \
     --raw-token-file ~/.wallee/wallee-mcp-token.raw \
     --manifest ~/.wallee/install-manifest.json \
     --update-manifest \
     --json
   ```

   The helper reads the old token before overwriting the token files, then replaces it in every config file listed in the manifest. It writes a `.bak.<timestamp>` file next to each config before changing it and skips files that do not contain the old token.

4. Restart the agent. For Claude Code, re-run the `claude mcp add` command with the new token if the helper reports the config as skipped.

Clients configured with indirection do not need the replacement step:

- Codex reads `WALLEE_MCP_TOKEN` from the raw token file.
- Pi reads `~/.wallee/wallee-mcp-token` through `!cat`.

After renewal, restart the shell or agent so an already-running process picks up the new value.

If the user needs longer-lived access, ask wallee support whether a service-user credential can be issued for the MCP server. Do not invent one.

### 8.5 Uninstall

1. Remove the `wallee` entry from the client config. Restore the backup if that is cleaner.
2. Remove the wallee rules block between the markers, including the markers.
3. Delete `~/.wallee/` (helper, token files, state, manifest).
4. Remove the `WALLEE_MCP_TOKEN` block from the shell rc if Codex was configured.
5. Revoke the connection in wallee if the user wants server-side revocation.

---

## Troubleshooting

Per-step error handling lives in [setup-troubleshooting.md](setup-troubleshooting.md). Open the section that matches the failed step, apply the fix, then resume there.

The most common failures:

| Symptom | Fix |
| --- | --- |
| `invalid_redirect_uri` | The client tried its own loopback OAuth. Use Step 4. |
| `State mismatch` | The callback came from a different `start`. Use the URL from the current run. |
| `invalid_grant` | The code expired or was already used. Run `start` again. |
| `401 invalid_token` | Token expired or minted for the other host. Re-mint; use `--update-manifest` on renewal. |
| `tool_count: 0` | No space, or the approved space has no tools. Re-approve a space. |
| Client shows `wallee` but no tools | Header or URL missing or malformed. Check Step 5. |
| JSON/TOML/YAML parse error | Restore the `.bak` file and merge again with a parser. |

For client logs, config parse errors, Windows notes and escalation rules, see the troubleshooting file.

---

## Appendix A - Files and permissions

| Path | Purpose | Mode |
| --- | --- | --- |
| `~/.wallee/bin/wallee-mcp-auth.mjs` | OAuth helper; no credentials | `700` |
| `~/.wallee/auth-state.json` | PKCE verifier and state, deleted after exchange | `600` |
| `~/.wallee/wallee-mcp-token` | `Bearer <token>` header value | `600` |
| `~/.wallee/wallee-mcp-token.raw` | bare token for env-var clients | `600` |
| `~/.wallee/install-manifest.json` | record of changed files | `600` |
| Client MCP config | now contains a bearer token | `600` |

If the OS does not support POSIX modes (Windows), restrict the file with ACLs or rely on the user profile's default protection. Do not place any of these files in a synced or version-controlled folder.

---

## Appendix B - Why not native OAuth?

Short answer: wallee's authorization server accepts only allowlisted HTTPS callbacks, while local agents use loopback callbacks. The helper performs the same public-client PKCE flow through an accepted callback and hands the client a bearer token.

The long-term fix is on the server side: accept loopback redirects with any port per RFC 8252 §7.3, matched by scheme + host + path, and issue refresh tokens. When that ships, this file should be simplified to the client's native `mcp login` flow, and the token helper should become a fallback for clients without OAuth support.
