import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";

/**
 * Minimal mock of the wallee OAuth 2.1 + MCP surface.
 *
 * It implements just enough for the helper's start/finish/verify flow:
 *   - RFC 9728 protected-resource metadata
 *   - RFC 8414 authorization-server metadata
 *   - dynamic client registration
 *   - authorization-code + PKCE S256
 *   - streamable HTTP MCP initialize + tools/list
 *
 * No external dependencies. Listens on an ephemeral loopback port.
 */
export async function startMockServer() {
  const state = {
    clients: new Map(),
    codes: new Map(),
    token: null,
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    let body = "";
    for await (const chunk of req) body += chunk;

    const sendJson = (status, payload) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };

    if (url.pathname === "/.well-known/oauth-protected-resource") {
      return sendJson(200, {
        authorization_servers: [origin],
        resource: `${origin}/mcp`,
        bearer_methods_supported: ["header"],
      });
    }

    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return sendJson(200, {
        issuer: origin,
        authorization_endpoint: `${origin}/oauth2/authorize`,
        token_endpoint: `${origin}/oauth2/token`,
        registration_endpoint: `${origin}/connect/register`,
        jwks_uri: `${origin}/oauth2/jwks`,
        grant_types_supported: ["authorization_code"],
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }

    if (url.pathname === "/connect/register" && req.method === "POST") {
      const parsed = body ? JSON.parse(body) : {};
      const clientId = `mock-client-${randomBytes(6).toString("hex")}`;
      state.clients.set(clientId, { redirectUris: parsed.redirect_uris ?? [] });
      return sendJson(201, {
        client_id: clientId,
        client_name: parsed.client_name ?? "mock",
        redirect_uris: parsed.redirect_uris ?? [],
        grant_types: parsed.grant_types ?? ["authorization_code"],
        token_endpoint_auth_method: "none",
      });
    }

    if (url.pathname === "/oauth2/authorize") {
      const clientId = url.searchParams.get("client_id");
      const redirectUri = url.searchParams.get("redirect_uri");
      const stateParam = url.searchParams.get("state");
      const challenge = url.searchParams.get("code_challenge");
      const client = state.clients.get(clientId);

      if (!client) return sendJson(400, { error: "invalid_client" });
      if (!client.redirectUris.includes(redirectUri)) {
        return sendJson(400, { error: "invalid_redirect_uri" });
      }
      if (!challenge) return sendJson(400, { error: "invalid_request", error_description: "missing PKCE" });

      const code = `mock-code-${randomBytes(8).toString("hex")}`;
      state.codes.set(code, {
        clientId,
        redirectUri,
        challenge,
        expiresAt: Date.now() + 60_000,
      });

      const location = new URL(redirectUri);
      location.searchParams.set("code", code);
      if (stateParam) location.searchParams.set("state", stateParam);
      res.writeHead(302, { location: location.href });
      return res.end();
    }

    if (url.pathname === "/oauth2/token" && req.method === "POST") {
      const params = new URLSearchParams(body);
      const code = params.get("code");
      const record = state.codes.get(code);

      if (!record || record.expiresAt < Date.now()) {
        return sendJson(400, { error: "invalid_grant" });
      }
      if (params.get("client_id") !== record.clientId) {
        return sendJson(400, { error: "invalid_client" });
      }
      if (params.get("redirect_uri") !== record.redirectUri) {
        return sendJson(400, { error: "invalid_grant", error_description: "redirect_uri mismatch" });
      }

      const verifier = params.get("code_verifier");
      if (!verifier) {
        return sendJson(400, { error: "invalid_request", error_description: "missing code_verifier" });
      }
      const computed = createHash("sha256").update(verifier).digest("base64url");
      if (computed !== record.challenge) {
        return sendJson(400, { error: "invalid_grant", error_description: "PKCE verification failed" });
      }

      state.codes.delete(code);
      state.token = `test-token-${randomBytes(12).toString("hex")}`;

      return sendJson(200, {
        access_token: state.token,
        token_type: "Bearer",
        expires_in: 43_200,
      });
    }

    if (url.pathname === "/mcp" && req.method === "POST") {
      if (req.headers.authorization !== `Bearer ${state.token}` || !state.token) {
        res.writeHead(401, {
          "content-type": "application/json",
          "www-authenticate": 'Bearer error="invalid_token"',
        });
        return res.end(JSON.stringify({ error: "invalid_token" }));
      }

      let message;
      try {
        message = JSON.parse(body);
      } catch {
        return sendJson(400, { error: "invalid_json" });
      }

      if (message.method === "initialize") {
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "mcp-session-id": "mock-session",
        });
        res.end(
          `event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: {
              protocolVersion: "2025-06-18",
              capabilities: { tools: {} },
              serverInfo: { name: "wallee-mock", version: "1.0.0" },
            },
          })}\n\n`,
        );
        return;
      }

      if (message.method === "notifications/initialized") {
        res.writeHead(202);
        return res.end();
      }

      if (message.method === "tools/list") {
        return sendJson(200, {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            tools: [
              { name: "search_transactions", description: "Search transactions" },
              { name: "get_transaction", description: "Get one transaction" },
              { name: "create_refund", description: "Refund a transaction" },
            ],
          },
        });
      }

      return sendJson(404, { error: "method_not_found" });
    }

    sendJson(404, { error: "not_found", path: url.pathname });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;

  return {
    origin,
    getToken: () => state.token,
    close: () =>
      new Promise((resolve, reject) => {
        if (typeof server.closeAllConnections === "function") server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
