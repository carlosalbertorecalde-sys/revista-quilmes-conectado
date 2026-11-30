import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {ensayarRecuperacion} from '../../portal-control/respaldo-registros-recuperacion.mjs';
const require=createRequire(join(process.env.RUNNER_TEMP,'qc-runtime','package.json'));
const {Miniflare}=require('miniflare'),{build}=require('esbuild');
const bundle=await build({stdin:{contents:`
import production,{CuotaQC} from './worker-r2-candidate/src/worker.mjs';
export {CuotaQC};
export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 // Exclusivo del proceso local de CI; no forma parte del Worker candidato.
 if(path==='/fixture-run'&&request.method==='POST')return env.QC_CUOTA.get(env.QC_CUOTA.idFromName('principal')).fetch('https://interno/mantenimiento/respaldo-comercial',{method:'POST'});
 if(path==='/fixture-export'&&request.method==='GET')return env.QC_CUOTA.get(env.QC_CUOTA.idFromName('principal')).fetch('https://interno/mantenimiento/respaldo-exportar');
 return production.fetch(request,env);
}};
`,resolveDir:process.cwd(),sourcefile:'respaldo-fixture.mjs'},bundle:true,write:false,format:'esm',platform:'neutral'});
const manifest={mainModule:'index.mjs',modules:{'index.mjs':{type:'esm',contents:bundle.outputFiles[0].text}}};
const textBindings=o=>Object.fromEntries(Object.entries(o).map(([k,value])=>[k,{type:'text',value}]));
const secret='09'.repeat(32);
const mf=new Miniflare({host:'127.0.0.1',port:0,workers:[{config:{name:'respaldo-local',compatibilityDate:'2026-11-23',manifest,
 exports:{CuotaQC:{type:'durable-object',storage:'sqlite'}},
 env:{QC_CUOTA:{type:'durable-object',worker:'respaldo-local',exportName:'CuotaQC'},
 QC_IMAGENES:{type:'r2',name:'local-imagenes'},QC_ADVERTISERS:{type:'r2',name:'local-anunciantes'},QC_R2_PRUEBAS:{type:'r2',name:'local-recuperacion'},
 ...textBindings({QC_ACTIVAR:'1',QC_CUOTA_CONJUNTA_READY:'1',QC_PORTAL_INTERNO:'0',QC_PORTAL_ADMIN_READONLY:'1',QC_RESPALDO_COMERCIAL:'1',QC_RESPALDO_POLITICA_READY:'1',QC_RESPALDO_EXPORT_READY:'1',QC_RESPALDO_KEY:secret,QC_MONITOR_ACTIVO:'1',QC_MONITOR_SECRET:'test-monitor-secret-32-characters-long'})}}}]});
