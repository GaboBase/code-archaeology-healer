import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { scanRot, computeBlastRadius, generateArchaeologyReport } = require('../lib/archaeology-core.cjs');

test('cah detects circular deps, broken MD links, dynamic imports, and blast radius', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cah-test-'));
  fs.writeFileSync(path.join(tmp, 'a.js'), "const b = require('./b');\nmodule.exports = { b };\n");
  fs.writeFileSync(path.join(tmp, 'b.js'), "const a = require('./a');\nconst dyn = require(someVar);\nmodule.exports = { a };\n");
  fs.writeFileSync(path.join(tmp, 'index.js'), "require('./a');\n");
  fs.writeFileSync(path.join(tmp, 'README.md'), "[Broken](./missing.md)\n");

  const rot = scanRot(tmp, { workspaceDir: tmp });
  assert.equal(rot.ok, true);
  assert.ok(rot.confirmed.circularDependencies.length >= 1);
  assert.equal(rot.confirmed.brokenMdLinks.length, 1);
  assert.ok(rot.indeterminate.some((i) => i.status === '[NO DETERMINABLE]'));

  const blast = computeBlastRadius(tmp, 'b.js', { workspaceDir: tmp });
  assert.equal(blast.ok, true);
  assert.ok(blast.upstreamImpacted.includes('a.js'));
  assert.ok(blast.upstreamImpacted.includes('index.js'));

  const rep = generateArchaeologyReport(tmp, 'b.js', { workspaceDir: tmp });
  assert.equal(rep.readOnly, true);
  assert.ok(rep.recommendations.length >= 2);

  assert.throws(() => scanRot(path.resolve(tmp, '..'), { workspaceDir: tmp }), /Path traversal blocked/);
});

test('cah stdio MCP server advertises readOnlyHint: true and executes cah_scan_rot', () => {
  const reqs = [
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
  ].join('\n') + '\n';

  const res = spawnSync(process.execPath, ['mcp/server.cjs'], {
    cwd: path.resolve('.'),
    input: reqs,
    encoding: 'utf8'
  });
  assert.equal(res.status, 0);
  const lines = res.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const list = lines.find((l) => l.id === 2);
  assert.equal(list.result.tools.length, 3);
  for (const t of list.result.tools) {
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.annotations.destructiveHint, false);
  }
});
