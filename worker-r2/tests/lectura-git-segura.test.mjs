import test from "node:test";import assert from "node:assert/strict";import {parseGitRef,leerHead} from "../src/lectura-git-segura.mjs";
const head="a".repeat(40),packet=s=>Buffer.byteLength(s)+4;
const pkt=s=>packet(s).toString(16).padStart(4,"0")+s;
const adv=pkt("# service=git-upload-pack\n")+"0000"+pkt(head+" HEAD\0symref=HEAD:refs/heads/main\n")+pkt(head+" refs/heads/main\n")+"0000";
test("referencia Git pública válida y alternativa solo ante 403",async()=>{assert.equal(parseGitRef(Buffer.from(adv)),head);const calls=[];const got=await leerHead(async(url,opts)=>{calls.push(url);assert.equal(opts.redirect,"manual");return calls.length===1?new Response(null,{status:403}):new Response(adv,{headers:{"Content-Type":"application/x-git-upload-pack-advertisement"}})});assert.equal(got,head);assert.equal(calls.length,2)});
test("referencias incompletas y redirecciones no autorizan borrado",async()=>{assert.throws(()=>parseGitRef(Buffer.from(adv.slice(0,-4))));assert.throws(()=>parseGitRef(Buffer.from(adv.replace("refs/heads/main\n","refs/heads/other\n"))));await assert.rejects(leerHead(async()=>new Response(null,{status:302,headers:{Location:"https://example.invalid"}})))});

