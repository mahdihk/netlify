const routeSelect = document.querySelector('#routeSelect');
const routesBox = document.querySelector('#routes');
const configStatus = document.querySelector('#configStatus');
const endpointInput = document.querySelector('#endpoint');
const methodInput = document.querySelector('#method');
const bodyInput = document.querySelector('#body');
const sendBtn = document.querySelector('#sendBtn');
const healthBtn = document.querySelector('#healthBtn');
const echoBtn = document.querySelector('#echoBtn');
const requestOut = document.querySelector('#requestOut');
const responseOut = document.querySelector('#responseOut');

let config = { routes: [{ from: '/api' }] };

function pretty(value) {
  return JSON.stringify(value, null, 2);
}

function normalizeEndpoint(value) {
  let endpoint = String(value || '').trim();
  if (!endpoint.startsWith('/')) endpoint = `/${endpoint}`;
  return endpoint;
}

function selectedPrefix() {
  return routeSelect.value || config.routes?.[0]?.from || '/api';
}

function setEndpoint(suffix) {
  endpointInput.value = `${selectedPrefix()}${suffix}`;
}

function renderRoutes() {
  const routes = Array.isArray(config.routes) && config.routes.length ? config.routes : [{ from: '/api' }];
  routesBox.innerHTML = '';
  routeSelect.innerHTML = '';

  for (const route of routes) {
    const chip = document.createElement('span');
    chip.className = 'route-chip';
    chip.textContent = `${route.from}/*`;
    routesBox.append(chip);

    const option = document.createElement('option');
    option.value = route.from;
    option.textContent = `${route.from}/*`;
    routeSelect.append(option);
  }

  setEndpoint('/health');
}

async function loadConfig() {
  try {
    const response = await fetch('/proxy-config.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    config = await response.json();
    configStatus.textContent = 'فعال';
    configStatus.classList.add('ok');
  } catch (error) {
    configStatus.textContent = 'پیش‌فرض';
    configStatus.classList.add('warn');
    console.warn('Could not load /proxy-config.json, using default /api route.', error);
  }
  renderRoutes();
}

async function sendRequest() {
  const endpoint = normalizeEndpoint(endpointInput.value);
  const method = methodInput.value.toUpperCase();
  const hasBody = !['GET', 'HEAD'].includes(method);

  const headers = {
    accept: 'application/json, text/plain, */*',
  };

  const init = { method, headers };
  const bodyText = bodyInput.value.trim();

  if (hasBody && bodyText) {
    headers['content-type'] = 'application/json; charset=utf-8';
    init.body = bodyText.replace('"time": "auto"', `"time": "${new Date().toISOString()}"`);
  }

  requestOut.textContent = pretty({
    url: endpoint,
    method,
    headers,
    body: init.body || null,
  });

  responseOut.textContent = 'در حال ارسال...';
  sendBtn.disabled = true;

  try {
    const startedAt = performance.now();
    const response = await fetch(endpoint, init);
    const durationMs = Math.round(performance.now() - startedAt);
    const text = await response.text();

    let parsedBody = text;
    try {
      parsedBody = JSON.parse(text);
    } catch {
      // Keep text body as-is.
    }

    responseOut.textContent = pretty({
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      durationMs,
      contentType: response.headers.get('content-type'),
      body: parsedBody,
    });
  } catch (error) {
    responseOut.textContent = pretty({
      ok: false,
      error: error.message,
    });
  } finally {
    sendBtn.disabled = false;
  }
}

methodInput.addEventListener('change', () => {
  const method = methodInput.value.toUpperCase();
  bodyInput.disabled = ['GET', 'HEAD'].includes(method);
});

routeSelect.addEventListener('change', () => setEndpoint('/health'));
sendBtn.addEventListener('click', sendRequest);
healthBtn.addEventListener('click', () => {
  methodInput.value = 'GET';
  bodyInput.disabled = true;
  setEndpoint('/health');
  sendRequest();
});
echoBtn.addEventListener('click', () => {
  methodInput.value = 'POST';
  bodyInput.disabled = false;
  setEndpoint('/echo');
  sendRequest();
});

loadConfig();
