import test from "node:test";import assert from "node:assert/strict";import {limpiezaSegura,leerEdicionesSeguras} from "../src/limpieza-automatica.mjs";
const DAY=86400000,now=100*DAY,head="a".repeat(40),key="qc/00000000-0000-0000-0000-000000000001.webp",other="qc/00000000-0000-0000-0000-000000000002.webp",empty={_pages:1,_layouts:{}},ref={...empty,1:{image:"https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/imagenes/"+other}};
function fixture(){
 const db=new Map(),removed=[],store={get:async k=>db.get(k),put:async(k,v)=>db.set(k,v)};
 const bucket={list:async()=>({objects:[key,other,"unknown.webp"].filter(k=>!removed.includes(k)).map(key=>({key,size:12,uploaded:new Date(now-10*DAY)})),truncated:false}),delete:async ks=>removed.push(...ks)};
 const read=async()=>({head,manifests:[empty,ref]});
 return {store,bucket,read,removed};
}
test("cuarentena de 7 días, protege borrador y prefijos desconocidos",async()=>{const f=fixture();for(let i=0;i<7;i++){const r=await limpiezaSegura(f.store,f.bucket,now+i*DAY,f.read);assert.equal(r.eliminados,0)}const r=await limpiezaSegura(f.store,f.bucket,now+7*DAY,f.read);assert.equal(r.eliminados,1);assert.deepEqual(f.removed,[key])});
test("cambio de edición antes de borrar cancela y reinicia cuarentena",async()=>{const f=fixture();for(let i=0;i<7;i++)await limpiezaSegura(f.store,f.bucket,now+i*DAY,f.read);let calls=0;const r=await limpiezaSegura(f.store,f.bucket,now+7*DAY,async()=>({...await f.read(),head:++calls===1?head:"b".repeat(40)}));assert.equal(r.estado,"suspendida");assert.deepEqual(f.removed,[])});
test("fallo de red no borra y reinicia cuarentena",async()=>{const f=fixture();for(let i=0;i<7;i++)await limpiezaSegura(f.store,f.bucket,now+i*DAY,f.read);assert.equal((await limpiezaSegura(f.store,f.bucket,now+7*DAY,async()=>{throw Error("sin red")})).estado,"suspendida");assert.equal((await limpiezaSegura(f.store,f.bucket,now+8*DAY,f.read)).eliminados,0)});
test("referencias en metadatos protegidas",async()=>{const f=fixture();const read=async()=>({head,manifests:[{...empty,_cover:{image:"https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/imagenes/"+key}},ref]});for(let i=0;i<9;i++)await limpiezaSegura(f.store,f.bucket,now+i*DAY,read);assert.deepEqual(f.removed,[])});
test("Cloudflare Pages distinto de GitHub impide lectura segura",async()=>{await assert.rejects(leerEdicionesSeguras(async url=>Response.json(url.includes("/git/ref/")?{object:{sha:head}}:url.includes("pages.dev")?{...empty,_pages:2}:empty)))});