try{
 const source=await mf.getR2Bucket('QC_ADVERTISERS','respaldo-local'),target=await mf.getR2Bucket('QC_R2_PRUEBAS','respaldo-local'),images=await mf.getR2Bucket('QC_IMAGENES','respaldo-local');
 const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
 const date='2026-11-30T00:00:00Z';
 const metas=ids.map((id,i)=>({id,person:'Persona ficticia',business:'Comercio '+i,phone:'00000000',address:'',edition:'2026-12',format:'half',payment:'promo',adType:'image/png',receiptType:'',payState:i?'pending':'free',adState:i?'pending':'approved',included:i?'false':'true',created:date,updated:date}));
 for(const meta of metas)await source.put('solicitudes/v2/registros/'+meta.id,'{"revision":"fixture"}',{customMetadata:meta,httpMetadata:{contentType:'application/json'}});
 await source.put('solicitudes/v2/adjuntos/'+ids[0],'ADJUNTO-FICTICIO');
 await target.put('fixture-protegida','intacta');
 await images.put('fixture-imagen','intacta');
 const dispatch=(path,opts={})=>mf.dispatchFetch('https://qc.local'+path,opts);
 const monitor=async()=>{const r=await dispatch('/monitor/estado',{headers:{Authorization:'Bearer test-monitor-secret-32-characters-long'}});assert.equal(r.status,200);return r.json()};
 const before=await monitor();
 const backupStatus=async()=>{const r=await dispatch('/monitor/respaldo',{headers:{Authorization:'Bearer test-monitor-secret-32-characters-long'}});assert.equal(r.status,200);return r.json()};
 assert.equal((await dispatch('/monitor/respaldo')).status,401);
 assert.deepEqual(await backupStatus(),{estado:'sin-copia'});

 assert.equal((await dispatch('/mantenimiento/respaldo-comercial',{method:'POST'})).status,404);
 const run=await dispatch('/fixture-run',{method:'POST'});assert.equal(run.status,200,await run.clone().text());assert.deepEqual(await run.json(),{realizado:true,estado:'confirmado',count:2});
 const backup=(await source.list({prefix:'respaldos/v1/registros/'})).objects;
 assert.equal(backup.length,1);
 const status=await backupStatus();assert.equal(status.estado,'confirmado');assert.deepEqual(Object.keys(status).sort(),['dia','estado']);

 const cipher=await (await source.get(backup[0].key)).text();assert.ok(!cipher.includes('Persona ficticia'));assert.ok(!cipher.includes('ADJUNTO-FICTICIO'));
 const after=await monitor();assert.equal(after.limite,9000000000);assert.ok(after.bytes>=before.bytes+new TextEncoder().encode(cipher).length);
 const again=await dispatch('/fixture-run',{method:'POST'});assert.deepEqual(await again.json(),{realizado:false,estado:'confirmado'});
 assert.equal((await source.list({prefix:'respaldos/v1/registros/'})).objects.length,1);
 const exported=await dispatch('/fixture-export');assert.equal(exported.status,200);assert.equal(await exported.text(),cipher);assert.ok(exported.headers.get('content-disposition').startsWith('attachment; filename="QC_RESPALDO_'));
 assert.equal((await dispatch('/api/respaldo-exportar')).status,403);
 assert.equal((await dispatch('/api/respaldo-exportar',{headers:{Origin:'https://revista-quilmes-conectado.pages.dev'}})).status,401);
 assert.equal((await dispatch('/mantenimiento/respaldo-exportar')).status,404);
 const restored=await ensayarRecuperacion(cipher,new Uint8Array(32).fill(9));assert.equal(restored.count,2);
 // Recuperación solo en un R2 local separado; nunca se incluye este código en producción.
 for(const [key,obj] of restored.registros){
   const k='recuperacion-fixture/'+key;
   const result=await target.put(k,obj.body,{customMetadata:obj.customMetadata,httpMetadata:obj.httpMetadata,onlyIf:{etagDoesNotMatch:'*'}});
   assert.ok(result);
   const read=await target.get(k);assert.deepEqual(read.customMetadata,obj.customMetadata);assert.ok(JSON.parse(await read.text()).revision);
   assert.equal(await target.put(k,'NO-SOBRESCRIBIR',{onlyIf:{etagDoesNotMatch:'*'}}),null);
 }
 assert.equal((await target.list({prefix:'recuperacion-fixture/solicitudes/v2/adjuntos/'})).objects.length,0);
 assert.equal((await target.list({prefix:'recuperacion-fixture/solicitudes/v2/registros/'})).objects.length,2);
 for(const meta of metas){const o=await source.get('solicitudes/v2/registros/'+meta.id);assert.deepEqual(o.customMetadata,meta);assert.equal(await o.text(),'{"revision":"fixture"}')}
 assert.equal(await (await source.get('solicitudes/v2/adjuntos/'+ids[0])).text(),'ADJUNTO-FICTICIO');
 assert.equal(await (await target.get('fixture-protegida')).text(),'intacta');
 assert.equal(await (await images.get('fixture-imagen')).text(),'intacta');
 console.log('CONFIRMADO: respaldo diario en workerd, R2 local independiente, cuota compartida, cifrado, recuperacion de dos registros, no sobrescritura, no adjuntos, sin cambios en originales.');
}finally{await mf.dispose()}
