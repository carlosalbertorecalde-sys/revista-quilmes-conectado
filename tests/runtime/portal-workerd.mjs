import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
const require=createRequire(join(process.env.RUNNER_TEMP,'qc-runtime','package.json'));
const {Miniflare}=require('miniflare');
const {build}=require('esbuild');
const bundle=await build({entryPoints:['worker-r2-candidate/src/entrypoint.mjs'],bundle:true,write:false,format:'esm',platform:'neutral',external:['cloudflare:workers']});
const caller=await build({stdin:{contents:`
import {handle} from './functions/api/anunciantes.js';
import {prueba} from './functions/api/anunciantes-prueba.js';
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/api/anunciantes')return handle(request,env,async(u,o)=>{
   if(u.includes('siteverify'))return Response.json({success:o.body.get('response')==='valid',hostname:'qc.local',action:'qc_advertiser'});
   if(u.endsWith('/user'))return Response.json({id:o.headers.Authorization==='Bearer github_pat_test_token_only'?351245470:99});
   return Response.json({permissions:{admin:true}});
 });
 if(url.pathname==='/ro-list')return handle(request,{...env,QC_ADVERTISERS_ENABLED:'0',QC_ADVERTISERS_ADMIN_READONLY:'1',QC_ADVERTISERS_CONTROL:env.RO},async(u,o)=>u.endsWith('/user')?Response.json({id:o.headers.Authorization==='Bearer github_pat_test_token_only'?351245470:99}):Response.json({permissions:{admin:true}}));
 if(url.pathname.startsWith('/ro-direct/'))return env.RO.fetch('https://internal/'+url.pathname.split('/').pop(),{method:'POST',body:await request.text()});
 if(url.pathname==='/qa'){return prueba(request,{...env,QC_ADVERTISERS_ENABLED:'0',QC_ADVERTISERS_HOST:url.hostname,QC_PORTAL_QA_ENABLED:'1',QC_PORTAL_QA_UNTIL:new Date(Date.now()+60000).toISOString()},async(u,o)=>Response.json({success:o.body.get('response')==='valid',hostname:url.hostname,action:'qc_advertiser'}))}
 if(url.pathname==='/health')return env.PUBLIC.fetch('https://internal/health');
 if(url.pathname==='/public-portal')return env.PUBLIC.fetch('https://internal/portal/put',{method:'POST',body:'{}'});
 if(url.pathname==='/monitor')return env.PUBLIC.fetch('https://internal/monitor/estado',{headers:{Authorization:'Bearer test-monitor-secret-32-characters-long'}});
 return new Response(null,{status:404});
}};
`,resolveDir:process.cwd(),sourcefile:'qa-entry.mjs'},bundle:true,write:false,format:'esm',platform:'neutral'});
const manifest=code=>({mainModule:'index.mjs',modules:{'index.mjs':{type:'esm',contents:code}}});
const textBindings=o=>Object.fromEntries(Object.entries(o).map(([k,value])=>[k,{type:'text',value}]));
const mf=new Miniflare({host:'127.0.0.1',port:0,workers:[
 {config:{name:'qa-pages',compatibilityDate:'2026-11-23',manifest:manifest(caller.outputFiles[0].text),
 env:{...textBindings({QC_ADVERTISERS_ENABLED:'1',QC_ADVERTISERS_RETENTION_READY:'1',QC_ADVERTISERS_HOST:'qc.local',QC_TURNSTILE_SITE_KEY:'test-site',QC_TURNSTILE_SECRET:'test-secret',QC_PORTAL_RATE_SECRET:'test-only-secret-at-least-32-characters'}),
 QC_ADVERTISERS_CONTROL:{type:'worker',worker:'qa-controller',exportName:'PortalAnunciantes'},QC_ADVERTISERS_QA_CONTROL:{type:'worker',worker:'qa-controller',exportName:'PortalPruebas'},RO:{type:'worker',worker:'qa-ro-controller',exportName:'PortalAnunciantes'},PUBLIC:{type:'worker',worker:'qa-controller'}}}},
 {config:{name:'qa-controller',compatibilityDate:'2026-11-23',manifest:manifest(bundle.outputFiles[0].text),
 exports:{CuotaQC:{type:'durable-object',storage:'sqlite'},PortalAnunciantes:{type:'worker'},PortalPruebas:{type:'worker'}},
 env:{QC_CUOTA:{type:'durable-object',worker:'qa-controller',exportName:'CuotaQC'},QC_IMAGENES:{type:'r2',name:'local-revista'},QC_ADVERTISERS:{type:'r2',name:'local-anunciantes'},QC_R2_PRUEBAS:{type:'r2',name:'local-pruebas'},
 ...textBindings({QC_ACTIVAR:'1',QC_CUOTA_CONJUNTA_READY:'1',QC_PORTAL_INTERNO:'1',QC_PORTAL_QA:'1',QC_MONITOR_ACTIVO:'1',QC_MONITOR_SECRET:'test-monitor-secret-32-characters-long'})}}}
,{config:{name:'qa-ro-controller',compatibilityDate:'2026-11-23',manifest:manifest(bundle.outputFiles[0].text),
 exports:{CuotaQC:{type:'durable-object',storage:'sqlite'},PortalAnunciantes:{type:'worker'},PortalPruebas:{type:'worker'}},
 env:{QC_CUOTA:{type:'durable-object',worker:'qa-ro-controller',exportName:'CuotaQC'},QC_IMAGENES:{type:'r2',name:'ro-revista'},QC_ADVERTISERS:{type:'r2',name:'ro-anunciantes'},QC_R2_PRUEBAS:{type:'r2',name:'ro-pruebas'},
 ...textBindings({QC_CUOTA_CONJUNTA_READY:'1',QC_PORTAL_INTERNO:'0',QC_PORTAL_ADMIN_READONLY:'1'})}}}
]});
try{
 const images=await mf.getR2Bucket('QC_IMAGENES','qa-controller'),privateBucket=await mf.getR2Bucket('QC_ADVERTISERS','qa-controller'),testBucket=await mf.getR2Bucket('QC_R2_PRUEBAS','qa-controller');
 await testBucket.put('fixture-only','x'.repeat(52));
 const dispatch=(path,opts={})=>mf.dispatchFetch('https://qc.local'+path,opts);
 const auth='Bearer github_pat_test_token_only';
 const req=(method,query='',body,token=auth)=>dispatch('/api/anunciantes'+query,{method,headers:{'CF-Connecting-IP':'192.0.2.1',...(token?{Authorization:token}:{}),...(body?{'Content-Type':'application/json',Origin:'https://qc.local'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const health=await dispatch('/health');assert.equal(health.status,200);
 const before=await (await dispatch('/monitor')).json();assert.equal(before.bytes,52);
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVZkAAAAASUVORK5CYII=';
 const payload={person:'Persona ficticia',business:'Comercio QA',phone:'1155550000',address:'',edition:'2027-01',format:'full',payment:'receipt',consent:true,turnstile:'valid',ad:{type:'image/png',data:png},receipt:{type:'image/png',data:png}};
 const bad=await req('POST','',{...payload,turnstile:'bad'},null);assert.equal(bad.status,403);
 assert.equal((await privateBucket.list()).objects.length,0);
 const sent=await req('POST','',payload,null);assert.equal(sent.status,201,await sent.clone().text());const {id}=await sent.json();
 const objects=(await privateBucket.list()).objects;assert.equal(objects.length,2);
 assert.equal((await req('GET','?id='+id+'&file=receipt',null,null)).status,401);
 const list=await req('GET');assert.equal(list.status,200,await list.clone().text());let item=(await list.json()).items[0];assert.equal(item.id,id);assert.equal(item.payState,'pending');
 const rev=await req('PATCH','',{id,payState:'paid',adState:'approved',included:false,version:item.updated});assert.equal(rev.status,200,await rev.clone().text());
 const receipt=await req('GET','?id='+id+'&file=receipt');assert.equal(receipt.status,200);assert.equal(receipt.headers.get('content-type'),'image/png');
 for(let i=0;i<3;i++)assert.equal((await req('POST','',{...payload,turnstile:'bad'},null)).status,403);
 assert.equal((await req('POST','',payload,null)).status,429);
 const after=await (await dispatch('/monitor')).json();assert.ok(after.bytes>52);assert.equal(after.limite,9000000000);
 assert.equal((await dispatch('/public-portal')).status,404);
 assert.equal((await images.list()).objects.length,0);
 assert.equal((await testBucket.get('fixture-only')).size,52);
 const qaHost='maintenance-portal-deposito.revista-quilmes-conectado.pages.dev';
 const qa=await mf.dispatchFetch('https://'+qaHost+'/qa',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://'+qaHost,'CF-Connecting-IP':'192.0.2.3'},body:JSON.stringify({turnstile:'valid'})});assert.equal(qa.status,201,await qa.clone().text());
 assert.equal((await privateBucket.list()).objects.length,2);assert.equal((await testBucket.list({prefix:'qc-portal-qa/'})).objects.length,2);assert.equal((await testBucket.get('fixture-only')).size,52);
 const ro=await dispatch('/ro-list',{headers:{'Authorization':auth,'CF-Connecting-IP':'192.0.2.1'}});assert.equal(ro.status,200,await ro.clone().text());assert.deepEqual(await ro.json(),{items:[],cursor:null});
 assert.equal((await dispatch('/ro-list',{headers:{'CF-Connecting-IP':'192.0.2.1'}})).status,401);
 for(const [p,d] of [['put',{}],['get',{}],['rate',{tipo:'envio',id:'a'.repeat(64)}]])assert.equal((await dispatch('/ro-direct/'+p,{method:'POST',body:JSON.stringify(d)})).status,503);
 assert.equal((await (await mf.getR2Bucket('QC_ADVERTISERS','qa-ro-controller')).list()).objects.length,0);
 console.log('CONFIRMADO: acceso administrativo real en workerd, solo lista, sin escrituras ni adjuntos ni envios.');
 console.log('CONFIRMADO: QA aislada en prefijo de pruebas, sin nuevos objetos privados de anunciantes.');
 console.log('CONFIRMADO workerd local: servicio nombrado, Durable Object, 3 R2 aislados, cuota, comprobante privado, revision, captcha simulado, limite de intentos y ruta publica rechazada.');
}finally{await mf.dispose()}
