// Credencial local cifrada con AES-GCM y clave WebCrypto no exportable.
// No protege frente a JavaScript malicioso ejecutado en este mismo origen.
'use strict';
window.qcSessionVault=(()=>{
 const origin='https://revista-quilmes-conectado.pages.dev',name='qc-admin-session-v1';
 function db(){return new Promise((resolve,reject)=>{if(location.origin!==origin||!isSecureContext||!globalThis.crypto?.subtle||!globalThis.indexedDB)return reject(Error('Guardado no disponible en este navegador.'));const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('vault');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('No se pudo abrir el guardado local.'));r.onblocked=()=>reject(Error('Guardado local ocupado.'));})}
 async function op(mode,fn){const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction('vault',mode);let v;const q=fn(tx.objectStore('vault'));q.onsuccess=()=>{v=q.result};tx.oncomplete=()=>resolve(v);tx.onerror=tx.onabort=()=>reject(Error('No se pudo completar el guardado local.'));})}finally{d.close()}}
 async function save(value){if(typeof value!=='string'||!value||value.length>512)throw Error('Credencial inválida.');const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value));await op('readwrite',s=>s.put({key,iv,data},'session'))}
 async function read(){const rec=await op('readonly',s=>s.get('session'));if(!rec)return '';if(rec.key.extractable!==false)throw Error('Guardado local inválido.');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:rec.iv},rec.key,rec.data))}
 async function clear(){await op('readwrite',s=>s.delete('session'))}
 return Object.freeze({save,read,clear});
})();
