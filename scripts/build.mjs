import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  generateHeaders,
  generateRedirects,
  getProxyConfig,
  publicConfig,
} from './lib/proxy-config.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const siteDir = join(rootDir, 'site');
const distDir = join(rootDir, 'dist');
const checkOnly = process.argv.includes('--check');

function main() {
  const config = getProxyConfig({ rootDir });
  const redirects = generateRedirects(config);
  const headers = generateHeaders();
  const browserConfig = publicConfig(config);

  printSummary(config, redirects);

  if (checkOnly) {
    console.log('\nCheck-only mode: no files were written.');
    return;
  }

  if (!existsSync(siteDir)) {
    throw new Error(`Missing site directory: ${siteDir}`);
  }

  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });
  cpSync(siteDir, distDir, { recursive: true });

  writeFileSync(join(distDir, '_redirects'), redirects, 'utf8');
  writeFileSync(join(distDir, '_headers'), headers, 'utf8');
  writeFileSync(join(distDir, 'proxy-config.json'), `${JSON.stringify(browserConfig, null, 2)}\n`, 'utf8');

  console.log(`\nBuild complete. Netlify publish directory: ${distDir}`);
}

function printSummary(config, redirects) {
  console.log('Proxy route summary:');
  for (const route of config.routes) {
    console.log(`  ${route.from} -> ${route.to}`);
  }

  console.log('\nGenerated _redirects:');
  console.log(redirects.trimEnd());
}

try {
  main();
} catch (error) {
  console.error(`\nBuild failed: ${error.message}`);
  process.exit(1);
}
