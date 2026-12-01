# Connect wallee to ChatGPT

This is the **native** path for ChatGPT Business, Enterprise and Edu workspaces. It uses ChatGPT's custom MCP server OAuth flow and does **not** use the token helper or edit any local config.

## Do this right away

1. In ChatGPT (web or app), switch to your workspace and open **Plugins**.
2. Select **+ → Add custom MCP server**.
3. Name: `wallee`. Connection URL: `https://mcp.wallee.com/mcp`. Authentication: **OAuth**.
4. Sign in to wallee, choose your space, approve, acknowledge the risk warning, and select **Create as a plugin**.
5. In a new conversation, type `@` and select **wallee**.

Do not download any helper script, create a token, or edit any file. If you are not an admin, ask your workspace admin to publish wallee for you. Everything below is reference detail.

Use this page if you are in the **ChatGPT app or web**. If you are in **Claude Code**, **Codex**, **Cursor**, or another local CLI/IDE client, this page does not apply; use [`setup.md`](setup.md) instead.

## Before you start

- A ChatGPT Business or Enterprise/Edu workspace.
- Permission to create and publish custom MCP servers, or an admin who can publish the app.
- A wallee account with access to at least one space.
- The endpoint: `https://mcp.wallee.com/mcp`.

On personal ChatGPT plans, **Add custom MCP server** may not be available. If your workspace admin has already published **wallee**, use that app instead.

## Add the custom MCP server

1. Open ChatGPT on the web and switch to the correct workspace.
2. Go to **Plugins**.
3. Select **+**, then **Add custom MCP server**.
4. Enter the name:

   ```
   wallee
   ```

5. Optionally add a description:

   ```
   Payments, refunds, transaction lookup and finance reports from your wallee account.
   ```

6. Under **Connection**, enter the public HTTPS endpoint:

   ```
   https://mcp.wallee.com/mcp
   ```

7. Set authentication to **OAuth**. Complete the wallee sign-in, choose the space, and approve the connection.
8. Review the risk warning and acknowledge it.
9. Select **Create as a plugin**.
10. Review the discovered tools and metadata. If the tool scan does not finish, see the troubleshooting table below.

## Publish it for the workspace

Only admins and owners can publish a custom app.

1. Open the **Admin console** for the workspace.
2. Go to **Plugins → Manage Legacy Apps**.
3. Open **Drafts**.
4. Select the wallee app and choose **Publish**.
5. Review the safety warnings, especially for write actions.
6. In the publish dialog, use **Configure Actions** to choose which tools the app may use, and **Configure Access** to choose which groups can use it.
7. Publish.

After publication, users can find the app under **Settings → Plugins** or by typing `@` in a conversation.

## Use it

1. Open a new conversation.
2. Type `@` in the prompt box.
3. Select **wallee**.
4. If prompted, sign in to wallee and choose the space.
5. Ask a read-only question first:

   > Show my last five transactions.

6. Then try a report:

   > Revenue per terminal last month, exported to Excel.

## Why this path does not use the token helper

ChatGPT completes OAuth against an allowlisted callback and stores/refreshes its own credentials. The token helper in [`setup.md`](setup.md) exists only for **local CLI/IDE clients** whose loopback callbacks wallee currently rejects with `invalid_redirect_uri`. Do not run that helper for ChatGPT.

If the connection drops after the original authorization expires, the workspace may need refresh-token support from wallee. Reauthenticate and confirm with wallee support before treating it as a client bug.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| No **Add custom MCP server** option | Plan or role does not allow it | Use a Business/Enterprise/Edu workspace with admin or developer permission. |
| Tool scan fails | Endpoint unreachable or OAuth incomplete | Confirm the endpoint is public HTTPS on port 443 and the OAuth flow completed. |
| App published but not visible | Access restricted to groups | Check **Configure Access** and the workspace app settings. |
| Connection drops after a while | No refresh token, or the token expired | Reauthenticate; confirm refresh-token support with wallee. |
| Write actions unavailable | Actions not enabled for the app | Check **Configure Actions** in the publish dialog. |

## Remove or reconnect

- **User:** remove the app from **Settings → Plugins**, or stop selecting it in conversations.
- **Admin:** unpublish or delete the app in the Admin console.
- **Reconnect:** start the app again and complete the wallee sign-in.
