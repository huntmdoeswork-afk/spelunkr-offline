"use strict";
const MEDIA='spk-media-v1', LIB='spk-lib', PAUSE_MS=4000;
let CAT=null, view={tab:'channels',ch:null,dlOnly:false}, sel=new Map(), lib=JSON.parse(localStorage.getItem(LIB)||'{}'), queue=[], busy=false;
const $=s=>document.querySelector(s), main=$('#main');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=d=>{d=Math.round(d||0);const h=d/3600|0,m=(d%3600)/60|0,s=d%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s).padStart(2,'0')};
const key=i=>i.id+'/'+i.f;
const dlUrl=i=>'https://archive.org/download/'+encodeURIComponent(i.id)+'/'+i.f.split('/').map(encodeURIComponent).join('/');
const corsUrl=i=>'https://archive.org/cors/'+encodeURIComponent(i.id)+'/'+i.f.split('/').map(encodeURIComponent).join('/');
const pageUrl=i=>'https://archive.org/details/'+encodeURIComponent(i.id);
const saveLib=()=>localStorage.setItem(LIB,JSON.stringify(lib));
const licName=i=>i.l==='pd'?'PUBLIC DOMAIN':'CC '+((i.u||'').match(/licenses\/([a-z-]+)/i)||[,''])[1].toUpperCase();
async function load(){CAT=await (await fetch('catalog.json')).json();render()}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{view.tab=b.dataset.tab;view.ch=null;document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('on',x===b));render()});
function render(){window.scrollTo(0,0);if(view.tab==='library')return renderLib();if(view.tab==='about')return renderAbout();view.ch?renderCh():renderList();updBar()}
function renderList(){main.innerHTML=CAT.channels.map(c=>`<div class="ch" data-s="${c.slug}"><span class="no">${c.no}</span><span class="nm">${esc(c.name)}</span><span class="ct"><b>${c.dl}</b> offline<br>${c.items.length} total</span></div>`).join('')+`<p class="muted">Catalog snapshot ${CAT.built}. Gold count = titles whose archive.org license is public domain or Creative Commons.</p>`;
main.querySelectorAll('.ch').forEach(e=>e.onclick=()=>{view.ch=CAT.channels.find(c=>c.slug===e.dataset.s);render()})}
function renderCh(){const c=view.ch,items=c.items.filter(i=>!view.dlOnly||i.l);
main.innerHTML=`<div class="top"><button class="btn" id="back">Back</button><h2>${c.no} ${esc(c.name)}</h2></div>
<div class="tools"><label><input type="checkbox" id="dlo" ${view.dlOnly?'checked':''}> Downloadable only</label><button class="btn" id="all">Select all</button><button class="btn" id="none">Clear</button><a href="https://spelunkr.tv/${c.slug}" target="_blank" rel="noopener">Watch live (Spelunkr)</a></div>`+
(items.length?items.map(i=>{const k=key(i),have=lib[k];return `<div class="it">${i.l&&!have?`<input type="checkbox" data-k="${esc(k)}" ${sel.has(k)?'checked':''}>`:'<span style="width:24px;flex:none"></span>'}<div class="tx"><div class="t">${esc(i.t)}</div><div class="m">${have?'<span class="tag ok">SAVED</span>':i.l?`<span class="tag ${i.l}">${licName(i)}</span>`:'<span class="tag so">STREAM ONLY</span>'}${i.y?esc(i.y)+' &middot; ':''}${fmt(i.d)}</div></div><a class="st" href="${pageUrl(i)}" target="_blank" rel="noopener">archive.org</a></div>`}).join(''):'<p class="muted">No downloadable titles on this channel. Untick the filter to see stream-only links.</p>');
$('#back').onclick=()=>{view.ch=null;render()};$('#dlo').onchange=e=>{view.dlOnly=e.target.checked;renderCh()};
$('#all').onclick=()=>{items.forEach(i=>{if(i.l&&!lib[key(i)])sel.set(key(i),i)});renderCh();updBar()};$('#none').onclick=()=>{sel.clear();renderCh();updBar()};
main.querySelectorAll('input[data-k]').forEach(b=>b.onchange=()=>{const i=c.items.find(x=>key(x)===b.dataset.k);b.checked?sel.set(b.dataset.k,i):sel.delete(b.dataset.k);updBar()})}
function updBar(){const n=sel.size,bar=$('#bar');bar.classList.toggle('hidden',!n||view.tab!=='channels');$('#barTxt').textContent=n+' selected'}
$('#dlBtn').onclick=async()=>{if(navigator.storage&&navigator.storage.persist)try{await navigator.storage.persist()}catch(e){}
for(const[k,i]of sel){if(!queue.find(q=>q.k===k))queue.push({k,i,ch:view.ch.name,got:0,tot:0,st:'waiting'})}sel.clear();updBar();if(view.ch)renderCh();drawQ();runQ()};
function drawQ(){const q=$('#queue'),act=queue.filter(x=>x.st!=='done');q.classList.toggle('hidden',!act.length);
q.innerHTML=`<b style="color:var(--gold)">Downloads</b> <span class="muted">(one at a time, to keep load on the Archive light)</span>`+act.map(x=>`<div style="margin-top:6px">${esc(x.i.t)} <span class="muted">${x.st}${x.tot?' '+(x.got/1048576).toFixed(0)+'/'+(x.tot/1048576).toFixed(0)+' MB':x.got?' '+(x.got/1048576).toFixed(0)+' MB':''}</span><div class="prog"><i style="width:${x.tot?100*x.got/x.tot:0}%"></i></div></div>`).join('')}
async function runQ(){if(busy)return;busy=true;const cache=await caches.open(MEDIA);
while(true){const x=queue.find(q=>q.st==='waiting');if(!x)break;x.st='downloading';drawQ();
try{const url=dlUrl(x.i),r=await fetch(corsUrl(x.i),{mode:'cors'});if(!r.ok)throw new Error('HTTP '+r.status);x.tot=+r.headers.get('content-length')||0;
let last=0;const counter=new TransformStream({transform(ch,ctl){x.got+=ch.byteLength;const t=Date.now();if(t-last>400){last=t;drawQ()}ctl.enqueue(ch)}});
await cache.put(url,new Response(r.body.pipeThrough(counter),{headers:{'Content-Type':'video/mp4','Content-Length':String(x.tot||x.got)}}));
lib[x.k]={id:x.i.id,f:x.i.f,t:x.i.t,y:x.i.y,d:x.i.d,l:x.i.l,u:x.i.u||'',ch:x.ch,bytes:x.got,at:Date.now()};saveLib();x.st='done'}
catch(e){x.st='failed ('+e.message+')';try{await cache.delete(dlUrl(x.i))}catch(_){}}
drawQ();if(view.tab==='library')renderLib();await new Promise(r=>setTimeout(r,PAUSE_MS))}busy=false;drawQ()}
async function renderLib(){$('#bar').classList.add('hidden');const ks=Object.keys(lib).sort((a,b)=>lib[b].at-lib[a].at);let est='';
if(navigator.storage&&navigator.storage.estimate){const e=await navigator.storage.estimate();est=`Using ${(e.usage/1073741824).toFixed(2)} GB of ${(e.quota/1073741824).toFixed(1)} GB available to this app.`}
main.innerHTML=`<div class="top"><h2>Library</h2><label class="btn gold">Add my videos<input type="file" id="imp" accept="video/*,audio/*" multiple hidden></label></div><p class="muted">${est} These play with no connection.</p>`+(ks.length?ks.map(k=>{const i=lib[k];return `<div class="it"><div class="tx"><div class="t">${esc(i.t)}</div><div class="m"><span class="tag ${i.l==='mine'?'ok':i.l}">${i.l==='pd'?'PD':i.l==='mine'?'MINE':'CC'}</span>${esc(i.ch)} ${i.d?'&middot; '+fmt(i.d):''} &middot; ${(i.bytes/1048576).toFixed(0)} MB</div></div><button class="btn gold" data-p="${esc(k)}">Play</button> <button class="btn maroon" data-d="${esc(k)}">Delete</button></div>`}).join(''):'<p class="muted">Nothing saved yet. Open a channel, tick titles, tap Download.</p>');
$('#imp').onchange=async e=>{const c=await caches.open(MEDIA);for(const f of e.target.files){const src=location.origin+location.pathname.replace(/[^/]*$/,'')+'mine/'+Date.now()+'-'+encodeURIComponent(f.name);await c.put(src,new Response(f,{headers:{'Content-Type':f.type||'video/mp4','Content-Length':String(f.size)}}));lib['mine:'+src]={src,t:f.name.replace(/\.[^.]+$/,''),y:'',d:0,l:'mine',mime:f.type||'video/mp4',ch:'My media',bytes:f.size,at:Date.now()}}saveLib();renderLib()};
main.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>play(b.dataset.p));main.querySelectorAll('[data-d]').forEach(b=>b.onclick=async()=>{const i=lib[b.dataset.d];if(!confirm('Delete "'+i.t+'" from this phone?'))return;await (await caches.open(MEDIA)).delete(i.src||dlUrl(i));delete lib[b.dataset.d];saveLib();renderLib()})}
let objUrl=null;async function play(k){const i=lib[k],r=await (await caches.open(MEDIA)).match(i.src||dlUrl(i));if(!r){alert('File missing. Download it again.');delete lib[k];saveLib();return renderLib()}
const b=await r.blob();if(objUrl)URL.revokeObjectURL(objUrl);objUrl=URL.createObjectURL(new Blob([b],{type:i.mime||'video/mp4'}));$('#ptitle').textContent=i.t;const v=$('#video');v.src=objUrl;$('#player').classList.remove('hidden');v.play().catch(()=>{})}
$('#pclose').onclick=()=>{const v=$('#video');v.pause();v.removeAttribute('src');v.load();$('#player').classList.add('hidden');if(objUrl){URL.revokeObjectURL(objUrl);objUrl=null}};
function renderAbout(){$('#bar').classList.add('hidden');main.innerHTML=`<div class="card"><h3>Support the Archive</h3><p>Every file here comes from the Internet Archive. If you use this, give back.</p><a class="btn gold" style="display:inline-block;text-decoration:none" href="https://archive.org/donate" target="_blank" rel="noopener">Donate to the Internet Archive</a></div>
<div class="card"><h3>Visual Radio</h3><p class="muted">Archive TV you can carry offline. Lineups courtesy of Spelunkr.</p></div><div class="card"><h3>How it works</h3><p class="muted">Channel lineups come from a snapshot of <a href="https://spelunkr.tv" target="_blank" rel="noopener">spelunkr.tv</a>. Only items whose archive.org license field is public domain or Creative Commons, or that were published in 1930 or earlier (US public domain), can be downloaded. Everything else links out to archive.org to stream. Downloads run one at a time, straight from archive.org to this phone, with a pause between files.</p><p class="muted">Not affiliated with Spelunkr or the Internet Archive. Check each item's archive.org page for license terms. CC "NC" and "ND" items are for personal, non-commercial, unmodified use.</p></div>
<div class="card"><h3>Install</h3><p class="muted">iPhone: Safari &rarr; Share &rarr; Add to Home Screen. Android: Chrome menu &rarr; Install app. Open it from the home screen so downloads are kept with the app.</p></div>`}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
load();
