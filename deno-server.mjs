import {sharedChecklistResponse} from './lib/shared-checklist.mjs';
import { handover } from './lib/handover.mjs';
import { handle, drainQueue } from './lib/api-core.mjs';
import { shiftGoalError } from './lib/shift-note-goal.mjs';
import { awayPolicyResponse } from './lib/calendar-away.mjs';

const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

// Serve only the public app files. Repository files and secrets are never assets.
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index', ['index.html', 'text/html; charset=utf-8']],
  ['/signin', ['signin.html', 'text/html; charset=utf-8']],
  ['/app', ['app.html', 'text/html; charset=utf-8']],
  ['/note', ['note.html', 'text/html; charset=utf-8']],
  ['/note.html', ['note.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/signin.html', ['signin.html', 'text/html; charset=utf-8']],
  ['/app.html', ['app.html', 'text/html; charset=utf-8']],
  ['/wellbeing-report.js', ['wellbeing-report.js', 'text/javascript; charset=utf-8']],
  ['/shift-day.js', ['shift-day.js', 'text/javascript; charset=utf-8']],
  ['/checklist-model.js', ['checklist-model.js', 'text/javascript; charset=utf-8']],
  ['/worker-checklist.js', ['worker-checklist.js', 'text/javascript; charset=utf-8']],
  ['/personal.js', ['personal.js', 'text/javascript; charset=utf-8']],
  ['/records-note-adapter.js', ['records-note-adapter.js', 'text/javascript; charset=utf-8']],
  ['/records/review.js', ['records/review.js', 'text/javascript; charset=utf-8']],
  ['/records/shell.css', ['records/shell.css', 'text/css; charset=utf-8']],
  ['/records/personal-chart.js', ['records/personal-chart.js', 'text/javascript; charset=utf-8']],
  ['/records/personal-chart.css', ['records/personal-chart.css', 'text/css; charset=utf-8']],
  ['/records/personal-tracker.js', ['records/personal-tracker.js', 'text/javascript; charset=utf-8']],
  ['/records/personal-tracker.css', ['records/personal-tracker.css', 'text/css; charset=utf-8']],
  ['/records/personal-ratings.js', ['records/personal-ratings.js', 'text/javascript; charset=utf-8']],
  ['/records/personal-ratings.css', ['records/personal-ratings.css', 'text/css; charset=utf-8']],
  ['/records/personal-summaries.js', ['records/personal-summaries.js', 'text/javascript; charset=utf-8']],
  ['/records/personal-summaries.css', ['records/personal-summaries.css', 'text/css; charset=utf-8']],
  ['/records/personal-pack.js', ['records/personal-pack.js', 'text/javascript; charset=utf-8']],
  ['/records/support-request-evidence.js', ['records/support-request-evidence.js', 'text/javascript; charset=utf-8']],
  ['/records/personal-report.js', ['records/personal-report.js', 'text/javascript; charset=utf-8']],
  ['/records/personal-pack.css', ['records/personal-pack.css', 'text/css; charset=utf-8']],
  ['/auth.js', ['auth.js', 'text/javascript; charset=utf-8']],
  ['/bridge.js', ['bridge.js', 'text/javascript; charset=utf-8']],
  ['/calendar-input.js', ['calendar-input.js', 'text/javascript; charset=utf-8']],
  ['/ui-invoice-patch.css', ['ui-invoice-patch.css', 'text/css; charset=utf-8']],
  ['/ui-invoice-patch.js', ['ui-invoice-patch.js', 'text/javascript; charset=utf-8']],
  ['/record-pdf.js', ['record-pdf.js', 'text/javascript; charset=utf-8']],
  ['/record-pdf-preview/worker.js', ['record-pdf-preview-worker.js', 'text/javascript; charset=utf-8']]
]);

