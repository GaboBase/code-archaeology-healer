# Code Archaeology Healer (`cah`) — Governing Rules

- All `cah_*` MCP tools and CLI commands are **strictly read-only** (`readOnlyHint: true, destructiveHint: false`). Never mutate workspace files automatically.
- Distinguish **confirmed static findings** (verified circular dependencies, broken relative Markdown links) from **heuristic candidates** (unreferenced exports) and **`[NO DETERMINABLE]`** (dynamic `import(expr)` / `require(expr)` expressions).
- Confine all filesystem reads strictly inside `workspace_dir` with path-traversal protection.
