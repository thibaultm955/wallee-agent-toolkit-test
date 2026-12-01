# Changelog

## 1.0.0 — 2026-12-01

- Initial public version.
- `setup-instructions/setup.md`: agent-executable setup for Claude Code, Codex CLI, Cursor, VS Code + Copilot, Gemini CLI, OpenCode, Kiro, Cline, Windsurf, Goose, Pi, and any stdio MCP client via `mcp-remote`.
- `setup-instructions/setup-troubleshooting.md`: per-step error handling and client logs.
- `rules/wallee-mcp-rules.md`: guarded-write rules for payment actions.
- `scripts/wallee-mcp-auth.mjs`: OAuth 2.1 + PKCE helper with `start`, `finish`, `verify`, `status`, and manifest-based token renewal.
- `test/`: mock OAuth/MCP server and end-to-end tests for the helper.
