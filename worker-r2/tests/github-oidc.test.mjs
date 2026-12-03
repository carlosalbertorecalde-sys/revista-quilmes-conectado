import test from "node:test";import assert from "node:assert/strict";import {autorizarGithub} from "../src/github-oidc.mjs";
const now=Date.parse("2026-11-29T18:30:00Z"),t=now/1000,repo="carlosalbertorecalde-sys/revista-quilmes-conectado";
const workflow=repo+"/.github/workflows/qc-alerta-almacenamiento.yml@refs/heads/main";
const kp=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const jwk={...await crypto.subtle.exportKey("jwk",kp.publicKey),kid:"test-key",alg:"RS256",use:"sig"};
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const claims={iss:"https://token.actions.githubusercontent.com",aud:"quilmes-conectado-r2-monitor",repository:repo,repository_id:"1468116997",ref:"refs/heads/main",workflow_ref:workflow,event_name:"schedule",iat:t-1,nbf:t-1,exp:t+299};
let requests=0;const fetcher=async(url,opts)=>{requests++;assert.equal(url,"https://token.actions.githubusercontent.com/.well-known/jwks");assert.equal(opts.redirect,"manual");return Response.json({keys:[jwk]})};
async function req(p={},h={},tamper=false){const input=enc({alg:"RS256",kid:"test-key",...h})+"."+enc({...claims,...p});let sig=Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",kp.privateKey,new TextEncoder().encode(input)));if(tamper)sig[0]^=1;return new Request("https://example.invalid",{headers:{Authorization:"Bearer "+input+"."+sig.toString("base64url")}})}
test("OIDC firma y alcance exactos",async()=>{assert.equal(await autorizarGithub(await req(),fetcher,now),true)});
test("OIDC otros repos, workflows, ramas, audience y eventos rechazados sin consultar claves",async()=>{const before=requests;for(const p of [{repository_id:"1"},{repository:"other/repo"},{ref:"refs/heads/feature"},{workflow_ref:"otro"},{aud:"otro"},{event_name:"pull_request"},{job_workflow_ref:"otro"},{exp:t-1},{iat:t-601}])assert.equal(await autorizarGithub(await req(p),fetcher,now),false);assert.equal(requests,before)});
test("OIDC rechaza algoritmo, firma alterada y fallo de claves",async()=>{assert.equal(await autorizarGithub(await req({},{alg:"none"}),fetcher,now),false);assert.equal(await autorizarGithub(await req({}, {},true),fetcher,now),false);assert.equal(await autorizarGithub(await req(),async()=>new Response("",{status:503}),now),false)});

test("OIDC normaliza JWK y conserva rechazo con diagnóstico acotado",async()=>{let stage;const source=async()=>Response.json({keys:[{...jwk,ext:false,key_ops:["sign"]}]});assert.equal(await autorizarGithub(await req(),source,now,s=>stage=s),true);assert.equal(stage,undefined);assert.equal(await autorizarGithub(await req(),async()=>new Response("",{status:403}),now,s=>stage=s),false);assert.equal(stage,"keys-http");assert.equal(await autorizarGithub(await req({}, {},true),fetcher,now,s=>stage=s),false);assert.equal(stage,"signature")});

test("OIDC no acepta redirecciones",async()=>{assert.equal(await autorizarGithub(await req(),async()=>new Response(null,{status:302,headers:{Location:"https://example.invalid"}}),now),false)});

