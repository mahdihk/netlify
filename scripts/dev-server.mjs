import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { getProxyConfig, publicConfig } from './lib/proxy-config.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const args = new Set(process.argv.slice(2));
const port = getArgValue('--port') || process.env.PORT || '5173';
const useDist = args.has('--dist');
const staticDir = useDist ? join(rootDir, 'dist') : join(rootDir, 'site');
const config = getProxyConfig({ rootDir });

const hopByHopHeaders = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.ico', 'image/x-icon'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

function getArgValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function matchProxyRoute(pathname) {
  for (const route of config.routes) {
    if (pathname === route.from) {
      return { route, rest: '' };
    }
    if (pathname.startsWith(`${route.from}/`)) {
      return { route, rest: pathname.slice(route.from.length + 1) };
    }
  }
  return null;
}

function makeUpstreamUrl(match, search) {
  const suffix = match.rest ? `/${match.rest}` : '';
  return `${match.route.to}${suffix}${search || ''}`;
}

function copyRequestHeaders(req, match) {
  const headers = new Headers();

  for (const [name, value] of Object.entries(req.headers)) {
    const lowerName = name.toLowerCase();
    if (hopByHopHeaders.has(lowerName)) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else if (typeof value === 'string') {
      headers.set(name, value);
    }
  }

  headers.set('x-forwarded-host', req.headers.host || 'localhost');
  headers.set('x-forwarded-proto', 'http');
  headers.set('x-forwarded-prefix', match.route.from);

  return headers;
}

async function handleProxy(req, res, match, url) {
  const upstreamUrl = makeUpstreamUrl(match, url.search);
  const hasBody = !['GET', 'HEAD'].includes(req.method || 'GET');

  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      method: req.method,
      headers: copyRequestHeaders(req, match),
      body: hasBody ? req : undefined,
      duplex: hasBody ? 'half' : undefined,
      redirect: 'manual',
    });

    res.statusCode = upstreamResponse.status;
    res.statusMessage = upstreamResponse.statusText;

    upstreamResponse.headers.forEach((value, name) => {
      if (hopByHopHeaders.has(name.toLowerCase())) return;
      res.setHeader(name, value);
    });

    res.setHeader('x-local-proxy-target', match.route.to);

    if (!upstreamResponse.body) {
      res.end();
      return;
    }

    Readable.fromWeb(upstreamResponse.body).pipe(res);
  } catch (error) {
    sendJson(res, 502, {
      error: 'Local proxy request failed',
      message: error.message,
      target: upstreamUrl,
    });
  }
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function sendStatic(req, res, url) {
  if (url.pathname === '/proxy-config.json') {
    sendJson(res, 200, publicConfig(config));
    return;
  }

  let requestedPath;
  try {
    requestedPath = decodeURIComponent(url.pathname);
  } catch {
    res.statusCode = 400;
    res.end('Bad request');
    return;
  }

  if (requestedPath === '/') requestedPath = '/index.html';

  const absoluteStaticDir = resolve(staticDir);
  let filePath = resolve(absoluteStaticDir, `.${normalize(requestedPath)}`);

  if (!filePath.startsWith(`${absoluteStaticDir}/`) && filePath !== absoluteStaticDir) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    filePath = join(absoluteStaticDir, 'index.html');
  }

  if (!existsSync(filePath)) {
    res.statusCode = 404;
    res.end(`Static file not found. Run npm run build first if you use --dist. Missing: ${filePath}`);
    return;
  }

  const type = contentTypes.get(extname(filePath).toLowerCase()) || 'application/octet-stream';
  res.statusCode = 200;
  res.setHeader('content-type', type);
  res.end(readFileSync(filePath));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const match = matchProxyRoute(url.pathname);

  if (match) {
    await handleProxy(req, res, match, url);
    return;
  }

  sendStatic(req, res, url);
});

server.listen(Number(port), () => {
  console.log(`Local frontend is running at http://localhost:${port}`);
  console.log(`Serving static files from: ${staticDir}`);
  console.log('Proxy routes:');
  for (const route of config.routes) {
    console.log(`  ${route.from} -> ${route.to}`);
  }
});
