'use strict';

const fs = require('node:fs');
const path = require('node:path');

const CODE_EXTS = new Set(['.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx']);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.next', 'coverage']);

function resolveSafeDir(targetDir, workspaceDir) {
  const base = workspaceDir ? path.resolve(workspaceDir) : path.resolve(targetDir);
  const resolved = path.resolve(targetDir);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error(`Path traversal blocked: "${targetDir}" escapes workspace_dir "${base}"`);
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Directory not found: "${resolved}"`);
  }
  return { base, resolved };
}

function walkRepoFiles(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRepoFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function resolveImportTarget(fromFile, spec, rootDir) {
  if (!spec || (!spec.startsWith('.') && !spec.startsWith('/'))) return null;
  const baseDir = path.dirname(fromFile);
  const candidate = spec.startsWith('/') ? path.join(rootDir, spec) : path.resolve(baseDir, spec);
  const trials = [
    candidate,
    ...Array.from(CODE_EXTS).map((ext) => `${candidate}${ext}`),
    ...Array.from(CODE_EXTS).map((ext) => path.join(candidate, `index${ext}`))
  ];
  for (const t of trials) {
    if (fs.existsSync(t) && fs.statSync(t).isFile()) {
      return path.relative(rootDir, t).replace(/\\/g, '/');
    }
  }
  return null;
}

function buildLexicalGraph(rootDir) {
  const allFiles = walkRepoFiles(rootDir);
  const codeFiles = allFiles.filter((f) => CODE_EXTS.has(path.extname(f).toLowerCase()));
  const mdFiles = allFiles.filter((f) => path.extname(f).toLowerCase() === '.md');

  const graph = new Map();
  const reverse = new Map();
  const dynamicSites = [];
  const todoMarkers = [];
  const brokenMdLinks = [];

  for (const f of codeFiles) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    graph.set(rel, new Set());
    if (!reverse.has(rel)) reverse.set(rel, new Set());
  }

  const staticImportRe = /(?:import\s+(?:[\s\S]*?from\s+)?['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)|export\s+[\s\S]*?from\s+['"]([^'"]+)['"])/g;
  const dynamicImportRe = /(?:import\(\s*[^'"`\s)]+[^)]*\)|require\(\s*[^'"`\s)]+[^)]*\))/g;
  const todoRe = /\b(TODO|FIXME|HACK|XXX)\b[:\s-]*(.*)/g;

  for (const f of codeFiles) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    const content = fs.readFileSync(f, 'utf8');

    let m;
    staticImportRe.lastIndex = 0;
    while ((m = staticImportRe.exec(content)) !== null) {
      const spec = m[1] || m[2] || m[3];
      const target = resolveImportTarget(f, spec, rootDir);
      if (target && graph.has(target)) {
        graph.get(rel).add(target);
        reverse.get(target).add(rel);
      }
    }

    dynamicImportRe.lastIndex = 0;
    while ((m = dynamicImportRe.exec(content)) !== null) {
      dynamicSites.push({ file: rel, expression: m[0].slice(0, 80), status: '[NO DETERMINABLE]' });
    }

    todoRe.lastIndex = 0;
    while ((m = todoRe.exec(content)) !== null) {
      todoMarkers.push({ file: rel, tag: m[1], note: m[2].trim().slice(0, 120) });
    }
  }

  const mdLinkRe = /\[[^\]]*\]\(([^)#\s]+)(?:#[^)]*)?\)/g;
  for (const md of mdFiles) {
    const rel = path.relative(rootDir, md).replace(/\\/g, '/');
    const dir = path.dirname(md);
    const content = fs.readFileSync(md, 'utf8');
    let m;
    mdLinkRe.lastIndex = 0;
    while ((m = mdLinkRe.exec(content)) !== null) {
      const target = m[1].trim();
      if (/^(https?:|mailto:|file:|#)/.test(target)) continue;
      const resolved = path.resolve(dir, target);
      if (!fs.existsSync(resolved)) {
        brokenMdLinks.push({ file: rel, target });
      }
    }
  }

  return { codeFiles, graph, reverse, dynamicSites, todoMarkers, brokenMdLinks };
}

function findCircularDependencies(graph) {
  const cycles = [];
  const visited = new Set();
  const stack = new Set();
  const pathList = [];

  function dfs(node) {
    visited.add(node);
    stack.add(node);
    pathList.push(node);
    for (const next of graph.get(node) || []) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (stack.has(next)) {
        const idx = pathList.indexOf(next);
        cycles.push([...pathList.slice(idx), next]);
      }
    }
    pathList.pop();
    stack.delete(node);
  }

  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node);
  }
  return cycles;
}

