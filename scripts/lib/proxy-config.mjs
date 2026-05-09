import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DEFAULT_PREFIX = '/api';

export function readEnvFiles(rootDir = process.cwd()) {
  const collected = {};

  for (const fileName of ['.env', '.env.local']) {
    const filePath = resolve(rootDir, fileName);
    if (!existsSync(filePath)) continue;
    Object.assign(collected, parseDotEnv(readFileSync(filePath, 'utf8')));
  }

  // Real environment variables win over .env files. This matters on Netlify.
  return { ...collected, ...process.env };
}

export function parseDotEnv(source) {
  const env = {};

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      // Remove inline comments only when there is whitespace before #.
      value = value.replace(/\s+#.*$/, '').trim();
    }

    env[key] = value;
  }

  return env;
}

export function getProxyConfig(options = {}) {
  const env = options.env ?? readEnvFiles(options.rootDir);
  const routes = parseRoutes(env);
  const publicRoutes = routes.map(({ from }) => ({ from }));

  return {
    generatedAt: new Date().toISOString(),
    routes,
    publicRoutes,
  };
}

export function parseRoutes(env) {
  const rawRoutes = String(env.PROXY_ROUTES ?? '').trim();

  if (rawRoutes) {
    return parseMultiRouteValue(rawRoutes).map(normalizeRoute).sort(sortRoutes);
  }

  const upstream = String(env.UPSTREAM_API_URL ?? '').trim();
  const prefix = String(env.API_PROXY_PREFIX ?? DEFAULT_PREFIX).trim() || DEFAULT_PREFIX;

  if (!upstream) {
    throw new Error(
      'Missing UPSTREAM_API_URL. Set it to your VPS origin, for example: https://api.example.com:8443'
    );
  }

  return [normalizeRoute({ from: prefix, to: upstream })].sort(sortRoutes);
}

function parseMultiRouteValue(rawRoutes) {
  if (rawRoutes.startsWith('[')) {
    const parsed = JSON.parse(rawRoutes);
    if (!Array.isArray(parsed)) {
      throw new Error('PROXY_ROUTES JSON must be an array.');
    }
    return parsed.map((item) => ({ from: item.from, to: item.to }));
  }

  return rawRoutes
    .split(/[;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const eqIndex = part.indexOf('=');
      if (eqIndex <= 0) {
        throw new Error(
          `Invalid PROXY_ROUTES entry: "${part}". Expected /prefix=https://host:port`
        );
      }
      return {
        from: part.slice(0, eqIndex).trim(),
        to: part.slice(eqIndex + 1).trim(),
      };
    });
}

function normalizeRoute(route) {
  const from = normalizePrefix(route.from);
  const target = normalizeTarget(route.to);
  return { from, to: target };
}

function normalizePrefix(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Every proxy route needs a non-empty `from` prefix.');
  }

  let prefix = value.trim();

  if (!prefix.startsWith('/')) {
    prefix = `/${prefix}`;
  }

  prefix = prefix.replace(/\/+$/, '');

  if (!prefix || prefix === '/') {
    throw new Error('Proxy prefix cannot be /. Keep the frontend safe and use something like /api.');
  }

  if (/[\s?#*:]/.test(prefix)) {
    throw new Error(
      `Invalid proxy prefix "${prefix}". Use a clean path like /api, /panel, or /files.`
    );
  }

  if (!/^\/[A-Za-z0-9._~!$&'()+,;=@/-]+$/.test(prefix)) {
    throw new Error(`Invalid characters in proxy prefix "${prefix}".`);
  }

  return prefix;
}

function normalizeTarget(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Every proxy route needs a non-empty `to` URL.');
  }

  let url;
  try {
    url = new URL(value.trim());
  } catch (error) {
    throw new Error(`Invalid upstream URL "${value}": ${error.message}`);
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`Unsupported protocol in "${value}". Only http:// and https:// are supported.`);
  }

  if (!url.hostname) {
    throw new Error(`Upstream URL "${value}" must include a hostname or IP address.`);
  }

  if (url.username || url.password) {
    throw new Error('Do not put username/password credentials inside UPSTREAM_API_URL or PROXY_ROUTES.');
  }

  if (url.search || url.hash) {
    throw new Error('Upstream URL must not include query string or hash. Put only protocol, host, port, and optional base path.');
  }

  const cleanPath = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${cleanPath === '/' ? '' : cleanPath}`;
}

function sortRoutes(a, b) {
  return b.from.length - a.from.length || a.from.localeCompare(b.from);
}

export function generateRedirects(config) {
  const lines = [
    '# Generated by scripts/build.mjs. Do not edit dist/_redirects manually.',
    '# Netlify status 200 means rewrite/proxy, not browser redirect.',
  ];

  for (const route of config.routes) {
    lines.push(`${route.from} ${route.to} 200!`);
    lines.push(`${route.from}/* ${route.to}/:splat 200!`);
  }

  lines.push('# SPA fallback must stay last.');
  lines.push('/* /index.html 200');
  lines.push('');

  return lines.join('\n');
}

export function generateHeaders() {
  return [
    '# Generated by scripts/build.mjs.',
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    '',
    '/proxy-config.json',
    '  Cache-Control: no-store',
    '',
  ].join('\n');
}

export function publicConfig(config) {
  return {
    generatedAt: config.generatedAt,
    routes: config.publicRoutes,
    notes: [
      'Only public route prefixes are exposed here.',
      'Upstream VPS URLs are configured at build time and are not needed by browser code.',
    ],
  };
}
