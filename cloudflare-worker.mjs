import { handle } from './lib/api-core.mjs';

// Preserve the live app's routes, security headers and API access rules.
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index', ['index.html', 'text/html; charset=utf-8']],
  ['/signin', ['signin.html', 'text/html; charset=utf-8']],
  ['/app', ['app.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/signin.html', ['signin.html', 'text/html; charset=utf-8']],
  ['/app.html', ['app.html', 'text/html; charset=utf-8']],
  ['/personal.js', ['personal.js', 'text/javascript; charset=utf-8']],
  ['/auth.js', ['auth.js', 'text/javascript; charset=utf-8']],
  ['/bridge.js', ['bridge.js', 'text/javascript; charset=utf-8']],
  ['/calendar-input.js', ['calendar-input.js', 'text/javascript; charset=utf-8']],
  ['/ui-invoice-patch.css', ['ui-invoice-patch.css', 'text/css; charset=utf-8']],
  ['/ui-invoice-patch.js', ['ui-invoice-patch.js', 'text/javascript; charset=utf-8']],
  ['/record-pdf.js', ['record-pdf.js', 'text/javascript; charset=utf-8']]
]);

function protectedResponse(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

export function createHandler({apiHandler = handle} = {}) {
  return async (request, env) => {
    const url = new URL(request.url);
    const config = {
      SUPABASE_URL: String(env.SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, ''),
      SUPABASE_ANON_KEY: String(env.SUPABASE_ANON_KEY || '').trim(),
      APPS_SCRIPT_URL: String(env.APPS_SCRIPT_URL || '').trim(),
      BRIDGE_SECRET: env.BRIDGE_SECRET || '',
      SUPABASE_CACHE_KEY: env.SUPABASE_CACHE_KEY || ''
    };

    if (url.pathname.startsWith('/api/')) {
      try {
        return protectedResponse(await apiHandler(request, config));
      } catch {
        return protectedResponse(Response.json({error: 'The service is temporarily unavailable. Please try again.'}, {status: 503}));
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed.', {status: 405, headers: {...securityHeaders, Allow: 'GET, HEAD'}});
    }
    const asset = assets.get(url.pathname);
    if (!asset) return new Response('Not found.', {status: 404, headers: securityHeaders});

    try {
      // Only public files in the explicit allowlist can reach the asset binding.
      const assetUrl = new URL('/' + asset[0], url.origin);
      const response = await env.ASSETS.fetch(new Request(assetUrl, {method: request.method}));
      if (!response.ok) return new Response('Not found.', {status: 404, headers: securityHeaders});
      let body = request.method === 'HEAD' ? null : response.body;
      if (asset[0] === 'app.html' && request.method === 'GET') {
        const html = await response.text();
        const links = '<link rel="stylesheet" href="/ui-invoice-patch.css">' +
          '<script src="/ui-invoice-patch.js" defer></script>';
        body = html.includes('src="/ui-invoice-patch.js"') ? html : html.replace(/<\/head>/i, links + '</head>');
      }
      // Do not retain asset ETags or content lengths after rewriting app HTML.
      return new Response(body, {headers: {...securityHeaders, 'Content-Type': asset[1]}});
    } catch {
      return new Response('The app is temporarily unavailable. Please try again.', {status: 503, headers: securityHeaders});
    }
  };
}

export default {fetch: createHandler()};