function scanRot(targetDir, { workspaceDir } = {}) {
  const { resolved } = resolveSafeDir(targetDir, workspaceDir);
  const { codeFiles, graph, reverse, dynamicSites, todoMarkers, brokenMdLinks } = buildLexicalGraph(resolved);
  const circularDependencies = findCircularDependencies(graph);

  const orphanCandidates = [];
  for (const [file, callers] of reverse.entries()) {
    const isEntry = /(^|\/)(index|main|server|cli|app)\.[cm]?[jt]sx?$|\.test\.[cm]?[jt]sx?$/i.test(file);
    if (!isEntry && callers.size === 0) {
      orphanCandidates.push({
        file,
        classification: dynamicSites.length > 0 ? 'HEURISTIC_CANDIDATE' : 'UNREFERENCED_STATIC'
      });
    }
  }

  return {
    ok: true,
    mode: 'lexical-static-es-cjs',
    root: resolved,
    scannedCodeFiles: codeFiles.length,
    confirmed: {
      circularDependencies,
      brokenMdLinks
    },
    heuristic: {
      orphanCandidates,
      todoMarkers
    },
    indeterminate: dynamicSites
  };
}

function computeBlastRadius(targetDir, targetFile, { workspaceDir } = {}) {
  const { resolved } = resolveSafeDir(targetDir, workspaceDir);
  const fullTarget = path.resolve(resolved, targetFile);
  if (fullTarget !== resolved && !fullTarget.startsWith(resolved + path.sep)) {
    throw new Error(`Path traversal blocked for targetFile: "${targetFile}"`);
  }
  const relTarget = path.relative(resolved, fullTarget).replace(/\\/g, '/');
  const { graph, reverse } = buildLexicalGraph(resolved);

  if (!graph.has(relTarget)) {
    return { ok: false, error: `Target code file not indexed: "${relTarget}"` };
  }

  const upstream = new Set();
  const qUp = [relTarget];
  while (qUp.length > 0) {
    const cur = qUp.shift();
    for (const caller of reverse.get(cur) || []) {
      if (!upstream.has(caller) && caller !== relTarget) {
        upstream.add(caller);
        qUp.push(caller);
      }
    }
  }

  const downstream = new Set();
  const qDown = [relTarget];
  while (qDown.length > 0) {
    const cur = qDown.shift();
    for (const dep of graph.get(cur) || []) {
      if (!downstream.has(dep) && dep !== relTarget) {
        downstream.add(dep);
        qDown.push(dep);
      }
    }
  }

  return {
    ok: true,
    root: resolved,
    targetFile: relTarget,
    upstreamImpactedCount: upstream.size,
    upstreamImpacted: Array.from(upstream).sort(),
    downstreamDependenciesCount: downstream.size,
    downstreamDependencies: Array.from(downstream).sort(),
    riskLevel: upstream.size >= 5 ? 'HIGH' : upstream.size >= 2 ? 'MEDIUM' : 'LOW'
  };
}

function generateArchaeologyReport(targetDir, targetFile = null, options = {}) {
  const rot = scanRot(targetDir, options);
  const blast = targetFile ? computeBlastRadius(targetDir, targetFile, options) : null;
  const recommendations = [];

  for (const cycle of rot.confirmed.circularDependencies) {
    recommendations.push({
      severity: 'HIGH',
      issue: `Circular dependency: ${cycle.join(' -> ')}`,
      reversibleAction: 'Extract shared contract/types into a lower-layer module to restore acyclic DAG.',
      validation: 'Re-run cah_scan_rot and module test suite.'
    });
  }
  for (const link of rot.confirmed.brokenMdLinks) {
    recommendations.push({
      severity: 'MEDIUM',
      issue: `Broken relative Markdown link "${link.target}" in ${link.file}`,
      reversibleAction: 'Update relative path to canonical target file.',
      validation: 'Re-run cah_scan_rot.'
    });
  }

  return {
    ok: true,
    readOnly: true,
    rot,
    blastRadius: blast,
    recommendations
  };
}

module.exports = {
  scanRot,
  computeBlastRadius,
  generateArchaeologyReport
};
