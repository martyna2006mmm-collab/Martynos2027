/* Martynos 2027: šifruota sinchronizacija per tavo pačios Supabase projektą.
   Duomenys užšifruojami šiame įrenginyje (AES-GCM, raktas iš tavo šifravimo frazės),
   todėl Supabase mato tik nesuprantamą tekstą. */
(function(){
'use strict';
const CFG='mrt27-cfg',OUT='mrt27-outbox',LAST='mrt27-last',DBN='mrt27-keys';
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=u=>{let s='';const a=new Uint8Array(u);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode.apply(null,a.subarray(i,i+8192));return btoa(s)};
const unb64=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
const hex=u=>[...new Uint8Array(u)].map(x=>x.toString(16).padStart(2,'0')).join('');
const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---- key storage (IndexedDB, non-extractable keys) ---- */
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open(DBN,1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function kget(k){const d=await idb();return new Promise(r=>{const t=d.transaction('k').objectStore('k').get(k);t.onsuccess=()=>r(t.result);t.onerror=()=>r(null)})}
async function kset(k,v){const d=await idb();return new Promise(r=>{const t=d.transaction('k','readwrite');t.objectStore('k').put(v,k);t.oncomplete=()=>r()})}
async function kclear(){const d=await idb();return new Promise(r=>{const t=d.transaction('k','readwrite');t.objectStore('k').clear();t.oncomplete=()=>r()})}

async function derive(pass,salt){
 const base=await crypto.subtle.importKey('raw',enc.encode(pass.normalize('NFC')),'PBKDF2',false,['deriveBits']);
 const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,512));
 const aes=await crypto.subtle.importKey('raw',bits.slice(0,32),{name:'AES-GCM'},false,['encrypt','decrypt']);
 const mac=await crypto.subtle.importKey('raw',bits.slice(32),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 bits.fill(0);return{aes,mac}}
let K=null;
const encS=async s=>{const iv=rnd(12);return{iv:b64(iv),data:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},K.aes,enc.encode(s)))}};
const decS=async(iv,data)=>dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},K.aes,unb64(data)));
const hid=async id=>hex(await crypto.subtle.sign('HMAC',K.mac,enc.encode('id:'+id))).slice(0,40);

/* ---- UI overlay ---- */
let ov;
function screen(html){if(!ov){ov=document.createElement('div');ov.id='cloudov';ov.style.cssText='position:fixed;inset:0;z-index:50;background:var(--bg,#faf6ec);overflow:auto;display:grid;place-items:center;padding:20px';document.body.append(ov)}
 ov.innerHTML=`<div class="card" style="max-width:440px;width:100%;margin:0"><h2 style="font:600 30px var(--serif,serif);margin:0 0 6px">Martynos 2027</h2>${html}</div>`;const f=ov.querySelector('input');if(f)f.focus();return ov}
const hideUI=()=>{if(ov){ov.remove();ov=null}};
const msg=(t,bad)=>{const m=ov&&ov.querySelector('.cmsg');if(m){m.textContent=t;m.style.color=bad?'var(--st,#b54b66)':'var(--mut,#666)'}};
const form=(fields,btns,note='')=>`${note}<form class="fm" id="cf">${fields}<p class="cmsg sm" role="status" style="min-height:1.2em;margin:4px 0"></p><div class="row" style="gap:8px">${btns}</div></form>`;
const waitSubmit=()=>new Promise(r=>{const f=ov.querySelector('#cf');f.addEventListener('submit',e=>{e.preventDefault();r({f,btn:e.submitter?.value||'go',v:Object.fromEntries(new FormData(f))})},{once:true})});
async function loop(fn){for(;;){const s=await waitSubmit();const bs=ov.querySelectorAll('button');bs.forEach(b=>b.disabled=true);try{const r=await fn(s);if(r!==undefined)return r}catch(e){msg(e?.message||String(e),1)}bs.forEach(b=>b.disabled=false);
  const f=ov.querySelector('#cf');if(!f)continue}}

