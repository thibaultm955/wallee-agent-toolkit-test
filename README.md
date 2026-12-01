# wallee agent toolkit

[![ci](https://github.com/wallee-payment/agent-toolkit/actions/workflows/ci.yml/badge.svg)](https://github.com/wallee-payment/agent-toolkit/actions/workflows/ci.yml)

One setup file that connects any MCP-compatible coding agent to the wallee MCP server — Claude Code, Codex CLI, Cursor, VS Code + Copilot, Gemini CLI, OpenCode, Kiro, Cline, Windsurf, Goose, Pi, or anything else that speaks MCP.

This is the wallee equivalent of AWS's `setup-instructions/setup.md`: a public, stable URL that a user pastes into their agent, and the agent does the rest.

## Use it

Paste this into the agent:

```text
Set up the wallee MCP server for this agent as follows:
https://raw.githubusercontent.com/wallee-payment/agent-toolkit/main/setup-instructions/setup.md

Your wallee environment is: production
Your default space is: <SPACE_NAME>
```

Omit the last line if the user has not chosen a space; the agent will let them choose on the wallee consent screen.

The agent will:

1. Check for Node.js, which the sign-in helper uses.
2. Open wallee in the browser so the user can sign in and choose a space.
3. Configure the wallee MCP server in the agent.
4. Add guardrails for payment actions.
5. Verify the connection with a read-only call.

## Repository layout

| Path | Purpose |
| --- | --- |
| `setup-instructions/setup.md` | The agent-executable install file. This is the URL in the product dialog. |
| `setup-instructions/setup-troubleshooting.md` | Per-step error handling, client logs and escalation rules. |
| `setup-instructions/onboarding-prompt.md` | Dialog copy (English and German), URL hosting rules and launch checklist. |
| `rules/wallee-mcp-rules.md` | Guarded-write rules appended to the client's instruction file. |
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

## Publish to GitHub

The default URL assumes the repository is `wallee-payment/agent-toolkit` on `main`. If you publish under a different org or name, replace that URL in `setup-instructions/onboarding-prompt.md` and in this README.

This folder is already a Git repository with an initial commit. Add the remote and push:

```bash
cd projects/wallee-agent-toolkit
git remote add origin git@github.com:wallee-payment/agent-toolkit.git
git push -u origin main
```

If you copied the folder without its `.git` directory, initialize it first:

```bash
git init -b main
git add .
git commit -m "Initial wallee agent toolkit"
git remote add origin git@github.com:wallee-payment/agent-toolkit.git
git push -u origin main
```

After the push, confirm the raw URL resolves without authentication:

```bash
curl -sS https://raw.githubusercontent.com/wallee-payment/agent-toolkit/main/setup-instructions/setup.md | head
```

It must return Markdown, not an HTML login page.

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

When wallee supports loopback redirects per RFC 8252 §7.3 and issues refresh tokens, simplify `setup.md` to the client's native `mcp login` flow and keep the helper as a fallback.

## Security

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
