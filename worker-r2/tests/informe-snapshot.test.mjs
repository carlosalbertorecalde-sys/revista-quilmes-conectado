import test from "node:test";import assert from "node:assert/strict";import {ControlCarga} from "../src/control.mjs";
const head="a".repeat(40),now=Date.parse("2026-11-29T12:00:00Z"),key="qc/00000000-0000-0000-0000-000000000001.webp";
test("informe externo autenticado no borra y protege ambas ediciones",async()=>{
 const data=new Map(),storage={get:async k=>data.get(k),put:async(k,v)=>data.set(k,v)};
 const bucket={list:async()=>({objects:[{key,size:12,uploaded:new Date(now-9*86400000)}],truncated:false}),delete:async()=>{throw Error("Prohibido borrar")}};
 const c=new ControlCarga(storage,bucket),empty={_pages:1,_layouts:{}};
 const first=await c.revisarLimpieza(now,{head,manifests:[empty,empty]});assert.equal(first.candidatos,1);assert.equal(first.confirmados,0);
 const protectedDraft={...empty,1:{image:"https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/imagenes/"+key}};
 const next=await c.revisarLimpieza(now+86400000,{head,manifests:[empty,protectedDraft]});assert.equal(next.protegidos,1);assert.equal(next.confirmados,0);
 const state=await c.estadoMantenimiento();assert.equal(state.revision.soloInforme,true);assert.equal(state.revision.candidatos,0);
 await assert.rejects(c.revisarLimpieza(now+2*86400000,{head:"bad",manifests:[empty,empty]}));
});

