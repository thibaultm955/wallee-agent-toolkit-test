# Connect wallee to the Claude app (web or Desktop)

This is the **native** path. It uses Claude's connector OAuth flow and does **not** use the token helper, edit `~/.claude.json`, or append any rules file.

## Do this right away

1. In Claude, open **Settings → Connectors** (or **Customize → Connectors**) and select **Add custom connector**.
2. Name: `wallee`. URL: `https://mcp.wallee.com/mcp`. Leave the OAuth fields blank.
3. Select **Add**, sign in to wallee in the browser window, choose your space, and approve.
4. In a new conversation, select **+ → Connectors** and turn on **wallee**.

Do not download any helper script, create a token, or edit any file. Everything below is reference detail.

> **Setting up for a Claude web or Desktop user? Read only this page.**
> There is no helper to download, no token to copy, no config file to edit and no rules file to add. Sign-in happens in your browser, and Claude stores its own credentials. The token-related warnings in [`setup.md`](setup.md) and [`SECURITY.md`](../SECURITY.md) apply only to local Claude Code and other CLI/IDE clients, not to this path.

Use this page if you are in **Claude web** (claude.ai) or the **Claude Desktop app**. If you are in **Claude Code** — the CLI or IDE extension — this page does not apply; use [`setup.md`](setup.md) instead.

## Before you start

- Claude Pro, Max, Team or Enterprise.
- A wallee account with access to at least one space.
- The endpoint: `https://mcp.wallee.com/mcp`.

## Claude Pro or Max

1. Open Claude and go to **Settings → Connectors**. Some versions show **Customize → Connectors**.
2. Select **Add custom connector**.
3. Enter the name:

   ```
   wallee
   ```

4. Enter the remote MCP server URL:

   ```
   https://mcp.wallee.com/mcp
   ```

5. Leave the OAuth client ID and secret blank unless wallee support gave you a specific client.
6. Select **Add** or **Connect**.
7. A browser window opens. Sign in to wallee, choose the space the connector may use, and approve the connection.
8. Return to Claude. The connector is now configured.

To use it in a conversation:

1. Open a new conversation.
2. Select **+** next to the prompt box.
3. Open **Connectors**.
4. Turn on **wallee**.

## Claude Team or Enterprise

An **Owner** or **Primary Owner** adds the connector for the organization:

1. Open **Organization settings → Connectors**.
2. Select **Add**.
3. Choose **Custom**, then **Web** if Claude asks for a connector type.
4. Enter the name `wallee`.
5. Enter the URL `https://mcp.wallee.com/mcp`.
6. Complete the OAuth sign-in and choose the space.
7. Save the connector.

Members then enable it per conversation:

1. Open a conversation.
2. Select **+ → Connectors**.
3. Turn on **wallee**.

If members cannot see the connector, the organization may have disabled custom connectors or restricted it to specific groups.

## Test it

Ask a read-only question first:

> Show my last five transactions.

Then a report:

> Revenue per terminal last month.

If the answer comes from your live wallee account, the connector is working.

## Why this path does not use the token helper

Claude's connector completes OAuth against an allowlisted callback, `https://claude.ai/api/mcp/auth_callback`. The browser signs in to wallee directly; Claude stores and refreshes its own credentials.

The token helper in [`setup.md`](setup.md) exists only for **local CLI/IDE clients** — Claude Code, Codex, Cursor, VS Code, Gemini CLI, OpenCode and others — whose loopback callbacks wallee currently rejects with `invalid_redirect_uri`. Do not run that helper for the Claude app.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| No **Add custom connector** option | Plan or role does not allow custom connectors | Check the Claude plan; for Team/Enterprise ask an Owner. |
| OAuth window closes without connecting | Pop-up blocked, or the wrong Claude account | Allow pop-ups; sign in with the account that owns the connector. |
| Connector configured but no tools | Connector is off in this conversation | **+ → Connectors** → enable **wallee**. |
| Server unreachable | Claude connects from Anthropic's cloud, not your laptop | The endpoint must be public HTTPS on port 443; allowlist Anthropic's IP ranges if wallee is behind a private network. |
| A space is missing | The user lacks access, or the wrong space was approved | Check the user's wallee permissions and reconnect. |

## Removing the connector

1. Go to **Settings → Connectors** (or **Organization settings → Connectors** for Team/Enterprise).
2. Find **wallee**.
3. Remove it.

Removing the connector revokes Claude's access. You can also revoke the connection from the wallee side.
