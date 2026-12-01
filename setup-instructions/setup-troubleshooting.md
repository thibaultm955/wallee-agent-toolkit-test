# wallee MCP setup troubleshooting

Per-step error handling for [`setup.md`](setup.md). Find the step that failed, apply the resolution, then resume at that step.

**Never paste a token, a full callback URL, or a client secret into a ticket or chat.** Redact anything that looks like `Bearer ...` or `code=...`.

---

## Step 1 — Operating system or agent detection

| Symptom | Cause | Fix |
| --- | --- | --- |
| `uname: command not found` | Running in a non-POSIX shell | Use the PowerShell branch: `$env:OS`. |
| OS detected as `MINGW64_NT` or `MSYS_NT` | Git Bash on Windows | Treat it as Windows for paths, but bash syntax works for the helper commands. |
| Agent not in the table | Uncommon or new client | Ask the user for the client name and its MCP config path. Use the universal fallback in `setup.md` Step 5.4. |
| Multiple agents installed | Normal on developer machines | Configure the agent you are running in. Ask before touching another client's config. |

---

## Step 2 — Endpoint reachability

| Symptom | Cause | Fix |
| --- | --- | --- |
| `401` | Expected: the server is reachable and requires authentication | Continue to Step 4. |
| `404` | Wrong URL or a proxy rewriting the path | Use exactly `https://mcp.wallee.com/mcp` (or the staging host). |
| Timeout, `ECONNREFUSED`, DNS failure | Network, VPN, or corporate proxy | Check `curl -v https://mcp.wallee.com/mcp`; set `HTTPS_PROXY` / `HTTP_PROXY`; ask the network team about egress to port 443. |
| TLS certificate error | Corporate TLS interception | Set `NODE_EXTRA_CA_CERTS` to the proxy CA bundle, or use the OS trust store. |
| `403` from a proxy | Egress policy blocks the host | Allowlist `mcp.wallee.com` (and `mcp.staging-wallee.com` for staging). |

---

## Step 3 — Native OAuth cannot work for local agents

`invalid_redirect_uri` is expected when a local client tries its own OAuth flow. Wallee currently accepts only allowlisted HTTPS callbacks; loopback callbacks such as `http://127.0.0.1:<port>/callback` are rejected before sign-in.

**Fix:** do not use `mcp login`, `mcp add --oauth`, or the client's browser sign-in. Use the token flow in `setup.md` Step 4. The same error appears for every local client; it is not a client bug.

If Wallee later enables loopback redirects, prefer the client's native OAuth and keep the token flow as a fallback.

---

## Step 4 — Authentication

### Common errors

| Symptom | Cause | Fix |
| --- | --- | --- |
| `State mismatch` | The pasted URL came from a different `start` run | Use the URL printed by the currently running helper. Re-run `start` if unsure. |
| `invalid_grant` | The authorization code expired or was already used | Run `start` again and paste the new callback immediately. Codes are single-use and short-lived. |
| `No redirect URL provided` | The helper exited before the URL was pasted | Run `start` again. |
| `The pasted URL has no authorization code` | Only the `code` value was pasted | Paste the entire URL from the browser address bar. |
| `The pasted URL does not match the redirect URI` | A callback from another flow or host | Use the URL printed by this run's `authorization_url`. |
| `Refusing to use ...` | `--url` is not a Wallee MCP host | Use `https://mcp.wallee.com/mcp` or `https://mcp.staging-wallee.com/mcp`. |
| `fetch failed` / timeout during `start` or `finish` | Network or proxy cannot reach Wallee | See Step 2. |
| `The sign-in state expired` | More than 15 minutes passed | Run `start` again. |
| `Token endpoint returned no access_token` | Wallee changed the token response | Capture the full JSON and escalate; do not retry in a loop. |

### The browser lands on an error page

Expected. Wallee redirects to `https://claude.ai/api/mcp/auth_callback`, which may render an error or a blank page because the code is meant for a different client. The code is PKCE-bound and single-use; `claude.ai` cannot redeem it without the verifier in the helper process.

Copy the entire URL from the address bar. If it is truncated or the page closed:

1. Open DevTools → **Network**.
2. Reload the callback page or find the `auth_callback` request.
3. Right-click → **Copy** → **Copy URL**.

### `claude.ai` shows a login or consent page again

Use a private/incognito window, or sign out of the wrong Claude account. The page does not need a Claude session; the URL only needs to retain `code` and `state`.

### The code was consumed

Authorization codes are single-use. If `invalid_grant` appears after a successful-looking browser flow, another process may have redeemed the code. Run `start` again and paste the new URL immediately.

---

## Step 5 — Client registration

### Config parse errors

| Client | Symptom | Fix |
| --- | --- | --- |
| JSON clients | `Unexpected token` / `Expected ','` | Restore the `.bak` file. Merge again with a JSON parser, not a text append. |
| Codex (TOML) | `duplicate key` or `expected newline` | Put `[mcp_servers.wallee]` at the top level, with a blank line before it. Do not nest it under another table. |
| Goose (YAML) | `mapping values are not allowed here` | Check indentation. `extensions:` and `wallee:` are two-space indented; `headers:` is four. |
| VS Code | `servers` entry ignored | Use `"servers"`, not `"mcpServers"`, and `"type": "http"`. |
| Gemini CLI | Server listed but not connected | Use `"httpUrl"`, not `"url"`, for streamable HTTP. |
| OpenCode | Server ignored | Use the top-level `"mcp"` object, `"type": "remote"`, and `"enabled": true`. |

### The client shows `wallee` but no tools

