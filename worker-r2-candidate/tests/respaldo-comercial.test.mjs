import test from 'node:test';
import assert from 'node:assert/strict';
import {ControlCarga} from '../src/control.mjs';
import {RespaldoComercial,claveRespaldo,estadoRespaldo,exportarUltimaCopia} from '../src/respaldo-comercial.mjs';
import {verificarCopia} from '../../portal-control/respaldo-registros.mjs';
const day=new Date('2026-11-30T10:00:00Z'),id='11111111-1111-4111-8111-111111111111';
const key='solicitudes/v2/registros/'+id,meta={id,person:'Ficticio',business:'Prueba',phone:'0000000',address:'',edition:'2026-12',format:'half',payment:'promo',adType:'image/png',receiptType:'',payState:'free',adState:'approved',included:'false',created:day.toISOString(),updated:day.toISOString()};
function setup(bytes=0,{badRead=false,failOperation=false}={}){
 const map=new Map([['cuota',{version:1,bytes,avisos:[],conjunta:true}]]),store={get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v))};
 const objects=new Map(),ops=[];
 const bucket={list:async o=>({objects:o?.prefix?[{key,customMetadata:meta}]:[],truncated:false}),put:async(k,v,o)=>{assert.equal(o.onlyIf.etagDoesNotMatch,'*');if(objects.has(k))return null;objects.set(k,v);return {etag:'abc'}},get:async k=>objects.has(k)?{text:async()=>badRead?'alterado':objects.get(k)}:null};
 const control=new ControlCarga(store,bucket,[bucket,bucket]);
 const clave=claveRespaldo('07'.repeat(32));
 const backup=new RespaldoComercial({control,bucket,store,clave,usarOperacion:async c=>{ops.push(c);if(failOperation)throw Error('Límite de operaciones')}});
 return {map,objects,ops,control,backup,clave};
}
test('integra cuota real, presupuesto y confirmación de lectura',async()=>{const f=setup();assert.equal((await f.backup.diario(day)).realizado,true);const [[path,body]]=f.objects;assert.ok(path.startsWith('respaldos/v1/registros/'));assert.ok(f.map.get('cuota').bytes>Buffer.byteLength(body));assert.deepEqual(f.ops,['A','A','B']);assert.equal((await verificarCopia(body,f.clave)).records[0].id,id)});
test('rechaza respaldo antes de alcanzar 9 GB',async()=>{const f=setup(8999999999);await assert.rejects(f.backup.diario(day),/cuota/);assert.equal(f.objects.size,0);assert.equal(f.map.get('cuota').bytes,8999999999)});
test('ejecuciones simultáneas generan una sola copia',async()=>{const f=setup();const results=await Promise.all([f.backup.diario(day),f.backup.diario(day)]);assert.equal(results.filter(x=>x.realizado).length,1);assert.equal(f.objects.size,1)});
test('día siguiente permite otra copia',async()=>{const f=setup();await f.backup.diario(day);await f.backup.diario(new Date(day.getTime()+86400000));assert.equal(f.objects.size,2)});
test('lectura alterada conserva reserva y no reintenta el mismo día',async()=>{const f=setup(10,{badRead:true});await assert.rejects(f.backup.diario(day));assert.ok(f.map.get('cuota').bytes>10);await assert.rejects(f.backup.diario(day));assert.equal(f.objects.size,1)});
test('presupuesto de operaciones agotado no guarda objetos',async()=>{const f=setup(0,{failOperation:true});await assert.rejects(f.backup.diario(day));assert.equal(f.objects.size,0)});
test('clave mal configurada falla',()=>{assert.throws(()=>claveRespaldo('abc'))});
test('respaldo no escribe registros ni adjuntos activos',async()=>{const f=setup();await f.backup.diario(day);assert.ok([...f.objects.keys()].every(k=>!k.startsWith('solicitudes/')))});

