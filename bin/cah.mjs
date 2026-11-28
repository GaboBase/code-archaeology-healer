#!/usr/bin/env node
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { scanRot, computeBlastRadius, generateArchaeologyReport } = require('../lib/archaeology-core.cjs');

const [cmd, targetDir, targetFile] = process.argv.slice(2);
if (!cmd || !targetDir) {
  console.log('Usage: cah <scan-rot|blast-radius|report> <dir> [file]');
  process.exit(0);
}
if (cmd === 'scan-rot') console.log(JSON.stringify(scanRot(targetDir), null, 2));
else if (cmd === 'blast-radius') console.log(JSON.stringify(computeBlastRadius(targetDir, targetFile), null, 2));
else if (cmd === 'report') console.log(JSON.stringify(generateArchaeologyReport(targetDir, targetFile || null), null, 2));
else { console.error(`Unknown command: ${cmd}`); process.exit(2); }