/* ---- setup steps ---- */
let sb=null,uid=null,cfg=null;
function cfgGet(){try{return JSON.parse(localStorage.getItem(CFG)||'null')}catch{return null}}
async function stepConfig(){
 screen(form(`<label class="sm" for="cu"><b>Project URL</b></label><input id="cu" name="url" type="url" required placeholder="https://xxxx.supabase.co" autocomplete="off">
<label class="sm" for="ck"><b>Publishable (anon) key</b></label><input id="ck" name="key" type="text" required placeholder="sb_publishable_… arba eyJ…" autocomplete="off">`,
 `<button class="b" value="go">Toliau</button>`,`<p class="sm">Pirmas kartas šiame įrenginyje. Įklijuok du dalykus iš savo Supabase projekto (<b>Project Settings → API Keys / Data API</b>). Juos reikia įvesti tik vieną kartą.</p>`));
 return loop(async({v})=>{const url=v.url.trim().replace(/\/+$/,''),key=v.key.trim();if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url))throw new Error('URL turi atrodyti taip: https://xxxx.supabase.co');
  const c={url,key};localStorage.setItem(CFG,JSON.stringify(c));return c})}
async function stepLogin(){
 screen(form(`<label class="sm" for="ce"><b>El. paštas</b></label><input id="ce" name="email" type="email" required autocomplete="email">
<label class="sm" for="cp"><b>Slaptažodis</b></label><input id="cp" name="pass" type="password" required minlength="8" autocomplete="current-password">`,
 `<button class="b" value="in">Prisijungti</button><button class="g" value="up">Sukurti paskyrą</button>`,`<p class="sm">Prisijunk prie savo planerio paskyros. Pirmą kartą spausk „Sukurti paskyrą“.</p>`)+`<p class="sm mut" style="margin-top:10px"><button class="lnk" id="cfgreset" type="button" style="text-decoration:underline">Pakeisti Supabase projektą</button></p>`);
 ov.querySelector('#cfgreset').onclick=()=>{localStorage.removeItem(CFG);location.reload()};
 return loop(async({btn,v})=>{if(btn==='up'){const{data,error}=await sb.auth.signUp({email:v.email.trim(),password:v.pass});if(error)throw new Error(ltErr(error));if(!data.session){msg('Patikrink el. paštą ir paspausk patvirtinimo nuorodą. Tada grįžk čia ir spausk „Prisijungti“.');return}return data.session}
  const{data,error}=await sb.auth.signInWithPassword({email:v.email.trim(),password:v.pass});if(error)throw new Error(ltErr(error));return data.session})}
