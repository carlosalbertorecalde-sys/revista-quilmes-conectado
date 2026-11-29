import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker,{CuotaQC} from "../src/worker.mjs";
if(!globalThis.crypto)globalThis.crypto=webcrypto;

// Todo local: no se usan credenciales, red, R2 real ni datos de la revista.
const makeStore=(bytes)=>{
 const map=new Map([["cuota",{version:1,bytes,avisos:[]}]]);
 return {async get(k){return structuredClone(map.get(k))},async put(k,v){map.set(k,structuredClone(v))}};
};
const payload=()=>new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80]);
const endpoint="https://interno";
const request=(path,method="GET",body)=>new Request(endpoint+path,{method,body});
function fixture(bytes){
 let writes=0;
 const objects=new Map();
 const bucket={async put(key,data){writes++;objects.set(key,data);return {key}},async get(key){return objects.has(key)?{body:objects.get(key)}:null},async list(){return {objects:[],truncated:false}}};
 const storage=makeStore(bytes);
 return {storage,objects,writes:()=>writes,quota:new CuotaQC({storage},{QC_IMAGENES:bucket})};
}
for(const level of [7,8]){
 test("aviso de "+level+" GB a través de las rutas internas y deduplicación",async()=>{
  const limit=level*1000000000;
  const f=fixture(limit-12);
  const r=await f.quota.fetch(request("/carga","POST",payload()));
  assert.equal(r.status,201);
  assert.equal(f.writes(),1);
  const state=await (await f.quota.fetch(request("/estado"))).json();
  assert.equal(state.bytes,limit);
  const first=await (await f.quota.fetch(request("/aviso-github","POST"))).json();
  assert.deepEqual(first,{notify:true,level});
  assert.deepEqual(await (await f.quota.fetch(request("/aviso-github","POST"))).json(),{notify:false,level:0});
 });
}
test("bloqueo de 9 GB antes de escribir y sin consumir operación R2",async()=>{
 const f=fixture(9000000000-12);
 const r=await f.quota.fetch(request("/carga","POST",payload()));
 assert.equal(r.status,507);
 assert.equal((await r.json()).nivel,"bloqueado");
 assert.equal(f.writes(),0);
 assert.equal(await f.storage.get("operaciones"),undefined);
 assert.equal((await f.storage.get("cuota")).bytes,9000000000-12);
 assert.deepEqual(await (await f.quota.fetch(request("/aviso-github","POST"))).json(),{notify:true,level:9});
 assert.deepEqual(await (await f.quota.fetch(request("/aviso-github","POST"))).json(),{notify:false,level:0});
 await f.quota.control.reconciliar();
 assert.equal((await f.storage.get("cuota")).bloqueoBytes,undefined);
 assert.deepEqual(await (await f.quota.fetch(request("/aviso-github","POST"))).json(),{notify:false,level:0});
});
test("dos cargas simultáneas: solo una entra, se puede recuperar su contenido",async()=>{
 const f=fixture(9000000000-20);
 const responses=await Promise.all([1,2].map(()=>f.quota.fetch(request("/carga","POST",payload()))));
 assert.deepEqual(responses.map(r=>r.status).sort(),[201,507]);
 const saved=await responses.find(r=>r.status===201).json();
 const read=await f.quota.fetch(request("/objeto/"+saved.key));
 assert.equal(read.status,200);
 assert.deepEqual(new Uint8Array(await read.arrayBuffer()),payload());
 assert.equal(f.writes(),1);
});
test("integración deshabilitada no toca recursos y monitor rechaza clave incorrecta",async()=>{
 const denied=await worker.fetch(new Request("https://example.org/api/carga",{method:"POST",body:payload()}),{QC_ACTIVAR:"0"});
 assert.equal(denied.status,503);
 const bad=await worker.fetch(new Request("https://example.org/monitor/aviso",{method:"POST",headers:{Authorization:"Bearer "+"y".repeat(40)}}),{QC_ACTIVAR:"1",QC_MONITOR_ACTIVO:"1",QC_MONITOR_SECRET:"x".repeat(40)});
 assert.equal(bad.status,401);
});
test("mantenimiento en modo seguro no activa avisos ni borrados",async()=>{
 const f=fixture(0);
 const r=await f.quota.fetch(request("/mantenimiento","POST"));
 assert.equal(r.status,200);
 const body=await r.json();
 assert.equal(body.avisos.enviados,0);
 assert.deepEqual(body.limpieza,{soloInforme:true,deshabilitada:true});
 assert.equal(f.writes(),0);
});
