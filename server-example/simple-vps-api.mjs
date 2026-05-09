import { createServer } from 'node:http';

const port = Number(process.env.MOCK_PORT || 8080);

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(`${JSON.stringify(payload, null, 2)}\n`);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const normalizedPath = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/';

  if (normalizedPath === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'simple-vps-api',
      receivedPath: url.pathname,
      normalizedPath,
      method: req.method,
      now: new Date().toISOString(),
      headers: {
        host: req.headers.host,
        'x-forwarded-host': req.headers['x-forwarded-host'],
        'x-forwarded-proto': req.headers['x-forwarded-proto'],
        'x-forwarded-prefix': req.headers['x-forwarded-prefix'],
      },
    });
    return;
  }

  if (normalizedPath === '/echo') {
    const bodyText = await readBody(req);
    let parsedBody = bodyText;
    try {
      parsedBody = JSON.parse(bodyText);
    } catch {
      // Keep raw string body.
    }

    sendJson(res, 200, {
      ok: true,
      service: 'simple-vps-api',
      receivedPath: url.pathname,
      normalizedPath,
      method: req.method,
      query: Object.fromEntries(url.searchParams.entries()),
      body: parsedBody || null,
      now: new Date().toISOString(),
    });
    return;
  }

  sendJson(res, 404, {
    ok: false,
    error: 'Not found on mock VPS API',
    receivedPath: url.pathname,
    normalizedPath,
    available: ['/health', '/echo', '/api/health', '/api/echo'],
  });
});

server.listen(port, () => {
  console.log(`Mock VPS API listening at http://localhost:${port}`);
  console.log('Try: http://localhost:%s/health', port);
});