function ltErr(e){const m=(e?.message||'').toLowerCase();if(m.includes('invalid login'))return'Neteisingas el. paštas arba slaptažodis.';if(m.includes('email not confirmed'))return'El. paštas dar nepatvirtintas. Paspausk nuorodą laiške.';if(m.includes('already registered'))return'Toks vartotojas jau yra. Spausk „Prisijungti“.';if(m.includes('password'))return'Slaptažodis per silpnas (bent 8 simboliai).';if(m.includes('fetch'))return'Nėra ryšio su Supabase. Patikrink internetą ir URL.';return e?.message||'Klaida'}
async function stepKey(){
 const{data:meta,error}=await sb.from('planner_meta').select('*').maybeSingle();
 if(error)throw new Error(error.message.includes('does not exist')||error.code==='42P01'||error.code==='PGRST205'?'Supabase lentelių dar nėra. Paleisk SQL iš instrukcijos (SQL Editor → Run).':error.message);
 if(!meta){
  screen(form(`<label class="sm" for="k1"><b>Šifravimo frazė</b></label><input id="k1" name="a" type="password" required minlength="10" autocomplete="new-password">
<label class="sm" for="k2"><b>Pakartok frazę</b></label><input id="k2" name="b" type="password" required minlength="10" autocomplete="new-password">`,`<button class="b">Sukurti ir užšifruoti</button>`,
  `<p class="sm">Sukurk <b>šifravimo frazę</b> (bent 10 simbolių, pvz., keturi atsitiktiniai žodžiai). Ja užrakinami visi tavo duomenys šiame įrenginyje prieš juos išsiunčiant.</p><div class="tip" style="margin:8px 0"><span><b>Svarbu:</b> frazės niekas negali atkurti, net aš. Pamiršus ją, duomenų iš debesies atrakinti nebeįmanoma. Užsirašyk ją ant popieriaus ir laikyk saugiai.</span></div>`));
  return loop(async({v})=>{if(v.a!==v.b)throw new Error('Frazės nesutampa.');if(v.a.length<10)throw new Error('Per trumpa frazė.');msg('Kuriamas raktas…');const salt=rnd(16);K=await derive(v.a,salt);const c=await encS('martynos2027-ok');
   const{error}=await sb.from('planner_meta').insert({salt:b64(salt),check_iv:c.iv,check_data:c.data});if(error)throw new Error(error.message);await kset('k:'+uid,K);return K})}
 screen(form(`<label class="sm" for="k1"><b>Šifravimo frazė</b></label><input id="k1" name="a" type="password" required autocomplete="current-password">`,`<button class="b">Atrakinti</button>`,`<p class="sm">Įvesk savo šifravimo frazę, kad šis įrenginys galėtų atrakinti tavo duomenis. Tai reikia padaryti tik vieną kartą kiekviename įrenginyje.</p>`));
 return loop(async({v})=>{msg('Tikrinama…');K=await derive(v.a,unb64(meta.salt));try{if(await decS(meta.check_iv,meta.check_data)!=='martynos2027-ok')throw 0}catch{K=null;throw new Error('Neteisinga frazė.')}await kset('k:'+uid,K);return K})}

/* ---- outbox (encrypted rows waiting to be sent) ---- */
let outbox={};try{outbox=JSON.parse(localStorage.getItem(OUT)||'{}')}catch{}
const saveOut=()=>{try{localStorage.setItem(OUT,JSON.stringify(outbox))}catch{}};
let flushing=false,flushAgain=false,onErr=()=>{};
async function flushOut(){if(!sb||!uid)return;if(flushing){flushAgain=true;return}flushing=true;
 try{for(;;){const rows=Object.values(outbox).slice(0,200);if(!rows.length)break;const{error}=await sb.from('planner_items').upsert(rows.map(r=>({user_id:uid,id:r.id,iv:r.iv,data:r.data,deleted:r.deleted})));if(error)throw error;
  rows.forEach(r=>{if(outbox[r.id]&&outbox[r.id].v===r.v)delete outbox[r.id]});saveOut()}}
 catch(e){onErr(e)}finally{flushing=false;if(flushAgain){flushAgain=false;setTimeout(flushOut,500)}}}
let seq=0;
async function setItem(id,o){const h=await hid(id),c=await encS(JSON.stringify(o||{id,_del:1}));outbox[h]={id:h,iid:id,iv:c.iv,data:c.data,deleted:!o,v:++seq};saveOut();clearTimeout(setItem.t);setItem.t=setTimeout(flushOut,250)}

/* ---- pull ---- */
async function decRow(r){if(!r.data)return undefined;try{const o=JSON.parse(await decS(r.iv,r.data));return r.deleted||o._del?{id:o.id,_del:1}:o}catch{return undefined}}
async function pullAll(){const m=new Map();let from=0,maxT='';for(;;){const{data,error}=await sb.from('planner_items').select('id,iv,data,deleted,updated_at').order('id').range(from,from+999);if(error)throw error;
  for(const r of data){if(r.updated_at>maxT)maxT=r.updated_at;const o=await decRow(r);if(o&&o.id&&!o._del)m.set(o.id,o)}if(data.length<1000)break;from+=1000}
 if(maxT)localStorage.setItem(LAST,maxT);return m}
async function pullSince(cb){const since=localStorage.getItem(LAST);if(!since)return;const{data,error}=await sb.from('planner_items').select('id,iv,data,deleted,updated_at').gt('updated_at',since).order('updated_at').limit(1000);if(error)return;
 let maxT=since;for(const r of data){if(r.updated_at>maxT)maxT=r.updated_at;if(outbox[r.id])continue;const o=await decRow(r);if(!o?.id)continue;cb(o.id,o._del?null:o)}localStorage.setItem(LAST,maxT)}