function protectedResponse(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function createHandler({ env = {}, readFile = url => Deno.readFile(url), apiHandler = handle } = {}) {
  const config = {
    SUPABASE_URL: String(env.SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, ''),
    SUPABASE_ANON_KEY: String(env.SUPABASE_ANON_KEY || '').trim(),
    APPS_SCRIPT_URL: String(env.APPS_SCRIPT_URL || '').trim(),
    BRIDGE_SECRET: env.BRIDGE_SECRET || '',
    SUPABASE_CACHE_KEY: env.SUPABASE_CACHE_KEY || '',
    SUPPORT_CACHE_ENABLED: env.SUPPORT_CACHE_ENABLED || '',
    SUPPORT_QUEUE_ENABLED: env.SUPPORT_QUEUE_ENABLED || ''
  };
  const prepared = new Map();
  async function prepareAsset(asset, shiftView) {
    const bytes = await readFile(new URL('./public/' + asset[0], import.meta.url));
    let body = bytes;
    // Load presentation updates without copying private workbook identifiers
    // out of the existing app file. Keep API and authentication paths intact.
    if (asset[0] === 'app.html') {
      const html = new TextDecoder().decode(bytes);
      const links = '<link rel="stylesheet" href="/ui-invoice-patch.css">' +
        '<script src="/ui-invoice-patch.js" defer></script>';
      let page = html;
      if (shiftView) {
        const prepare = `<script>document.addEventListener('DOMContentLoaded',function(){
          const params=new URLSearchParams(location.search),day=params.get('date')||'',worker=(params.get('worker')||'').trim(),minutes=Number(params.get('minutes'));
          if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(day)||!worker||worker.length>100)return;
          noteDraft.date=day;noteDraft.worker=worker;
          if(Number.isInteger(minutes)&&minutes>0&&minutes<=1440)noteDraft.hours=String(minutes/60);
        },{once:true});</script>`;
        page = html.replace('</head>', prepare + '</head>');
      }
      page = page.replace(/<head(?:\s[^>]*)?>/i, '$&<script src="/checklist-model.js" defer></script>');
      page = page.replace(/<\/head>/i, '<script src="/worker-checklist.js" defer></script></head>');
      page = page.replace(/<\/head>/i, '<script src="/wellbeing-report.js" defer></script><script src="/shift-day.js" defer></script><script>document.addEventListener("DOMContentLoaded",function(){const previous=window.calendarAwaySuppressed;if(typeof previous==="function")window.calendarAwaySuppressed=function(line,day){if(typeof data!=="undefined"&&data?.calendar?.awayPolicyApplied)return false;return previous.apply(this,arguments);};});</script></head>');
      body = page.includes('src="/ui-invoice-patch.js"') ? page : page.replace(/<\/head>/i, links + '</head>');
    }
    const bytesToHash = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytesToHash));
    const hash = Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join('');
    return {body,etag:'W/"'+hash+'"'};
  }
  return async request => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      try {
        if (pathname === '/api/nightly-handover') return protectedResponse(await handover(request, config));
        const checklist=await sharedChecklistResponse(request,config,apiHandler);
        if(checklist)return protectedResponse(checklist);
        const goalError=await shiftGoalError(request);
        if(goalError)return protectedResponse(Response.json({error:goalError},{status:400}));
        return protectedResponse(await awayPolicyResponse(await apiHandler(request, config), 'Georgia'));
      } catch {
        return protectedResponse(Response.json({ error: 'The service is temporarily unavailable. Please try again.' }, { status: 503 }));
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed.', { status: 405, headers: { ...securityHeaders, Allow: 'GET, HEAD' } });
    }
    const asset = assets.get(pathname);
    if (!asset) return new Response('Not found.', { status: 404, headers: securityHeaders });
    try {
      const shiftView = asset[0] === 'app.html' && new URL(request.url).searchParams.get('view') === 'shift';
      const key = asset[0] + (shiftView ? ':shift' : '');
      let file = prepared.get(key);
      if (!file) {
        file = prepareAsset(asset, shiftView);
        prepared.set(key, file);
        file.catch(() => prepared.delete(key));
      }
      const {body,etag} = await file;
      const headers = {...securityHeaders, 'Content-Type': asset[1], ETag: etag, 'Cache-Control': 'private, no-cache'};
      const supplied = (request.headers.get('If-None-Match') || '').split(',').map(tag => tag.trim().replace(/^W\//, ''));
      if (supplied.includes('*') || supplied.includes(etag.slice(2))) return new Response(null, {status:304,headers});
      return new Response(request.method === 'HEAD' ? null : body, {headers});
    } catch {
      return new Response('Not found.', { status: 404, headers: securityHeaders });
    }
  };
}

if (import.meta.main) {
  const env = Object.fromEntries(['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'APPS_SCRIPT_URL', 'BRIDGE_SECRET', 'SUPABASE_CACHE_KEY', 'SUPPORT_CACHE_ENABLED','SUPPORT_QUEUE_ENABLED']
    .map(name => [name, Deno.env.get(name) || '']));
  if (env.SUPABASE_CACHE_KEY && env.SUPPORT_QUEUE_ENABLED !== '0') {
    try {
      Deno.cron('Forward queued support submissions', '0 */3 * * *', () => drainQueue(env));
    } catch (error) {
      env.SUPPORT_QUEUE_ENABLED = '0';
      console.error('Queue worker registration failed', error.name);
    }
  }
  Deno.serve(createHandler({ env }));
}
