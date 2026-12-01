#!/usr/bin/env node
/**
 * wallee-mcp-auth.mjs — authenticate any MCP client to the wallee MCP server.
 *
 * Why this exists
 * ---------------
 * The wallee MCP authorization server currently accepts authorization-code + PKCE
 * only. It does not advertise a refresh-token grant, and it only allows a small set
 * of hosted HTTPS redirect URIs. Local agents (Claude Code, Codex, Cursor, Gemini,
 * OpenCode, ...) send loopback redirects such as http://127.0.0.1:<port>/callback,
 * which wallee rejects with `invalid_redirect_uri` before sign-in even starts.
 *
 * This helper performs the same public-client PKCE flow through the one callback
 * wallee accepts today, then prints a bearer token that every MCP client can use
 * as an `Authorization` header.
 *
 * Commands
 * --------
 *   start    Register a public client and print the authorization URL.
 *   finish   Exchange the pasted redirect URL for an access token.
 *   verify   Call the MCP endpoint (initialize + tools/list) with the token.
 *   status   Show token expiry without calling the network.
 *
 * Typical agent flow
 * ------------------
 *   node wallee-mcp-auth.mjs start --json
 *   # user opens authorization_url, signs in, approves, copies the redirect URL
 *   node wallee-mcp-auth.mjs finish --redirect-url "<pasted>" --token-file ~/.wallee/wallee-mcp-token --json
 *   node wallee-mcp-auth.mjs verify --token-file ~/.wallee/wallee-mcp-token --json
 *
 * Security
 * --------
 * - No credentials are stored in this file.
 * - PKCE S256, single-use authorization codes, and a state check protect the flow.
 * - The state file contains only the PKCE verifier and client id; no token.
 * - Token files are written with mode 600. Treat them as passwords.
 * - `start` and `finish` refuse any host other than the wallee MCP hosts below.
 *
 * Requires Node.js 18 or newer.
 */