/* ---- photos (encrypted in Storage bucket "photos") ---- */
const urls=new Map();
const PHC={async ok(){return!!(sb&&uid&&K)},
 async up(blob){const iv=rnd(12),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},K.aes,await blob.arrayBuffer())),all=new Uint8Array(12+ct.length);all.set(iv);all.set(ct,12);
  const path=uid+'/'+hex(rnd(16))+'.bin';const{error}=await sb.storage.from('photos').upload(path,new Blob([all],{type:'application/octet-stream'}),{contentType:'application/octet-stream',upsert:false});if(error)throw new Error(error.message);return path},
 async get(path){const{data,error}=await sb.storage.from('photos').download(path);if(error)throw error;const u=new Uint8Array(await data.arrayBuffer());return new Blob([await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12)},K.aes,u.slice(12))],{type:'image/jpeg'})},
 async url(path){if(!urls.has(path))urls.set(path,PHC.get(path).then(b=>URL.createObjectURL(b)));return urls.get(path)},
 async del(path){await sb.storage.from('photos').remove([path])}};

/* ---- public API ---- */
window.Cloud={PH:PHC,
 get email(){return Cloud._email||''},
 async start({onAll,onOne,onStatus,getItems}){
  cfg=cfgGet()||await stepConfig();
  sb=supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'mrt27-auth'}});
  let{data:{session}}=await sb.auth.getSession();
  if(!session)session=await stepLogin();
  uid=session.user.id;Cloud._email=session.user.email;
  K=await kget('k:'+uid);
  if(!K){K=await loopRetry(stepKey)}
  hideUI();
  onErr=e=>onStatus('Nepavyko nusiųsti, bandysiu dar kartą'+(navigator.onLine?'':' (nėra interneto)'));
  const store={doc:p=>{const id=p.slice(p.lastIndexOf('/')+1);return{set:o=>setItem(id,o),delete:()=>setItem(id,null)}}};
  const sync=async()=>{try{onStatus('Sinchronizuojama…');await flushOut();const m=await pullAll();
    onAll(m,Object.values(outbox).map(r=>[r.iid,r.deleted]));onStatus('Užšifruota ir sinchronizuota');}catch(e){onStatus(navigator.onLine?'Nepavyko prisijungti prie Supabase':'Nėra interneto. Įrašai saugomi šiame įrenginyje.')}};
  await sync();
  sb.channel('mrt27').on('postgres_changes',{event:'*',schema:'public',table:'planner_items',filter:'user_id=eq.'+uid},async p=>{const r=p.new;if(!r||!r.id||outbox[r.id])return;const o=await decRow(r);if(!o?.id)return;if(r.updated_at>(localStorage.getItem(LAST)||''))localStorage.setItem(LAST,r.updated_at);onOne(o.id,o._del?null:o)}).subscribe();
  const again=()=>{flushOut();pullSince((id,o)=>onOne(id,o))};
  addEventListener('online',()=>{onStatus('Užšifruota ir sinchronizuota');again()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)again()});
  setInterval(()=>{if(Object.keys(outbox).length)flushOut()},15000);
  return{store,hid}},
 async lock(){await kclear();Object.keys(localStorage).filter(k=>k.startsWith('mrt27-')||k==='martynos2027-v1').forEach(k=>{if(k!==CFG)localStorage.removeItem(k)});try{await sb.auth.signOut()}catch{}location.reload()},
 pending(){return Object.keys(outbox).length}};
async function loopRetry(fn){for(;;){try{return await fn()}catch(e){screen(`<p class="sm" style="color:var(--st,#b54b66)">${esc(e.message||e)}</p><div class="row"><button class="b" id="rt">Bandyti dar kartą</button></div>`);await new Promise(r=>ov.querySelector('#rt').onclick=r)}}}
})();
