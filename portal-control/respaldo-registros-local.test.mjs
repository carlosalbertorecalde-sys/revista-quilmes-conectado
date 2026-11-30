import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {crearCopia} from './respaldo-registros.mjs';
const html=await readFile(new URL('../herramientas/recuperar-respaldo.html',import.meta.url),'utf8');
const original=await readFile(new URL('./respaldo-registros.mjs',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const verify=original.slice(original.indexOf('export async function verificarCopia')).replace('export async function','async function').trim();
test('verificador offline coincide con el formato del servidor y bloquea conexiones',()=>{assert.ok(script.includes(verify));assert.match(html,/connect-src 'none'/);assert.doesNotMatch(script,/\bfetch\s*\(|localStorage|sessionStorage|XMLHttpRequest/)});
const date='2026-11-30T00:00:00Z',id='11111111-1111-4111-8111-111111111111',clave=new Uint8Array(32).fill(7);
const meta={id,person:'FICTICIO',business:'Comercio prueba',phone:'0000000',address:'',edition:'2026-12',format:'half',payment:'promo',adType:'image/png',receiptType:'',payState:'free',adState:'approved',included:'true',created:date,updated:date};
let body;await crearCopia({clave,ahora:new Date(date),leerConsistente:fn=>fn(async()=>({objects:[{key:'solicitudes/v2/registros/'+id,customMetadata:meta}],truncated:false})),guardarPrivado:async x=>{body=x.body;return true}});
function fixture(){
 const els=Object.fromEntries(['file','key','verify','status','recover','clear'].map(id=>[id,{value:'',files:[],hidden:true,textContent:''}]));
 let calls=0;
 const context=vm.createContext({document:{getElementById:id=>els[id]},TextEncoder,TextDecoder,Uint8Array,crypto:globalThis.crypto,confirm:()=>{calls++;return false}});
 vm.runInContext(script,context);
 els.file.files=[{size:Buffer.byteLength(body),text:async()=>body}];els.key.value='07'.repeat(32);
 return {els,confirmCalls:()=>calls};
}
test('recuperación local verifica una copia real sin mostrar los datos ni dejar la clave',async()=>{const {els}=fixture();await els.verify.onclick();assert.match(els.status.textContent,/Registros recuperables: 1/);assert.doesNotMatch(els.status.textContent,/FICTICIO/);assert.equal(els.key.value,'');assert.equal(els.recover.hidden,false);els.clear.onclick();assert.equal(els.recover.hidden,true)});
test('clave incorrecta no permite exportar',async()=>{const {els}=fixture();els.key.value='08'.repeat(32);await els.verify.onclick();assert.match(els.status.textContent,/No se pudo verificar/);assert.equal(els.recover.hidden,true)});
test('exportar datos legibles requiere confirmación',async()=>{const f=fixture();await f.els.verify.onclick();f.els.recover.onclick();assert.equal(f.confirmCalls(),1);assert.equal(f.els.recover.hidden,false)});