import { createHash, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const DEFAULT_SERVER_URL = "https://mcp.wallee.com/mcp";
// The only redirect URI wallee's MCP OAuth client accepts today. Override with
// --redirect-uri if wallee registers another one.
const DEFAULT_REDIRECT_URI = "https://claude.ai/api/mcp/auth_callback";
const ALLOWED_HOSTS = new Set(["mcp.wallee.com", "mcp.staging-wallee.com"]);
const STATE_TTL_MS = 15 * 60 * 1000;
const PROTOCOL_VERSION = "2025-06-18";

const HELP = `wallee-mcp-auth — connect any MCP client to the wallee MCP server

Usage:
  wallee-mcp-auth start   [--url <mcp-url>] [--redirect-uri <uri>] [--state-file <path>] [--dry-run] [--json]
  wallee-mcp-auth finish  --state-file <path> --redirect-url <url> [--token-file <path>] [--raw-token-file <path>] [--manifest <path>] [--update-manifest] [--print-token] [--json]
  wallee-mcp-auth verify  --token-file <path> [--url <mcp-url>] [--json]
  wallee-mcp-auth status  --token-file <path> [--json]
  wallee-mcp-auth         # interactive legacy mode (human at a terminal)

Options:
  --url             MCP endpoint. Default: ${DEFAULT_SERVER_URL}
                    Staging: https://mcp.staging-wallee.com/mcp
  --redirect-uri    OAuth callback. Default: ${DEFAULT_REDIRECT_URI}
  --state-file      Where to keep the PKCE state between start and finish.
                    Default: ~/.wallee/auth-state.json
  --token-file      Write the header value "Bearer <token>" (mode 600).
  --raw-token-file  Write the bare token (for env-var based clients such as Codex).
  --manifest        Install manifest listing client config files.
                    Default: ~/.wallee/install-manifest.json
  --update-manifest Replace the old token with the new one in every config file
                    listed in the manifest (finish only). Writes .bak files.
  --print-token     Include the token in JSON output. Off by default when a token file is written.
  --json            Machine-readable output.
  --dry-run         Discover metadata but do not register a client (start only).
  --allow-localhost Testing only: permit http://127.0.0.1 or http://localhost endpoints.
  --help            Show this help.

Examples:
  node wallee-mcp-auth.mjs start --json
  node wallee-mcp-auth.mjs finish --state-file ~/.wallee/auth-state.json \\
    --redirect-url "https://claude.ai/api/mcp/auth_callback?code=...&state=..." \\
    --token-file ~/.wallee/wallee-mcp-token --json
  node wallee-mcp-auth.mjs verify --token-file ~/.wallee/wallee-mcp-token --json
`;

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function base64url(buffer) {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pkce() {
  const verifier = base64url(randomBytes(48));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function expandHome(path) {
  if (!path) return path;
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

function ensureDirFor(filePath) {
  mkdirSync(dirname(filePath), { recursive: true });
}

function writePrivateFile(filePath, content) {
  ensureDirFor(filePath);
  writeFileSync(filePath, content, { mode: 0o600 });
  try {
    chmodSync(filePath, 0o600);
  } catch {
    // Windows and some filesystems do not support POSIX modes.
  }
}

function assertAllowedHost(serverUrl, { allowLocalhost = false } = {}) {
  const isLocal =
    allowLocalhost &&
    (serverUrl.hostname === "127.0.0.1" ||
      serverUrl.hostname === "localhost" ||
      serverUrl.hostname === "::1" ||
      serverUrl.hostname === "[::1]");
  if (isLocal) return;
  if (serverUrl.protocol !== "https:" || !ALLOWED_HOSTS.has(serverUrl.hostname)) {
    throw new Error(
      `Refusing to use ${serverUrl.origin}. Allowed hosts: ${[...ALLOWED_HOSTS].join(", ")}`,
    );
  }
}

async function getJson(url, init) {
  const response = await fetch(url, init);
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!response.ok) {
    const detail = typeof body === "string" ? body : JSON.stringify(body);
    throw new Error(`${init?.method ?? "GET"} ${url} -> ${response.status}: ${detail}`);
  }
  return body;
}

async function discover(serverUrl) {
  const origin = serverUrl.origin;
  // RFC 9728: try the path-specific document first, then the bare one.
  const candidates = [
    `${origin}/.well-known/oauth-protected-resource${serverUrl.pathname}`,
    `${origin}/.well-known/oauth-protected-resource`,
  ];
  let resource;
  let lastError;
  for (const candidate of candidates) {
    try {
      resource = await getJson(candidate);
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!resource) throw lastError;

  const issuer = resource.authorization_servers?.[0] ?? origin;
  const metadata = await getJson(`${issuer}/.well-known/oauth-authorization-server`);
  if (!metadata.registration_endpoint || !metadata.authorization_endpoint || !metadata.token_endpoint) {
    throw new Error(`Incomplete authorization server metadata at ${issuer}`);
  }
  return metadata;
}

async function registerClient(metadata, redirectUri) {
  return getJson(metadata.registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "wallee-agent-toolkit",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
}

function buildAuthorizeUrl(metadata, clientId, redirectUri, challenge, state) {
  const authorize = new URL(metadata.authorization_endpoint);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  authorize.searchParams.set("state", state);
  return authorize;
}

function defaultStateFile() {
  return join(homedir(), ".wallee", "auth-state.json");
}

function commandStart() {
  return (async () => {
    const serverUrl = new URL(argValue("--url", DEFAULT_SERVER_URL));
    const redirectUri = argValue("--redirect-uri", DEFAULT_REDIRECT_URI);
    const stateFile = expandHome(argValue("--state-file", defaultStateFile()));
    const jsonOnly = hasFlag("--json");
    assertAllowedHost(serverUrl, { allowLocalhost: hasFlag("--allow-localhost") });

    const metadata = await discover(serverUrl);
    const grantTypes = metadata.grant_types_supported ?? [];
    if (!grantTypes.includes("authorization_code")) {
      throw new Error(`Authorization server at ${serverUrl.origin} does not support authorization_code.`);
    }

    if (hasFlag("--dry-run")) {
      const payload = {
        server_url: serverUrl.href,
        authorization_endpoint: metadata.authorization_endpoint,
        token_endpoint: metadata.token_endpoint,
        registration_endpoint: metadata.registration_endpoint,
        grant_types_supported: grantTypes,
        redirect_uri: redirectUri,
        dry_run: true,
      };
      console.log(jsonOnly ? JSON.stringify(payload, null, 2) : `Metadata OK\n${JSON.stringify(payload, null, 2)}`);
      return;
    }

    const registration = await registerClient(metadata, redirectUri);
    if (!registration.client_id) {
      throw new Error("Registration response did not contain a client_id.");
    }

    const { verifier, challenge } = pkce();
    const state = base64url(randomBytes(16));
    const authorize = buildAuthorizeUrl(metadata, registration.client_id, redirectUri, challenge, state);

    writePrivateFile(
      stateFile,
      JSON.stringify(
        {
          server_url: serverUrl.href,
          redirect_uri: redirectUri,
          client_id: registration.client_id,
          code_verifier: verifier,
          state,
          created_at: new Date().toISOString(),
        },
        null,
        2,
      ),
    );

    const payload = {
      authorization_url: authorize.href,
      state_file: stateFile,
      redirect_uri: redirectUri,
      expires_in: Math.floor(STATE_TTL_MS / 1000),
      next: "Open authorization_url, sign in, approve, then pass the full redirect URL to `finish --redirect-url`.",
    };

    if (jsonOnly) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log("\n1. Open this URL and sign in to wallee:\n");
      console.log(authorize.href);
      console.log(`\n2. Keep this state file private (valid 15 minutes): ${stateFile}`);
      console.log("3. After approval, copy the full URL from the browser address bar.");
      console.log(`\nThen run:\n  node ${process.argv[1]} finish --state-file "${stateFile}" --redirect-url "<pasted URL>"\n`);
    }
  })();
}

function readStateFile(stateFile) {
  if (!existsSync(stateFile)) {
    throw new Error(`State file not found: ${stateFile}. Run \`start\` first.`);
  }
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  const age = Date.now() - Date.parse(state.created_at);
  if (!Number.isFinite(age) || age > STATE_TTL_MS) {
    throw new Error("The sign-in state expired (15 minutes). Run `start` again.");
  }
  if (!state.client_id || !state.code_verifier || !state.state || !state.redirect_uri) {
    throw new Error("The state file is incomplete. Run `start` again.");
  }
  return state;
}

function parseRedirectUrl(pasted, state) {
  let callback;
  try {
    callback = new URL(pasted);
  } catch {
    throw new Error("That is not a valid URL. Paste the full URL from the browser address bar.");
  }
  const expected = new URL(state.redirect_uri);
  if (callback.origin !== expected.origin || callback.pathname !== expected.pathname) {
    throw new Error(`The pasted URL does not match the redirect URI ${state.redirect_uri}.`);
  }
  if (callback.searchParams.get("state") !== state.state) {
    throw new Error("State mismatch: the pasted URL belongs to a different sign-in attempt.");
  }
  const oauthError = callback.searchParams.get("error");
  if (oauthError) {
    const description = callback.searchParams.get("error_description") ?? "";
    throw new Error(`Authorization failed: ${oauthError} ${description}`.trim());
  }
  const code = callback.searchParams.get("code");
  if (!code) {
    throw new Error("The pasted URL has no authorization code.");
  }
  return code;
}

function updateManifestConfigs(manifestPath, previousToken, newToken) {
  const result = { updated: [], skipped: [], errors: [] };
  if (!previousToken) {
    result.skipped.push({ file: manifestPath, reason: "no previous token to replace" });
    return result;
  }
  if (!existsSync(manifestPath)) {
    result.skipped.push({ file: manifestPath, reason: "manifest not found" });
    return result;
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    result.errors.push({ file: manifestPath, error: `cannot parse manifest: ${error.message}` });
    return result;
  }

  for (const client of manifest.clients ?? []) {
    const file = expandHome(client.config);
    if (!file) continue;
    if (!existsSync(file)) {
      result.skipped.push({ file, reason: "not found" });
      continue;
    }
    try {
      const text = readFileSync(file, "utf8");
      if (!text.includes(previousToken)) {
        result.skipped.push({ file, reason: "old token not present (already updated or indirect)" });
        continue;
      }
      const backup = `${file}.bak.${Date.now()}`;
      writePrivateFile(backup, text);
      writePrivateFile(file, text.split(previousToken).join(newToken));
      result.updated.push(file);
    } catch (error) {
      result.errors.push({ file, error: error.message });
    }
  }

  return result;
}

function commandFinish() {
  return (async () => {
    const stateFile = expandHome(argValue("--state-file", defaultStateFile()));
    const pasted = argValue("--redirect-url", "");
    const tokenFile = expandHome(argValue("--token-file", ""));
    const rawTokenFile = expandHome(argValue("--raw-token-file", ""));
    const manifestPath = expandHome(argValue("--manifest", join(homedir(), ".wallee", "install-manifest.json")));
    const updateManifest = hasFlag("--update-manifest");
    const printToken = hasFlag("--print-token");
    const jsonOnly = hasFlag("--json");

    if (!pasted) throw new Error("Missing --redirect-url.");

    // Capture the previous token before overwriting the files, so renewal can
    // rewrite only the client configs recorded by the installer.
    let previousToken = null;
    if (rawTokenFile && existsSync(rawTokenFile)) {
      previousToken = readFileSync(rawTokenFile, "utf8").trim();
    } else if (tokenFile && existsSync(tokenFile)) {
      previousToken = readFileSync(tokenFile, "utf8").trim().replace(/^Bearer\s+/i, "");
    }

    const state = readStateFile(stateFile);
    const serverUrl = new URL(state.server_url);
    assertAllowedHost(serverUrl, { allowLocalhost: hasFlag("--allow-localhost") });
    const code = parseRedirectUrl(pasted, state);

    const metadata = await discover(serverUrl);
    const tokenResponse = await getJson(metadata.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: state.redirect_uri,
        client_id: state.client_id,
        code_verifier: state.code_verifier,
      }),
    });

    const token = tokenResponse.access_token;
    if (!token) {
      throw new Error(`Token endpoint returned no access_token: ${JSON.stringify(tokenResponse)}`);
    }

    const expiresIn = Number(tokenResponse.expires_in ?? 0);
    const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;

    if (tokenFile) writePrivateFile(tokenFile, `Bearer ${token}`);
    if (rawTokenFile) writePrivateFile(rawTokenFile, token);
    try {
      rmSync(stateFile, { force: true });
    } catch {
      // Non-fatal.
    }

    let manifestUpdates = null;
    if (updateManifest) {
      manifestUpdates = updateManifestConfigs(manifestPath, previousToken, token);
    }

    const payload = {
      server_url: state.server_url,
      token_type: tokenResponse.token_type ?? "Bearer",
      expires_in: expiresIn || null,
      expires_at: expiresAt,
      token_file: tokenFile || null,
      raw_token_file: rawTokenFile || null,
    };
    if (manifestUpdates) payload.manifest_updates = manifestUpdates;
    if (printToken || (!tokenFile && !rawTokenFile)) payload.access_token = token;

    if (jsonOnly) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log("\nToken acquired.");
      console.log(`Expires: ${expiresIn ? `${expiresIn}s (${expiresAt})` : "unknown"}`);
      if (tokenFile) console.log(`Header value written to: ${tokenFile}`);
      if (rawTokenFile) console.log(`Raw token written to:   ${rawTokenFile}`);
      if (manifestUpdates) {
        console.log(`Config files updated: ${manifestUpdates.updated.length}`);
        for (const file of manifestUpdates.updated) console.log(`  - ${file}`);
        if (manifestUpdates.skipped.length) {
          console.log(`Config files skipped: ${manifestUpdates.skipped.length}`);
        }
        for (const error of manifestUpdates.errors) console.log(`  ! ${error.file}: ${error.error}`);
      }
      if (payload.access_token) console.log(`\nToken: ${payload.access_token}`);
      console.log("\nTreat the token as a password. Do not paste it into chat, tickets, or commits.");
    }
  })();
}

