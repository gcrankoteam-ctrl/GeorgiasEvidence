/* Local-only named PDF preview. Scope is limited to the temporary preview URLs.
 * No report bytes are sent to the server or written to persistent storage. */
const prefix='/record-pdf-preview/';
const appPaths=new Set(['/app','/app.html','/note','/note.html']);
const tokenPattern=/^[a-zA-Z0-9_-]{8,100}$/;
const filenamePattern=/^[a-zA-Z0-9 ,._-]{1,140}\.pdf$/;
function appClient(client){
  if(!client||client.type!=='window')return false;
  try{const url=new URL(client.url);return url.origin===self.location.origin&&appPaths.has(url.pathname);}catch(_){return false;}
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  if(event.data?.type==='record-pdf-preview-owner'&&event.ports[0]&&appClient(event.source)){
    event.ports[0].postMessage({clientId:event.source.id});
  }
});
function getFile(client,token,filename){
  return new Promise(resolve=>{
    const channel=new MessageChannel();
    const finish=value=>{clearTimeout(timeout);channel.port1.close();resolve(value);};
    const timeout=setTimeout(()=>finish(null),5000);
    channel.port1.onmessage=event=>{
      const file=event.data?.file;
      finish(file instanceof Blob&&file.type==='application/pdf'&&file.name===filename?file:null);
    };
    try{client.postMessage({type:'record-pdf-preview-read',token,filename},[channel.port2]);}catch(_){finish(null);}
  });
}
function pdfResponse(file,request,filename){
  const headers=new Headers({
    'Content-Type':'application/pdf',
    'Content-Disposition':'inline; filename="'+filename+'"; filename*=UTF-8\'\''+encodeURIComponent(filename),
    'Cache-Control':'no-store, private',
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer',
    'Accept-Ranges':'bytes',
    'Content-Length':String(file.size)
  });
  const range=request.headers.get('Range');
  if(range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(range.trim());
    let start,end;
    if(match&&match[1]){
      start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),file.size-1):file.size-1;
    }else if(match&&match[2]){
      start=Math.max(0,file.size-Number(match[2]));end=file.size-1;
    }
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=file.size||end<start){
      headers.set('Content-Range','bytes */'+file.size);headers.set('Content-Length','0');
      return new Response(null,{status:416,headers});
    }
    headers.set('Content-Range','bytes '+start+'-'+end+'/'+file.size);
    headers.set('Content-Length',String(end-start+1));
    return new Response(request.method==='HEAD'?null:file.slice(start,end+1,'application/pdf'),{status:206,headers});
  }
  return new Response(request.method==='HEAD'?null:file,{headers});
}
async function previewResponse(request){
  const url=new URL(request.url);
  const parts=url.pathname.slice(prefix.length).split('/');
  if(parts.length!==3||!tokenPattern.test(parts[0])||!tokenPattern.test(parts[1]))return new Response('Preview not found.',{status:404,headers:{'Cache-Control':'no-store'}});
  let filename;try{filename=decodeURIComponent(parts[2]);}catch(_){return new Response('Preview not found.',{status:404,headers:{'Cache-Control':'no-store'}});}
  if(!filenamePattern.test(filename))return new Response('Preview not found.',{status:404,headers:{'Cache-Control':'no-store'}});
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed.',{status:405,headers:{'Cache-Control':'no-store',Allow:'GET, HEAD'}});
  const client=await self.clients.get(parts[0]);
  const file=appClient(client)?await getFile(client,parts[1],filename):null;
  if(!file)return new Response('This PDF preview has expired. Export the report again.',{status:410,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}});
  return pdfResponse(file,request,filename);
}
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin===self.location.origin&&url.pathname.startsWith(prefix)&&url.pathname!==prefix+'worker.js')event.respondWith(previewResponse(event.request));
});
