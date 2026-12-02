# Code Archaeology Healer (`cah`)

Code Archaeology Healer performs bounded, lexical analysis of JavaScript ES modules and CommonJS projects. It identifies dependency cycles, broken relative Markdown links, potential orphaned exports, and dependency impact around a selected file. It reports findings and reversible remediation ideas; it does not edit the inspected workspace.

## Capabilities

- `scan-rot` scans a directory for cycles, broken Markdown links, possible orphan exports, and dynamic imports that cannot be determined statically.
- `blast-radius` follows local imports to report the upstream and downstream dependency impact of one file.
- `report` combines the scan with an optional file-specific blast-radius analysis.

The analyzer is lexical, not a TypeScript compiler or JavaScript runtime. Treat confirmed cycles and broken links as static findings; treat unreferenced exports as candidates for review. Dynamic `import(expr)` and `require(expr)` expressions are reported as `[NO DETERMINABLE]` rather than guessed.

## CLI

Requires Node.js 18 or newer. The package has no runtime dependencies.

```sh
node bin/cah.mjs scan-rot <directory>
node bin/cah.mjs blast-radius <directory> <relative-file>
node bin/cah.mjs report <directory> [relative-file]
npm test
```

The CLI prints JSON. `npm test` runs the native Node.js test runner over `tests/*.test.mjs`.

## MCP tools

The stdio server is configured in `mcp_config.json` and exposes:

| Tool                     | Purpose                                      |
| ------------------------ | -------------------------------------------- |
| `cah_scan_rot`           | Read-only directory scan.                    |
| `cah_blast_radius`       | Read-only impact analysis for a target file. |
| `cah_archaeology_report` | Combined scan and optional impact report.    |

Each tool is annotated as non-destructive and read-only. Filesystem access is confined to the declared workspace; path traversal outside it is rejected. MCP requests accept `target_dir` and optional `workspace_dir`, with `target_file` required for blast-radius analysis.

## Repository map

- `bin/cah.mjs` — CLI entry point.
- `lib/archaeology-core.cjs` — static analysis implementation shared by the CLI and MCP server.
- `mcp/server.cjs` — JSON-RPC stdio MCP server and tool schemas.
- `rules/AGENTS.md` — behavioral and safety constraints.
- `tests/` — Node.js tests.
- `plugin.json`, `.codex-plugin/`, and `skills/` — host/plugin metadata and reusable agent guidance.

The analyzer does not execute target code, guarantee type-aware resolution, or decide that a heuristic candidate is a defect. Review each recommendation before making a separate, authorized code change.
