import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker, {createHandler} from './cloudflare-worker.mjs';
import {handle} from './lib/api-core.mjs';

const origin = 'https://example.workers.dev';
const request = (path, init = {}) => new Request(origin + path, init);
const assetEnv = (body = '<html><head></head><body>Example app</body></html>') => ({
  ASSETS: {fetch: async () => new Response(body, {headers: {'ETag': 'old', 'Content-Length': String(body.length)}})}
});

test('all existing page aliases resolve to their original assets', async () => {
  const routes = {'/':'/index.html','/index':'/index.html','/index.html':'/index.html','/signin':'/signin.html','/signin.html':'/signin.html','/app':'/app.html','/app.html':'/app.html'};
  for (const [path, expected] of Object.entries(routes)) {
    let resolved;
    const response = await worker.fetch(request(path), {ASSETS: {fetch: async req => {
      resolved = new URL(req.url).pathname;
      return new Response('<html><head></head></html>');
    }}});
    assert.equal(response.status, 200);
    assert.equal(resolved, expected);
  }
});

test('app HTML receives the reviewed style and script exactly once', async () => {
  const first = await worker.fetch(request('/app.html'), assetEnv());
  const html = await first.text();
  assert.match(html, /href="\/ui-invoice-patch.css"/);
  assert.match(html, /src="\/ui-invoice-patch.js" defer/);
  const second = await worker.fetch(request('/app.html'), assetEnv(html));
  assert.equal(await second.text(), html);
  assert.equal(first.headers.get('ETag'), null);
  assert.equal(first.headers.get('Content-Length'), null);
});

test('security and no-store headers apply to app responses', async () => {
  const response = await worker.fetch(request('/app'), assetEnv());
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
});

test('HEAD returns no body and unsupported static methods are rejected', async () => {
  const response = await worker.fetch(request('/app', {method:'HEAD'}), assetEnv());
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
  const rejected = await worker.fetch(request('/app', {method:'POST'}), assetEnv());
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get('Allow'), 'GET, HEAD');
});

test('repository files cannot be fetched through the public asset binding', async () => {
  let calls = 0;
  const env = {ASSETS: {fetch: async () => { calls++; return new Response('unexpected'); }}};
  for (const path of ['/lib/api-core.mjs','/wrangler.jsonc','/README.md','/.env','/cloudflare-worker.mjs']) {
    assert.equal((await worker.fetch(request(path), env)).status, 404);
  }
  assert.equal(calls, 0);
});

test('API delegation retains request identity and configuration normalization', async () => {
  const original = request('/api/rpc', {method:'POST', headers:{Origin:origin}, body:'{}'});
  const invoke = createHandler({apiHandler: async (received, env) => {
    assert.equal(received, original);
    assert.equal(env.SUPABASE_URL, 'https://example.invalid');
    assert.equal(env.SUPABASE_ANON_KEY, 'publishable-example');
    return Response.json({example:true}, {status:202});
  }});
  const response = await invoke(original, {SUPABASE_URL:' https://example.invalid/rest/v1/ ', SUPABASE_ANON_KEY:' publishable-example '});
  assert.equal(response.status, 202);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('API exceptions return a generic error without exposing details', async () => {
  const invoke = createHandler({apiHandler: async () => { throw new Error('private example detail'); }});
  const response = await invoke(request('/api/rpc'), {});
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private example detail/);
});

test('existing API refuses foreign origins and unauthenticated requests', async () => {
  const env = {SUPABASE_URL:'https://auth.example.invalid',SUPABASE_ANON_KEY:'example',APPS_SCRIPT_URL:'https://script.example.invalid',BRIDGE_SECRET:'x'.repeat(32)};
  let calls = 0;
  const invoke = createHandler({apiHandler:(req, config) => handle(req, config, async () => {calls++;throw new Error('Unexpected network call');})});
  assert.equal((await invoke(request('/api/rpc', {method:'POST',headers:{Origin:'https://foreign.invalid'},body:'{}'}), env)).status, 403);
  assert.equal((await invoke(request('/api/rpc', {method:'POST',headers:{Origin:origin},body:'{}'}), env)).status, 401);
  assert.equal(calls, 0);
});

test('existing API still rejects an unapproved signed-in account before the Sheets bridge', async () => {
  let calls = 0;
  const env = {SUPABASE_URL:'https://auth.example.invalid',SUPABASE_ANON_KEY:'example',APPS_SCRIPT_URL:'https://script.example.invalid',BRIDGE_SECRET:'x'.repeat(32)};
  const invoke = createHandler({apiHandler:(req, config) => handle(req, config, async () => {
    calls++;
    return Response.json({email:'unapproved@example.invalid',email_confirmed_at:'2026-01-01'});
  })});
  const response = await invoke(request('/api/rpc', {method:'POST',headers:{Origin:origin,Authorization:'Bearer example'},body:JSON.stringify({action:'SUPPORT_APP_data',args:[]})}), env);
  assert.equal(response.status, 403);
  assert.equal(calls, 1);
});

test('missing runtime configuration fails closed', async () => {
  const response = await worker.fetch(request('/api/config'), {});
  assert.equal(response.status, 503);
});

test('missing or unavailable assets return controlled errors', async () => {
  assert.equal((await worker.fetch(request('/app'), {ASSETS:{fetch:async () => new Response(null,{status:404})}})).status,404);
  assert.equal((await worker.fetch(request('/app'), {})).status,503);
});

test('hosting configuration routes every request through the Worker allowlist', async () => {
  const config = JSON.parse(await readFile(new URL('./wrangler.jsonc', import.meta.url),'utf8'));
  assert.equal(config.main,'cloudflare-worker.mjs');
  assert.equal(config.assets.directory,'./public');
  assert.equal(config.assets.binding,'ASSETS');
  assert.equal(config.assets.run_worker_first,true);
  assert.equal(config.assets.html_handling,'none');
  assert.equal(config.assets.not_found_handling,'none');
  assert.equal(config.vars,undefined);
});
