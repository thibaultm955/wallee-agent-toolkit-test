import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startMockServer } from "./mock-server.mjs";

const execFileAsync = promisify(execFile);
const HELPER = fileURLToPath(new URL("../scripts/wallee-mcp-auth.mjs", import.meta.url));

async function run(args) {
  try {
    const result = await execFileAsync(process.execPath, [HELPER, ...args], {
      env: { ...process.env, NO_COLOR: "1" },
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    return {
      code: typeof error.code === "number" ? error.code : 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), "wallee-auth-test-"));
}

async function startAndFinish(mock, dir, extraFinishArgs = []) {
  const stateFile = join(dir, "state.json");
  const headerFile = join(dir, "header.txt");
  const rawFile = join(dir, "raw.txt");

  const start = await run([
    "start",
    "--url", `${mock.origin}/mcp`,
    "--redirect-uri", `${mock.origin}/callback`,
    "--state-file", stateFile,
    "--allow-localhost",
    "--json",
  ]);
  assert.equal(start.code, 0, start.stderr);
  const startJson = JSON.parse(start.stdout);

  const authorize = await fetch(startJson.authorization_url, { redirect: "manual" });
  assert.equal(authorize.status, 302);
  const redirectUrl = authorize.headers.get("location");
  assert.ok(redirectUrl, "authorization redirect must include a Location header");

  const finish = await run([
    "finish",
    "--state-file", stateFile,
    "--redirect-url", redirectUrl,
    "--token-file", headerFile,
    "--raw-token-file", rawFile,
    "--allow-localhost",
    "--json",
    ...extraFinishArgs,
  ]);

  return { startJson, redirectUrl, finish, headerFile, rawFile };
}

test("start → finish stores the token and updates the manifest", async (t) => {
  const mock = await startMockServer();
  const dir = tempDir();
  t.after(async () => {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const configPath = join(dir, "client-config.json");
  const manifestPath = join(dir, "manifest.json");
  const oldToken = "old-token-123";

  writeFileSync(join(dir, "raw.txt"), oldToken);
  writeFileSync(
    configPath,
    JSON.stringify(
      {
        mcpServers: {
          wallee: {
            url: `${mock.origin}/mcp`,
            headers: { Authorization: `Bearer ${oldToken}` },
          },
          other: { url: "https://example.com/mcp" },
        },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    manifestPath,
    JSON.stringify({
      version: 1,
      clients: [{ name: "Test Client", config: configPath, token_location: "headers.Authorization" }],
    }),
  );

  const { finish, headerFile, rawFile } = await startAndFinish(mock, dir, [
    "--manifest", manifestPath,
    "--update-manifest",
  ]);

  assert.equal(finish.code, 0, finish.stderr);
  const finishJson = JSON.parse(finish.stdout);
  assert.equal(finishJson.server_url, `${mock.origin}/mcp`);
  assert.equal(finishJson.manifest_updates.updated.length, 1);
  assert.equal(finishJson.manifest_updates.updated[0], configPath);

  const token = mock.getToken();
  assert.ok(token);
  assert.equal(readFileSync(headerFile, "utf8"), `Bearer ${token}`);
  assert.equal(readFileSync(rawFile, "utf8"), token);

  const config = JSON.parse(readFileSync(configPath, "utf8"));
  assert.equal(config.mcpServers.wallee.headers.Authorization, `Bearer ${token}`);
  assert.equal(config.mcpServers.other.url, "https://example.com/mcp");
  assert.ok(
    readdirSync(dir).some((file) => file.startsWith("client-config.json.bak.")),
    "renewal must write a backup before changing the config",
  );

  const verify = await run([
    "verify",
    "--url", `${mock.origin}/mcp`,
    "--token-file", headerFile,
    "--json",
  ]);
  assert.equal(verify.code, 0, verify.stderr);
  const verified = JSON.parse(verify.stdout);
  assert.equal(verified.tool_count, 3);
  assert.equal(verified.server.name, "wallee-mock");
  assert.deepEqual(
    verified.tools.map((tool) => tool.name),
    ["search_transactions", "get_transaction", "create_refund"],
  );

  const status = await run(["status", "--token-file", headerFile, "--json"]);
  assert.equal(status.code, 0, status.stderr);
  const statusJson = JSON.parse(status.stdout);
  assert.equal(statusJson.jwt, false);
});

test("finish rejects a callback with a different state", async (t) => {
  const mock = await startMockServer();
  const dir = tempDir();
  t.after(async () => {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const stateFile = join(dir, "state.json");
  const start = await run([
    "start",
    "--url", `${mock.origin}/mcp`,
    "--redirect-uri", `${mock.origin}/callback`,
    "--state-file", stateFile,
    "--allow-localhost",
    "--json",
  ]);
  assert.equal(start.code, 0, start.stderr);
  const startJson = JSON.parse(start.stdout);

  const authorize = await fetch(startJson.authorization_url, { redirect: "manual" });
  const tampered = new URL(authorize.headers.get("location"));
  tampered.searchParams.set("state", "wrong-state");

  const finish = await run([
    "finish",
    "--state-file", stateFile,
    "--redirect-url", tampered.href,
    "--allow-localhost",
    "--json",
  ]);

  assert.notEqual(finish.code, 0);
  assert.match(finish.stderr, /State mismatch/);
});

test("start refuses a non-wallee host", async () => {
  const result = await run(["start", "--url", "https://example.com/mcp", "--json"]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /Refusing to use/);
});

test("update-manifest is skipped, not fatal, when the manifest is missing", async (t) => {
  const mock = await startMockServer();
  const dir = tempDir();
  t.after(async () => {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const { finish } = await startAndFinish(mock, dir, [
    "--manifest", join(dir, "missing-manifest.json"),
    "--update-manifest",
  ]);

  assert.equal(finish.code, 0, finish.stderr);
  const finishJson = JSON.parse(finish.stdout);
  assert.ok(Array.isArray(finishJson.manifest_updates.skipped));
  assert.equal(finishJson.manifest_updates.skipped.length, 1);
  assert.equal(finishJson.manifest_updates.updated.length, 0);
});

test("verify returns a readable 401 for a bad token", async (t) => {
  const mock = await startMockServer();
  const dir = tempDir();
  t.after(async () => {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const badToken = join(dir, "bad.txt");
  writeFileSync(badToken, "Bearer not-a-real-token");

  const result = await run([
    "verify",
    "--url", `${mock.origin}/mcp`,
    "--token-file", badToken,
    "--json",
  ]);

  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /401/);
});

test("state files are removed after a successful exchange", async (t) => {
  const mock = await startMockServer();
  const dir = tempDir();
  t.after(async () => {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const { finish } = await startAndFinish(mock, dir);
  assert.equal(finish.code, 0, finish.stderr);
  assert.equal(existsSync(join(dir, "state.json")), false);
});