function readToken({ tokenFile, token }) {
  if (token) return token.replace(/^Bearer\s+/i, "").trim();
  if (process.env.WALLEE_MCP_TOKEN) return process.env.WALLEE_MCP_TOKEN.trim();
  if (tokenFile) {
    const value = readFileSync(expandHome(tokenFile), "utf8").trim();
    return value.replace(/^Bearer\s+/i, "");
  }
  throw new Error("Provide --token-file, --token, or WALLEE_MCP_TOKEN.");
}

function parseMcpBody(text, contentType) {
  if (contentType.includes("text/event-stream")) {
    const messages = [];
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n")
        .trim();
      if (!data) continue;
      try {
        messages.push(JSON.parse(data));
      } catch {
        // Ignore non-JSON SSE comments/heartbeats.
      }
    }
    if (!messages.length) throw new Error("MCP returned an empty event stream.");
    return messages;
  }
  return [JSON.parse(text)];
}

async function mcpRequest({ url, token, body, sessionId, expectResponse = true }) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": PROTOCOL_VERSION,
    authorization: `Bearer ${token}`,
  };
  if (sessionId) headers["mcp-session-id"] = sessionId;

  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await response.text();

  if (!response.ok) {
    throw new Error(
      `MCP ${body.method} -> ${response.status}: ${text || response.statusText}`,
    );
  }

  const nextSessionId = response.headers.get("mcp-session-id") || sessionId;
  if (!expectResponse || response.status === 202 || !text.trim()) {
    return { messages: [], sessionId: nextSessionId };
  }
  const messages = parseMcpBody(text, response.headers.get("content-type") ?? "");
  return { messages, sessionId: nextSessionId };
}

