import test from "node:test";import assert from "node:assert/strict";import {diagnosticoLectura} from "../src/diagnostico-lectura.mjs";
test("diagnóstico solo de lectura, coincidencia y error seguro",async()=>{
 const calls=[];const m={_pages:1,_layouts:{}};
 const ok=await diagnosticoLectura(async(url,init)=>{calls.push({url,init});return {status:200,ok:true,json:async()=>url.includes("/git/ref/")?{object:{sha:"a".repeat(40)}}:m}});
 assert.equal(ok.coinciden,true);assert.equal(calls.length,6);assert.ok(calls.every(c=>!c.init.method&&!c.init.headers.Authorization));
 const fail=await diagnosticoLectura(async()=>{throw new TypeError("Sin red")});assert.equal(fail.coinciden,false);assert.equal(fail.github.error,"TypeError");
});