const monitorEnv={QC_RESPALDO_COMERCIAL:'1',QC_RESPALDO_POLITICA_READY:'1',QC_CUOTA_CONJUNTA_READY:'1',QC_ADVERTISERS:{},QC_RESPALDO_KEY:'07'.repeat(32)};
test('monitor deshabilitado o configuración incompleta',async()=>{const store={get:async()=>{throw Error('no consultar')}};assert.deepEqual(await estadoRespaldo(store,{}),{estado:'deshabilitado'});assert.deepEqual(await estadoRespaldo(store,{QC_RESPALDO_COMERCIAL:'1'}),{estado:'configuracion-incompleta'})});
test('monitor no revela rutas, registros ni claves',async()=>{const f=setup();await f.backup.diario(day);const status=await estadoRespaldo({get:async k=>f.map.get(k)},monitorEnv,day);assert.deepEqual(status,{estado:'confirmado',dia:'2026-11-30'})});
test('monitor detecta ausencia, retraso y fallo de cuota',async()=>{const f=setup();const store={get:async k=>f.map.get(k)};assert.equal((await estadoRespaldo(store,monitorEnv,day)).estado,'sin-copia');await f.backup.diario(day);assert.equal((await estadoRespaldo(store,monitorEnv,new Date(day.getTime()+86400000))).estado,'copia-anterior');assert.equal((await estadoRespaldo(store,monitorEnv,new Date(day.getTime()+2*86400000))).estado,'atrasado');const blocked=setup(8999999999);await assert.rejects(blocked.backup.diario(day));assert.equal((await estadoRespaldo({get:async k=>blocked.map.get(k)},monitorEnv,day)).estado,'cuota')});

test('exportación deshabilitada no lee almacenamiento',async()=>{await assert.rejects(exportarUltimaCopia({env:{},store:{get:async()=>{throw Error('No leer')}}}),/deshabilitada/)});
test('exporta exclusivamente copia cifrada confirmada y conserva anterior tras fallo',async()=>{
 const f=setup();await f.backup.diario(day);
 const [[path,body]]=f.objects;const env={...monitorEnv,QC_RESPALDO_EXPORT_READY:'1',QC_ADVERTISERS:{get:async k=>k===path?{size:Buffer.byteLength(body),text:async()=>body}:null}};
 const args={env,store:{get:async k=>f.map.get(k)},control:f.control,usarOperacion:async c=>f.ops.push(c)};
 assert.deepEqual(await exportarUltimaCopia(args),{body,dia:'2026-11-30'});
 f.map.set('cuota',{...f.map.get('cuota'),bytes:8999999999});
 await assert.rejects(f.backup.diario(new Date(day.getTime()+86400000)),/cuota/);
 assert.deepEqual(await exportarUltimaCopia(args),{body,dia:'2026-11-30'});
 assert.equal(f.ops.at(-1),'B');
});
test('exportación rechaza archivo manipulado y ruta ajena',async()=>{
 const f=setup();await f.backup.diario(day);const [[path,body]]=f.objects;
 const d=JSON.parse(body);d.cipher=(d.cipher[0]==='0'?'1':'0')+d.cipher.slice(1);const bad=JSON.stringify(d);
 const args={env:{...monitorEnv,QC_RESPALDO_EXPORT_READY:'1',QC_ADVERTISERS:{get:async()=>({size:Buffer.byteLength(bad),text:async()=>bad})}},store:{get:async k=>f.map.get(k)},control:f.control,usarOperacion:async()=>{}};
 await assert.rejects(exportarUltimaCopia(args));
 f.map.set('respaldoComercialV1',{dia:'2026-11-30',estado:'confirmado',path:'solicitudes/v2/adjuntos/'+id});
 await assert.rejects(exportarUltimaCopia(args),/no confirmada/);
});

test('manual crea copia fresca sin alterar programación diaria ni permitir ráfagas',async()=>{
 const f=setup();await f.backup.diario(day);
 assert.equal((await f.backup.manual(new Date(day.getTime()+60000))).realizado,true);
 assert.equal((await f.backup.manual(new Date(day.getTime()+120000))).estado,'limite-manual');
 assert.equal((await f.backup.diario(day)).realizado,false);assert.equal(f.objects.size,2);
 const env={...monitorEnv,QC_RESPALDO_EXPORT_READY:'1',QC_ADVERTISERS:{get:async k=>{const b=f.objects.get(k);return b?{size:Buffer.byteLength(b),text:async()=>b}:null}}};
 const r=await exportarUltimaCopia({env,store:{get:async k=>f.map.get(k)},control:f.control,usarOperacion:async()=>{}});
 assert.equal((await verificarCopia(r.body,f.clave)).created,new Date(day.getTime()+60000).toISOString());
});
test('manual respeta cuota y no sustituye copia válida',async()=>{const f=setup();await f.backup.diario(day);f.map.set('cuota',{...f.map.get('cuota'),bytes:8999999999});await assert.rejects(f.backup.manual(day),/cuota/);assert.equal(f.objects.size,1);assert.equal(f.map.get('respaldoComercialV1').estado,'confirmado')});
