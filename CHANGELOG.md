# Changelog

## Unreleased

- Put a self-contained **Claude web or Desktop** path at the top of the README, and state in `claude-app.md` that its steps need no helper, token, config edit or rules file. Token-related warnings now point only to the Claude Code and CLI/IDE path.
- Retitle the local-agent prompt, point the test mirror at staging and the test raw URL, and keep the official target separate.
- Set the README paste prompt to the test raw URL with `production`, and remove the test-repo banner and staging note from the README.
- No changes to `setup.md`, the auth helper or the guarded-write rules.

## 1.0.5 — 2026-12-01

- Make the client choice a mandatory first question in `setup.md`, with an explicit Claude Code branch: the Claude app's Settings → Connectors does not configure Claude Code.
- Add the same pre-flight check to the English and German onboarding prompts.

## 1.0.4 — 2026-12-01

- Mark the repository as a test mirror, not official wallee documentation, in the README and `SECURITY.md`.
- Add a **Review before running** step to `setup.md`: syntax check, `--help`, and a metadata-only `start --dry-run` before the helper can register a client.
- Make the rules-file append explicitly optional and consent-based.

## 1.0.3 — 2026-12-01

- Make the local CLI/IDE scope the first thing in `setup.md`: the title, a STOP banner and the audience line now route Claude web/Desktop and ChatGPT to their connector UI.
- Add `setup-instructions/chatgpt-app.md` with the native **Plugins → Add custom MCP server** path.
- Update the README and onboarding prompt so hosted apps are never offered the token workaround.

## 1.0.2 — 2026-12-01

- Add `setup-instructions/claude-app.md` with the native **Settings → Connectors** path for Claude web and Claude Desktop.
- Add a **Choose your path** branch at the top of `setup.md`, routing Claude app and ChatGPT users to their connector UI instead of the token workaround.
- Clarify that the token flow is only for local CLI/IDE clients such as Claude Code.

## 1.0.1 — 2026-12-01

- Add `SECURITY.md` with the threat model, token-storage risks, the `claude.ai` callback rationale and the production recommendation.
- Add `SHA256SUMS` and a checksum-verification step so an agent can prove it downloaded the full document rather than a summary.
- Add a security trade-offs section to `setup.md`.

## 1.0.0 — 2026-12-01

- Initial public version.
- `setup-instructions/setup.md`: agent-executable setup for Claude Code, Codex CLI, Cursor, VS Code + Copilot, Gemini CLI, OpenCode, Kiro, Cline, Windsurf, Goose, Pi, and any stdio MCP client via `mcp-remote`.
- `setup-instructions/setup-troubleshooting.md`: per-step error handling and client logs.
- `rules/wallee-mcp-rules.md`: guarded-write rules for payment actions.
- `scripts/wallee-mcp-auth.mjs`: OAuth 2.1 + PKCE helper with `start`, `finish`, `verify`, `status`, and manifest-based token renewal.
- `test/`: mock OAuth/MCP server and end-to-end tests for the helper.
