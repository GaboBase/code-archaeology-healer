#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { scanRot, computeBlastRadius, generateArchaeologyReport } = require('../lib/archaeology-core.cjs');

const PLUGIN_ROOT = path.resolve(__dirname, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8'));
const VERSION = PKG.version || '1.0.0';
const READ_ONLY_ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TOOLS = [
  {
    name: 'cah_scan_rot',
    description: 'Scan a directory using lexical ES/CJS static analysis for circular dependencies, broken Markdown links, orphan candidates, and dynamic [NO DETERMINABLE] imports (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      required: ['target_dir'],
      properties: {
        target_dir: { type: 'string' },
        workspace_dir: { type: 'string' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'cah_blast_radius',
    description: 'Compute transitive upstream and downstream blast radius for a target code file (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      required: ['target_dir', 'target_file'],
      properties: {
        target_dir: { type: 'string' },
        target_file: { type: 'string' },
        workspace_dir: { type: 'string' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'cah_archaeology_report',
    description: 'Generate a reversible read-only archaeology & healing report combining rot scan and optional blast radius (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      required: ['target_dir'],
      properties: {
        target_dir: { type: 'string' },
        target_file: { type: 'string' },
        workspace_dir: { type: 'string' }
      },
      additionalProperties: false
    }
  }
];

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function handleRequest(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (id === undefined || id === null) return;

  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || '2025-03-26',
        serverInfo: { name: 'code-archaeology-healer', version: VERSION },
        capabilities: { tools: { listChanged: false } }
      }
    });
  }
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    try {
      let data;
      if (name === 'cah_scan_rot') {
        data = scanRot(args.target_dir, { workspaceDir: args.workspace_dir });
      } else if (name === 'cah_blast_radius') {
        data = computeBlastRadius(args.target_dir, args.target_file, { workspaceDir: args.workspace_dir });
      } else if (name === 'cah_archaeology_report') {
        data = generateArchaeologyReport(args.target_dir, args.target_file || null, { workspaceDir: args.workspace_dir });
      } else {
        return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
      }
      return send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], isError: data.ok === false }
      });
    } catch (err) {
      return send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify({ ok: false, error: err.message }) }], isError: true }
      });
    }
  }
  return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    try { handleRequest(JSON.parse(line)); } catch (err) {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } });
    }
  }
});
process.stdin.on('end', () => {
  if (buf.trim()) {
    try { handleRequest(JSON.parse(buf.trim())); } catch {}
  }
  process.stdout.end(() => process.exit(0));
});
process.stdin.resume();
