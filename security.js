'use strict';
const Security=(()=>{
const MAX=8*1024*1024, ITER=600000, fail=()=>{throw Error('Invalid or unsupported backup data')};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=(x,n,empty=false)=>typeof x==='string'&&x.length<=n&&(empty||x.trim().length>0)&&!/[\x00-\x1f\x7f]/.test(x);
const qty=x=>Number.isSafeInteger(x)&&x>=0&&x<=999999;
function row(r){if(!obj(r)||!str(r.id,128)||!['brand','material','color'].every(k=>str(r[k],160))||!str(r.code,80,true)||!['u','p','s'].every(k=>qty(r[k]))||('swatch'in r&&(typeof r.swatch!=='string'||!/^([a-f0-9]{6})(,[a-f0-9]{6}){0,2}$/i.test(r.swatch))))fail();return Object.fromEntries(['id','brand','material','color','code','u','p','s','swatch'].filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]))}
function rows(v){if(!Array.isArray(v)||v.length>2000)fail();let a=v.map(row);for(let keys of [a.map(r=>r.id),a.map(r=>JSON.stringify(['brand','material','color'].map(k=>r[k].trim().toLowerCase())))])if(new Set(keys).size!==a.length)fail();return a}
function history(v){if(!Array.isArray(v)||v.length>10000)fail();return v.map(h=>{if(!obj(h)||!str(h.msg,1024)||!str(h.date,40)||!Number.isFinite(Date.parse(h.date)))fail();return {msg:h.msg,date:h.date}})}
function validate(v){if(!obj(v))fail();return {rows:rows(v.rows),history:history(v.history),undo:null,undoStack:[]}}
function undoEntry(e){if(!obj(e)||!str(e.msg,1024)||!str(e.date,40)||!Number.isFinite(Date.parse(e.date))||!Array.isArray(e.changes)||!e.changes.length||e.changes.length>2000)fail();let ids=new Set();for(const c of e.changes){if(!obj(c)||!str(c.id,128)||ids.has(c.id)||(!c.before&&!c.after))fail();ids.add(c.id);for(const k of ['before','after'])if(c[k]!==null&&row(c[k]).id!==c.id)fail()}return e}
function live(v){validate(v);if(v.undo!==null||!Array.isArray(v.undoStack)||v.undoStack.length>30)fail();v.undoStack.forEach(undoEntry);return v}
function cloud(d){if(!obj(d)||!Number.isSafeInteger(d.rev)||d.rev<0||!str(d.writeId,128)||!Array.isArray(d.appliedIds)||d.appliedIds.length>100||!d.appliedIds.every(x=>str(x,128))||!d.appliedIds.includes(d.writeId))fail();live(d.state);return d}
function cloudWrite(rev,state,id,previous=[]){return cloud({rev,state,writeId:id,appliedIds:[...previous,id].slice(-100)})}
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
const bytes=s=>{if(typeof s!=='string'||s.length>MAX||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))fail();return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
async function key(p,s){if(typeof p!=='string'||p.length>1024||!p.length)fail();let k=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:ITER,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
const aad=enc.encode('Filament Manager encrypted backup v1');
async function encrypt(v,p){if(p.length<12)throw Error('Use at least 12 characters');validate(v);let salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),plain=enc.encode(JSON.stringify(v));if(plain.length>5*1024*1024)fail();let data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},await key(p,salt),plain);return {format:'fm-encrypted-v1',iterations:ITER,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(data))}}
async function decrypt(v,p){if(v.format!=='fm-encrypted-v1'||v.iterations!==ITER)fail();let s=bytes(v.salt),iv=bytes(v.iv),d=bytes(v.data);if(s.length!==16||iv.length!==12||d.length<16)fail();return validate(JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},await key(p,s),d))))}
const csv=v=>{let s=String(v);return '"'+(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'};
return {MAX,row,rows,validate,live,undoEntry,cloud,cloudWrite,encrypt,decrypt,csv};})();
