import test from "node:test";import assert from "node:assert/strict";import {webcrypto} from "node:crypto";if(!globalThis.crypto)globalThis.crypto=webcrypto;
import {decidirAviso,autorizarMonitor} from "../src/monitor.mjs";
const now=Date.parse("2026-11-29T12:00:00Z");
test("umbrales, cambios, deduplicación y recordatorio diario",()=>{const a=decidirAviso(7e9,null,now);assert.equal(a.notify,true);assert.equal(a.level,7);assert.equal(decidirAviso(7e9,a.record,now+1000).notify,false);const b=decidirAviso(8e9,a.record,now+1000);assert.equal(b.level,8);assert.equal(b.notify,true);assert.equal(decidirAviso(9e9,b.record,now+2000).level,9);assert.equal(decidirAviso(8e9,b.record,now+86400000).notify,true);assert.equal(decidirAviso(0,b.record,now+3000).notify,false)});
test("autorización monitor",async()=>{const s="x".repeat(40);const req=t=>new Request("https://example.org",{headers:{Authorization:"Bearer "+t}});assert.equal(await autorizarMonitor(req(s),s),true);assert.equal(await autorizarMonitor(req("y".repeat(40)),s),false);assert.equal(await autorizarMonitor(req(s),""),false)});