function decodeJwtPayload(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const json = Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function commandVerify() {
  return (async () => {
    const serverUrl = new URL(argValue("--url", DEFAULT_SERVER_URL));
    assertAllowedHost(serverUrl, { allowLocalhost: true });
    const tokenFile = argValue("--token-file", "");
    const token = readToken({ tokenFile, token: argValue("--token", "") });
    const jsonOnly = hasFlag("--json");

    const init = await mcpRequest({
      url: serverUrl.href,
      token,
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: "wallee-agent-toolkit", version: "1.0.0" },
        },
      },
    });

    const initMessage = init.messages.find((message) => message.id === 1) ?? init.messages[0];
    if (!initMessage?.result) {
      throw new Error(`Unexpected initialize response: ${JSON.stringify(initMessage)}`);
    }

    await mcpRequest({
      url: serverUrl.href,
      token,
      sessionId: init.sessionId,
      expectResponse: false,
      body: { jsonrpc: "2.0", method: "notifications/initialized" },
    });

    const tools = [];
    let cursor;
    for (let page = 0; page < 20; page += 1) {
      const listed = await mcpRequest({
        url: serverUrl.href,
        token,
        sessionId: init.sessionId,
        body: {
          jsonrpc: "2.0",
          id: 100 + page,
          method: "tools/list",
          params: cursor ? { cursor } : {},
        },
      });
      const message = listed.messages.find((entry) => entry.id === 100 + page) ?? listed.messages.at(-1);
      if (message?.error) throw new Error(`tools/list error: ${JSON.stringify(message.error)}`);
      const result = message?.result ?? {};
      tools.push(...(result.tools ?? []));
      cursor = result.nextCursor;
      if (!cursor) break;
    }

    const payload = {
      server_url: serverUrl.href,
      server: initMessage.result.serverInfo ?? null,
      protocol_version: initMessage.result.protocolVersion ?? null,
      tool_count: tools.length,
      tools: tools.map((tool) => ({ name: tool.name, description: tool.description ?? "" })),
    };

    if (jsonOnly) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(`Connected to ${payload.server?.name ?? "wallee"} (${payload.server?.version ?? "unknown"})`);
      console.log(`Protocol: ${payload.protocol_version ?? "unknown"}`);
      console.log(`Tools: ${payload.tool_count}`);
      for (const tool of payload.tools) console.log(`  - ${tool.name}`);
    }
  })();
}

