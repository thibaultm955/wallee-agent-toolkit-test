# Security model and known limitations

This repository connects an MCP client to the wallee MCP server. It is a **temporary workaround** for wallee's current OAuth redirect policy, not a finished production integration. Read this before using it with a production account.

The public test repository (`thibaultm955/wallee-agent-toolkit-test`) is **not** the official wallee repository. Do not use it with production data. The official repository will be `wallee-payment/agent-toolkit`.

## At a glance

| Concern | Current state | Suitable for production? |
| --- | --- | --- |
| Bearer token storage | Plaintext in `~/.wallee/` and, for clients that require a literal header, in the client's MCP config. Files are mode `600`. | No on shared, managed or synced machines |
| Token lifetime | 12 hours, no refresh-token grant. Renewal requires a browser approval. | No for unattended use |
| Sign-in callback | `https://claude.ai/api/mcp/auth_callback`, the only URI wallee currently accepts. The code is PKCE S256, single-use and state-checked. | Temporary |
| Native OAuth for local clients | Local clients use loopback redirects, which wallee rejects today with `invalid_redirect_uri`. | Not yet |

## What is stored where

| Path | Contents | Mode |
| --- | --- | --- |
| `~/.wallee/wallee-mcp-token` | `Bearer <token>` — the full `Authorization` header value | `600` |
| `~/.wallee/wallee-mcp-token.raw` | Bare token, for clients that add the `Bearer ` prefix themselves | `600` |
| `~/.wallee/auth-state.json` | PKCE verifier, client id, state; deleted after exchange | `600` |
| `~/.wallee/install-manifest.json` | List of client config files that received the token | `600` |
| Client MCP config | May contain the literal `Bearer <token>` | `600` |

## Threat model

Mode `600` protects the files from **other OS users** on the same machine.

It does **not** protect against:

- a process running as the same user — malware, a compromised editor or plugin, another agent with file access;
- cloud settings sync, such as Cursor Settings Sync or VS Code Settings Sync, uploading the config;
- backups, snapshots, support bundles or screen sharing;
- the user copying a config into a ticket, chat or commit.

The 12-hour expiry limits the window: a stolen token stops working quickly. That is a mitigation, not a guarantee.

## Mitigations

- Use **staging** and a **dedicated test account or space** for evaluation. Do not use a production account for the first run.
- Prefer clients that read the token file or environment variable at launch, so the token is not duplicated in the config:
  - Pi: `--header 'Authorization=!cat ~/.wallee/wallee-mcp-token'`
  - Codex: `bearer_token_env_var = "WALLEE_MCP_TOKEN"`, with the variable read from the raw token file
- Keep token files and client configs at mode `600`.
- Exclude MCP configs from settings sync and from synced dotfiles.
- Do not commit `~/.wallee/`, `.env` files, or any client config containing a token.
- Revoke the connection in wallee and delete `~/.wallee/` after testing.
- Do not run the helper in CI or pipe its output to logs.

## Why the callback goes through `claude.ai`

`https://claude.ai/api/mcp/auth_callback` is currently the only redirect URI wallee accepts. The helper uses it because there is no wallee-owned callback or loopback listener available to local clients.

Security properties of the flow:

- The user signs in on wallee's domain. The helper never sees the password.
- The browser receives an authorization code bound to a `code_verifier` generated locally (PKCE S256). `claude.ai` cannot redeem the code without that verifier, which never leaves the helper process.
- The helper checks `state` and rejects a callback from a different sign-in attempt.
- The code is single-use and short-lived.

Residual risk: relying on another vendor's callback is unusual and depends on wallee's allowlist staying stable. Confirm the current policy with wallee security before a production rollout.

## Production recommendation

Do not use this token flow for unattended production access. Wait for one of:

- wallee-owned loopback redirect support per RFC 8252 §7.3, with PKCE and refresh tokens;
- a wallee-hosted connector or agent gateway that manages tokens server-side;
- a service-user credential issued by wallee specifically for MCP access.

Until then, use staging and a dedicated test space. The setup guide is designed to verify with read-only calls and to never create a payment, refund, void or capture.

## Reporting a security issue

Open a private security advisory on this repository. Do not include tokens, callback URLs or customer data in the report.
