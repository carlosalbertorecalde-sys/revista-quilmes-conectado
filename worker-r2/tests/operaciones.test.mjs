import test from "node:test";import assert from "node:assert/strict";import {reservarOperacion,reconciliarEstado,PresupuestoR2} from "../src/operaciones.mjs";
const now=Date.parse("2026-11-29T12:00:00Z");
test("topes diarios y reinicio",()=>{const r=reservarOperacion({dia:"2026-11-29",A:9999,B:0},"A",now);assert.equal(r.estado.A,10000);assert.equal(reservarOperacion(r.estado,"A",now).permitido,false);assert.equal(reservarOperacion({dia:"2026-11-29",A:0,B:20000},"B",now).permitido,false);assert.equal(reservarOperacion(r.estado,"A",now+86400000).estado.A,1)});
test("estado corrupto",()=>assert.throws(()=>reservarOperacion({dia:"2026-11-29",A:-1,B:0},"A",now)));
test("reconciliación y avisos",()=>{const s=reconciliarEstado({version:1,bytes:8e9,avisos:[{umbral:7e9,estado:"enviado",bytes:7e9}]},8e9+1);assert.equal(s.avisos.length,2);const t=reconciliarEstado(s,100);assert.equal(t.bytes,100);assert.equal(t.avisos.length,2)});
test("operaciones concurrentes",async()=>{const store={v:{dia:new Date().toISOString().slice(0,10),A:9999,B:0},async get(){return this.v},async put(k,v){this.v=v}};let writes=0;const q=new PresupuestoR2(store,{async put(){writes++;return {}}});const r=await Promise.allSettled([q.put("x",1),q.put("y",1)]);assert.equal(writes,1);assert.equal(r.filter(x=>x.status==="fulfilled").length,1)});