1. Confirm the URL is exactly `https://mcp.wallee.com/mcp` (no trailing slash, no `/sse`).
2. Confirm the header is `Authorization: Bearer <token>` with a space after the colon.
3. Confirm the token file starts with `Bearer ` and has no trailing newline issues.
4. Confirm the token was minted for the same host the client uses (production vs staging).
5. If the client supports OAuth but no header, it may be trying its own flow. Disable OAuth for this server or use the `mcp-remote` fallback with `--header`.

### `401` in a specific client

| Client | Likely cause | Fix |
| --- | --- | --- |
| Claude Code | Header not applied, or token expired | `claude mcp list`; re-run `claude mcp add` with the current token. |
| Codex CLI | `WALLEE_MCP_TOKEN` not set in the launching shell | `echo $WALLEE_MCP_TOKEN`; restart the shell or the app that launched Codex. |
| Cursor | Literal token in `mcp.json` is stale | Replace the `Authorization` value and restart Cursor. |
| VS Code | User vs workspace config mismatch | Check both `mcp.json` locations; run **MCP: List Servers** and restart the server. |
| Gemini CLI | `httpUrl` entry not reloaded | Restart the session; run `/mcp`. |
| OpenCode | `enabled` false or stale token | Check `opencode.json`; restart OpenCode. |
| Kiro / Cline / Windsurf / Goose | Stale literal token or unsupported header | Re-check the client's MCP panel; use the `mcp-remote` fallback if headers are rejected. |
| Pi | `!cat` not expanded | Use the literal header value, or `!type` on Windows. |

### Client-specific config locations

- **Claude Code:** `~/.claude.json` (user scope). Manage through the CLI.
- **Codex:** `~/.codex/config.toml`.
- **Cursor:** `~/.cursor/mcp.json`.
- **VS Code:** user `mcp.json` or workspace `.vscode/mcp.json`.
- **Gemini CLI:** `~/.gemini/settings.json`.
- **OpenCode:** `~/.config/opencode/opencode.json`.
- **Kiro:** `~/.kiro/settings/mcp.json`.
- **Cline:** `cline_mcp_settings.json` in the extension's global storage.
- **Windsurf:** `~/.codeium/windsurf/mcp_config.json`.
- **Goose:** `~/.config/goose/config.yaml`.
- **Pi:** `~/.pi/agent/mcp.json`.

On Windows, replace `~/` with `%USERPROFILE%\` and `~/.config/` with `%APPDATA%\`.

### `npx` not found (universal fallback)

Install Node.js 18+ with the user's consent, or use a client that supports remote HTTP natively. On Windows, try `npx.cmd`.

### Corporate settings sync

If Cursor Settings Sync or VS Code Settings Sync is enabled, the MCP config containing the token may be uploaded to the vendor's cloud. Exclude the file from sync or disable sync for it. Prefer a client-side secret store if the client supports one.

---

## Step 6 — Rules file

| Symptom | Cause | Fix |
| --- | --- | --- |
| Two `BEGIN wallee MCP rules` blocks | The setup ran twice with different marker text | Remove the older block, keep one pair of markers. |
| Only one marker found | The file was edited by hand | Ask the user before rewriting. Restore from Git if possible. |
| Rules ignored by the client | The file is not the one the client reads | Check the path in `setup.md` Step 6.1 for that client. |
| Project rules conflict | The project has its own instructions | Project instructions take precedence; keep the wallee block additive. |

---

## Step 7 — Verification

| Symptom | Cause | Fix |
| --- | --- | --- |
| `tool_count: 0` | Token has no space, or the approved space has no tools | Re-run the auth flow and select a space the user can access. |
| `403` on a tool call | The user lacks permission for that action in wallee | Check the user's role and space permissions; do not retry blindly. |
| Read-only query returns no data | Empty account, or filters too narrow | A zero-result answer is a pass. Broaden the date range or remove filters. |
| Tool names differ from the examples | Server version or persona bundle changed | Report the actual list; do not assume a tool exists. |
| `verify` succeeds but the client fails | Client config problem, not auth | Re-check Step 5; restart the client. |

---

## Logs

| Client | Where |
| --- | --- |
| Claude Code | `claude mcp list`, then `/mcp` in the session |
| Codex CLI | `codex mcp list`, then the TUI's MCP status |
| Cursor | **Output → MCP Logs** |
| VS Code | **Output → MCP** |
| Gemini CLI | `/mcp` in the session |
| OpenCode | `opencode mcp list` or the MCP panel |
| Kiro | MCP Servers panel |
| Cline | MCP Servers panel |
| Windsurf | Cascade → MCP |
| Goose | `goose configure` → Extensions |
| Pi | `~/.pi/agent/mcp.log` (rotates at 5 MB) |

---

## Windows

- The helper is cross-platform Node.js. The shell examples in `setup.md` are bash; translate them to PowerShell.
- `curl.exe` ships with Windows 10+. Use `NUL` instead of `/dev/null`.
- `chmod` does not apply. Use the user profile's default ACLs, or `icacls` if the file must be restricted further.
- Pi's `!cat` is not available in Command Prompt. Use the literal header value or `!type`.
- Codex: set `WALLEE_MCP_TOKEN` as a user environment variable so GUI-launched sessions inherit it.

---

## When to stop and escalate

Stop, preserve the exact error, and ask the user before:

- rewriting a config file that failed to parse;
- replacing an existing `wallee` entry that the user may have customized;
- installing Node.js or any runtime;
- retrying a write action that may have succeeded;
- changing a client's global settings or sync configuration.

Include in the escalation:

1. the step number from `setup.md`;
2. the client name and version;
3. the exact error text, with tokens and callback codes redacted;
4. what was already changed, and whether a `.bak` file exists.
