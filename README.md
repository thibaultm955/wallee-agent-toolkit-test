# wallee agent toolkit

[![ci](https://github.com/wallee-payment/agent-toolkit/actions/workflows/ci.yml/badge.svg)](https://github.com/wallee-payment/agent-toolkit/actions/workflows/ci.yml)

One setup file that connects any MCP-compatible coding agent to the wallee MCP server — Claude Code, Codex CLI, Cursor, VS Code + Copilot, Gemini CLI, OpenCode, Kiro, Cline, Windsurf, Goose, Pi, or anything else that speaks MCP.

## Start here: which client are you using?

| You use | Do this now | Full steps |
| --- | --- | --- |
| **Claude web (claude.ai) or Claude Desktop app** | **Settings → Connectors → Add custom connector**, name `wallee`, URL `https://mcp.wallee.com/mcp`, sign in, choose your space. No install, no token, no config file. | [claude-app.md](setup-instructions/claude-app.md) |
| **ChatGPT (Business, Enterprise or Edu)** | **Plugins → + → Add custom MCP server**, name `wallee`, URL `https://mcp.wallee.com/mcp`, OAuth, sign in, choose your space. | [chatgpt-app.md](setup-instructions/chatgpt-app.md) |
| **Claude Code, Codex, Cursor, VS Code, Gemini CLI or another local agent** | Use the paste prompt in the section **Local CLI/IDE agents** below. | [setup.md](setup-instructions/setup.md) |

Claude web, Claude Desktop and ChatGPT users should **not** download the helper script or run the paste prompt. Those steps are only for local agents.

## Claude web or Desktop app (no token, no install)

Add wallee as a connector:

1. Open **Settings → Connectors → Add custom connector**.
2. Name it `wallee` and enter the URL `https://mcp.wallee.com/mcp`.
3. Sign in to wallee in the browser window that opens, and choose your space.
4. In a conversation, select **+ → Connectors** and turn on **wallee**.

Team and Enterprise setup is in [claude-app.md](setup-instructions/claude-app.md). ChatGPT users: [chatgpt-app.md](setup-instructions/chatgpt-app.md).

## Local CLI/IDE agents (Claude Code, Codex, Cursor and others)

The sections below are for local CLI/IDE agents only. They use a sign-in helper and store a 12-hour bearer token on your machine, so read [SECURITY.md](SECURITY.md) first. If you are in the Claude web/Desktop app or ChatGPT, stop here and use the connector steps above.

## Use it with a local coding agent

Paste this into the agent:

```text
If you are in the Claude app (claude.ai or Claude Desktop) or ChatGPT, do not run the setup. Tell me to add wallee in Settings → Connectors (Claude) or Plugins → Add custom MCP server (ChatGPT) with URL https://mcp.wallee.com/mcp instead.

Otherwise, set up the wallee MCP server for this local CLI/IDE agent as follows:
https://raw.githubusercontent.com/thibaultm955/wallee-agent-toolkit-test/main/setup-instructions/setup.md

Your wallee environment is: staging
Your default space is: <SPACE_NAME>
```

> **Test repo URL and staging:** this repository is the test mirror. Until the official repo is published, use the test URL above and staging. The official prompt will point at `wallee-payment/agent-toolkit` and production.

Omit the last line if you do not want to work from a specific space. This can be defined during the interaction with the MCP. 

> **Using the Claude app (web or Desktop) or ChatGPT?** Do not use this prompt. Add the connector in the product UI: [Claude steps](setup-instructions/claude-app.md), or [ChatGPT steps](setup-instructions/chatgpt-app.md). The token flow is for local CLI/IDE clients only.

The agent will:

1. Check for Node.js, which the sign-in helper uses.
2. Open wallee in the browser so the user can sign in.
3. Configure the wallee MCP server in the agent.
4. Add guardrails for payment actions.
5. Verify the connection with a read-only call.

## Repository layout

| Path | Purpose |
| --- | --- |
| `setup-instructions/setup.md` | The agent-executable install file. This is the URL in the product dialog. |
| `setup-instructions/claude-app.md` | Native **Settings → Connectors** path for Claude web and Claude Desktop. No token helper. |
| `setup-instructions/chatgpt-app.md` | Native **Plugins → Add custom MCP server** path for ChatGPT Business/Enterprise/Edu. No token helper. |
| `setup-instructions/setup-troubleshooting.md` | Per-step error handling, client logs and escalation rules. |
| `setup-instructions/onboarding-prompt.md` | Dialog copy (English and German), URL hosting rules and launch checklist. |
| `rules/wallee-mcp-rules.md` | Guarded-write rules appended to the client's instruction file. |
| `SECURITY.md` | Threat model, token storage, known limitations and the production recommendation. |
| `SHA256SUMS` | Checksums for the setup documents and the auth helper. |
| `scripts/wallee-mcp-auth.mjs` | OAuth 2.1 + PKCE helper. No credentials; mints a 12-hour bearer token. |
| `test/` | Mock OAuth/MCP server and end-to-end tests. |
| `.github/workflows/ci.yml` | Runs the tests on Node 18, 20 and 22. |

## How it works

1. The agent detects the OS and its own client type.
2. It runs `wallee-mcp-auth.mjs start`, shows the user the wallee authorization URL, and waits for the callback URL.
3. It exchanges the code for a token, stores it under `~/.wallee/` with mode `600`, and writes the `wallee` entry into the client's MCP config.
4. It appends the rules block to the client's instruction file.
5. It verifies with MCP `initialize` + `tools/list`, then hands off.

There is no local server and no build step. wallee hosts the MCP endpoint at `https://mcp.wallee.com/mcp`.

Renewal re-runs the same auth flow with `--update-manifest`: the helper reads the old token, writes the new one, and replaces it only in the config files recorded during install. Clients that read the token file directly (Codex, Pi) need no config change at all.

## Test locally

Requires Node.js 18 or newer. No dependencies.

```bash
npm run verify
```

This runs the syntax check and the end-to-end tests:

- `start` → `finish` against a mock OAuth server.
- Token files and manifest updates.
- Renewal rewriting a client config and preserving other servers.
- Rejection of a mismatched `state`.
- Rejection of a non-wallee host.
- `verify` returning a readable `401` for a bad token.
- State-file cleanup after a successful exchange.

## Why the token helper exists

wallee's authorization server currently supports authorization-code + PKCE only, with no refresh grant, and accepts only a small set of hosted HTTPS redirect URIs. Local agents send loopback redirects (`http://127.0.0.1:<port>/callback`) and fail with `invalid_redirect_uri` before sign-in starts.

The helper performs the same public-client PKCE flow through an accepted callback, then gives the client a bearer token. It is a workaround for the redirect allowlist, not a replacement for OAuth.

When wallee supports loopback redirects per RFC 8252 §7.3 and issues refresh tokens, the `setup.md` will be updated to support the client's native `mcp login` flow and keep the helper as a fallback.

## Security

See [SECURITY.md](SECURITY.md) for the full threat model and known limitations.

- The helper contains no credentials and talks only to `mcp.wallee.com` or `mcp.staging-wallee.com` and the authorization endpoints those hosts advertise.
- The flow uses PKCE S256, a single-use code, and a `state` check.
- The state file holds the PKCE verifier, never a token. It is deleted after exchange.
- Token files and any client config containing the token are written with mode `600`.
- The token is a bearer credential. It must not be committed, pasted into tickets or printed in logs. If a client syncs its settings to the cloud, exclude the MCP config from sync.

## Maintenance

Update `setup.md` when:

- wallee enables loopback redirects or a refresh-token grant;
- the allowed redirect URIs change;
- the token lifetime changes;
- a client changes its MCP config schema;
- the endpoint or staging host changes.

Keep the version line at the top of `setup.md` current. Support should be able to tell which revision a customer used.

## License

Apache-2.0. See [LICENSE](LICENSE).
