/* Independent PWA — versioned manifests and content-addressed files.
 * Identical audio/image assets aren't duplicated when a release changes.
 */
const RELEASE='10.8.1';
const ROOT=new URL(self.registration.scope);
const PREFIX='haytham-english:'+encodeURIComponent(ROOT.pathname)+':';
const CACHE=PREFIX+'files';
const CORE=['index.html','styles.css','data.js','academy-data.js','academy-extra.js','journey-data.js','visual-data.js','foundation-data.js','lexicon-0.js','manifest.webmanifest','icon-192.png','icon-512.png','privacy.html','p4-A2.json','p4-B1.json','p4-B2.json'];
const MEDIA=Array.from({length:506},(_,i)=>'media-pack-'+i+'.js');
const ASSETS=[...CORE,...MEDIA];
const at=name=>new URL(name,ROOT).href;
const blobKey=hash=>at('__haytham_cache__/'+hash);
const manifestKey=version=>at('__haytham_release__/'+version+'.json');
const sha256=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
const valid=m=>m&&m.version===RELEASE&&m.assets&&ASSETS.every(name=>/^[0-9a-f]{64}$/.test(m.assets[name]||''));
async function cachedManifest(cache){const r=await cache.match(manifestKey(RELEASE));if(!r)return null;const m=await r.json();return valid(m)?m:null}
async function getVerified(name,hash){const r=await fetch(at(name),{cache:'reload',credentials:'same-origin'});if(!r.ok||await sha256(await r.clone().arrayBuffer())!==hash)throw Error('Asset mismatch: '+name);return r}
// Store large base64 speech bundles losslessly compressed. Original verified bytes are restored on playback.
async function pack(r,name){if(!name.endsWith('.js')||typeof CompressionStream!=='function'||typeof DecompressionStream!=='function')return r;const raw=await r.arrayBuffer();if(raw.byteLength<131072)return new Response(raw,{headers:r.headers});const gzip=await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();const headers=new Headers({'Content-Type':r.headers.get('Content-Type')||'application/javascript','X-Haytham-Packed':'gzip'});return new Response(gzip,{headers})}
async function unpack(r){if(r.headers.get('X-Haytham-Packed')!=='gzip')return r;const body=r.body.pipeThrough(new DecompressionStream('gzip'));return new Response(body,{headers:{'Content-Type':r.headers.get('Content-Type')||'application/javascript'}})}

async function installRelease(full=false){
 const response=await fetch(at('version.json'),{cache:'no-store',credentials:'same-origin'});
 if(!response.ok)throw Error('Release manifest unavailable');
 const manifest=await response.json();if(!valid(manifest))throw Error('Release mismatch');
 const cache=await caches.open(CACHE),newKeys=[];
 try{
  let done=0;const requested=full?ASSETS:CORE;for(const name of requested){const hash=manifest.assets[name],key=blobKey(hash);if(!await cache.match(key)){await cache.put(key,await pack(await getVerified(name,hash),name));newKeys.push(key)}done++;if(full)await notifyClients({type:"OFFLINE_PROGRESS",done,total:requested.length})}
  await cache.put(manifestKey(RELEASE),new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));
 }catch(e){for(const k of newKeys)await cache.delete(k);throw e}
}
async function notifyClients(data){for(const client of await self.clients.matchAll({includeUncontrolled:true,type:'window'}))if(client.url.startsWith(ROOT.href))client.postMessage(data)}
let storagePromise=null;
async function prepare(){if(storagePromise)return storagePromise;storagePromise=(async()=>{try{await installRelease(true);await notifyClients({type:'OFFLINE_READY'});return true}catch(err){console.warn('Offline install failed:',err.name,err.message);await notifyClients({type:'OFFLINE_INSTALL_ERROR',reason:err.name});return false}finally{storagePromise=null}})();return storagePromise}
// If old and new releases together exceed quota, allow an online update to wait.
// Old release assets remain intact until activation is accepted; localStorage is untouched.
// Auto-activate only after all essential files have been verified and stored.
// This updates old bookmarks (including ?v=... links) on the next navigation.
// A page already open is notified via controllerchange; it is not forced out of a test.
self.addEventListener('install',e=>e.waitUntil((async()=>{
 try{await installRelease();await self.skipWaiting()}
 catch(err){if(err.name!=='QuotaExceededError')throw err;await notifyClients({type:'OFFLINE_INSTALL_ERROR',reason:err.name})}
})()));
self.addEventListener('message',e=>{if(e.data?.type==='ACTIVATE_UPDATE')e.waitUntil(self.skipWaiting());if(e.data?.type==='PREPARE_OFFLINE')e.waitUntil(prepare())});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);let m=await cachedManifest(cache);
 if(!m){
  // Only after activation, and only with a verified current manifest online, reclaim outdated cache objects.
  try{const r=await fetch(at('version.json'),{cache:'no-store',credentials:'same-origin'}),remote=await r.json();if(!r.ok||!valid(remote))throw Error('Release unavailable');const keep=new Set(ASSETS.map(name=>blobKey(remote.assets[name])));for(const req of await cache.keys())if(!keep.has(req.url))await cache.delete(req);await installRelease();m=await cachedManifest(cache)}catch(err){await notifyClients({type:'OFFLINE_INSTALL_ERROR',reason:err.name})}
 }
 if(m){const keep=new Set([manifestKey(RELEASE),...ASSETS.map(name=>blobKey(m.assets[name]))]);for(const req of await cache.keys())if(!keep.has(req.url))await cache.delete(req)}
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
 const name=u.pathname.slice(ROOT.pathname.length),asset=name===''?'index.html':name;
 if(!ASSETS.includes(asset))return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE),m=await cachedManifest(cache);
  if(m){const key=blobKey(m.assets[asset]),r=await cache.match(key);if(r){const raw=await unpack(r);const range=e.request.headers.get("Range");if(MEDIA.includes(asset)&&range){const match=/^bytes=(\d+)-(\d+)$/.exec(range);if(match){const b=await raw.arrayBuffer(),start=Number(match[1]),end=Number(match[2]);if(start>=b.byteLength||end<start||end>=b.byteLength)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+b.byteLength}});return new Response(b.slice(start,end+1),{status:206,headers:{"Content-Type":"application/octet-stream","Accept-Ranges":"bytes","Content-Range":"bytes "+start+"-"+end+"/"+b.byteLength}})}}return raw;}
   if(MEDIA.includes(asset)){try{return await fetch(e.request)}catch{return new Response("Audio unavailable",{status:503})}}
   try{const verified=await getVerified(asset,m.assets[asset]);await cache.put(key,await pack(verified.clone(),asset));return verified}catch(e){}
  }
  if(MEDIA.includes(asset)){try{return await fetch(e.request)}catch{return new Response('Audio unavailable',{status:503})}}
  try{const response=await fetch(at(asset),{cache:'reload',credentials:'same-origin'});if(response.ok)return response}catch(err){}
  return new Response('المحتوى غير متاح حاليًا. اتصل بالإنترنت وأعد المحاولة.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
 })());
});