function commandStatus() {
  return (async () => {
    const tokenFile = expandHome(argValue("--token-file", join(homedir(), ".wallee", "wallee-mcp-token")));
    const jsonOnly = hasFlag("--json");
    const raw = readFileSync(tokenFile, "utf8").trim();
    const token = raw.replace(/^Bearer\s+/i, "");
    const claims = decodeJwtPayload(token);
    const expiresAt = claims?.exp ? new Date(claims.exp * 1000).toISOString() : null;
    const expired = claims?.exp ? Date.now() >= claims.exp * 1000 : null;
    const payload = { token_file: tokenFile, expires_at: expiresAt, expired, jwt: Boolean(claims) };
    if (jsonOnly) console.log(JSON.stringify(payload, null, 2));
    else console.log(`${tokenFile}\nExpires: ${expiresAt ?? "unknown (opaque token)"}\nExpired: ${expired ?? "unknown"}`);
  })();
}

function commandInteractive() {
  return (async () => {
    const serverUrl = new URL(argValue("--url", DEFAULT_SERVER_URL));
    const redirectUri = argValue("--redirect-uri", DEFAULT_REDIRECT_URI);
    const tokenFile = expandHome(argValue("--token-file", ""));
    assertAllowedHost(serverUrl);

    const metadata = await discover(serverUrl);
    const registration = await registerClient(metadata, redirectUri);
    const { verifier, challenge } = pkce();
    const state = base64url(randomBytes(16));
    const authorize = buildAuthorizeUrl(metadata, registration.client_id, redirectUri, challenge, state);

    console.log("\n1. Open this URL and sign in to wallee:\n");
    console.log(authorize.href);
    console.log(
      "\n2. After approval the browser lands on claude.ai (it may show an error page — that is fine)." +
        "\n   Copy the FULL URL from the address bar and paste it below.\n",
    );

    const rl = createInterface({ input: stdin, output: stdout });
    const pasted = (await rl.question("Redirect URL: ")).trim();
    rl.close();

    const code = parseRedirectUrl(pasted, { redirect_uri: redirectUri, state });
    const tokenResponse = await getJson(metadata.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: registration.client_id,
        code_verifier: verifier,
      }),
    });

    const token = tokenResponse.access_token;
    if (!token) throw new Error(`Token endpoint returned no access_token: ${JSON.stringify(tokenResponse)}`);
    const expiresIn = Number(tokenResponse.expires_in ?? 0);
    const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : "unknown";

    console.error("Warning: the output below contains a bearer token. Treat it as a secret.");
    console.log("\nToken acquired.");
    console.log(`Expires: ${expiresIn ? `${expiresIn}s (${expiresAt})` : "unknown"}\n`);

    if (tokenFile) {
      writePrivateFile(tokenFile, `Bearer ${token}`);
      console.log(`Header value written to: ${tokenFile}`);
    }

    console.log("MCP client config (header style):\n");
    console.log(
      JSON.stringify(
        {
          mcpServers: {
            wallee: {
              url: serverUrl.href,
              headers: { Authorization: `Bearer ${token}` },
            },
          },
        },
        null,
        2,
      ),
    );
    console.log("\nEnvironment variable (raw token):\n");
    console.log(`export WALLEE_MCP_TOKEN=${JSON.stringify(token)}`);
    console.log("\nVerify with:\n  node " + process.argv[1] + " verify --token-file ~/.wallee/wallee-mcp-token");
  })();
}

async function main() {
  const command = process.argv[2];
  if (command === "--help" || command === "-h" || command === "help") {
    console.log(HELP);
    return;
  }
  if (command === "start") return commandStart();
  if (command === "finish") return commandFinish();
  if (command === "verify") return commandVerify();
  if (command === "status") return commandStatus();
  if (!command || command.startsWith("-")) return commandInteractive();
  console.error(`Unknown command: ${command}\n`);
  console.error(HELP);
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
