import test from 'node:test';
import assert from 'node:assert/strict';
import {crearCopia,verificarCopia} from './respaldo-registros.mjs';
const id='11111111-1111-4111-8111-111111111111', key='solicitudes/v2/registros/'+id;
const meta={id,person:'FICTICIO',business:'Comercio prueba',phone:'000000000',address:'',edition:'2026-12',format:'half',payment:'promo',adType:'image/png',receiptType:'',payState:'free',adState:'approved',included:'true',created:'2026-11-30T00:00:00Z',updated:'2026-11-30T01:00:00Z',receipt:'NO COPIAR'};
const clave=new Uint8Array(32).fill(7);
function fixture(list=async()=>({objects:[{key,customMetadata:meta}],truncated:false})){
 let saved;
 return {args:{clave,ahora:new Date('2026-11-30T00:00:00Z'),leerConsistente:async fn=>fn(list),guardarPrivado:async x=>{saved=x;return true}},get saved(){return saved}};
}
test('cifrado, recuperación y exclusión de adjuntos',async()=>{const f=fixture();const r=await crearCopia(f.args);assert.equal(r.count,1);assert.ok(!f.saved.body.includes('FICTICIO'));assert.equal(f.saved.bytes,Buffer.byteLength(f.saved.body));assert.deepEqual(f.saved.onlyIf,{etagDoesNotMatch:'*'});const d=await verificarCopia(f.saved.body,clave);assert.equal(d.records[0].payState,'free');assert.equal(d.records[0].receipt,undefined);});
test('clave incorrecta rechazada',async()=>{const f=fixture();await crearCopia(f.args);await assert.rejects(verificarCopia(f.saved.body,new Uint8Array(32).fill(8)))});
test('alteración detectada',async()=>{const f=fixture();await crearCopia(f.args);const d=JSON.parse(f.saved.body);d.cipher=(d.cipher[0]==='0'?'1':'0')+d.cipher.slice(1);await assert.rejects(verificarCopia(JSON.stringify(d),clave))});
test('paginación completa y prefijo exclusivo',async()=>{let n=0;const f=fixture(async o=>{assert.equal(o.prefix,'solicitudes/v2/registros/');n++;return n===1?{objects:[{key,customMetadata:meta}],truncated:true,cursor:'next'}:{objects:[],truncated:false}});assert.equal((await crearCopia(f.args)).count,1);assert.equal(n,2)});
test('paginación rota no escribe',async()=>{const f=fixture(async()=>({objects:[],truncated:true}));await assert.rejects(crearCopia(f.args));assert.equal(f.saved,undefined)});
test('adjunto inesperado no escribe',async()=>{const f=fixture(async()=>({objects:[{key:'solicitudes/v2/adjuntos/'+id,customMetadata:meta}],truncated:false}));await assert.rejects(crearCopia(f.args));assert.equal(f.saved,undefined)});
test('bloqueo de cuota conserva rechazo',async()=>{const f=fixture();f.args.guardarPrivado=async()=>{throw Object.assign(Error('Límite'),{status:507})};await assert.rejects(crearCopia(f.args),{status:507})});
test('escritura no confirmada no da éxito',async()=>{const f=fixture();f.args.guardarPrivado=async()=>false;await assert.rejects(crearCopia(f.args))});
test('dos copias no se sobrescriben',async()=>{const f=fixture();const a=await crearCopia(f.args),b=await crearCopia(f.args);assert.notEqual(a.path,b.path)});
test('inventario vacío se recupera',async()=>{const f=fixture(async()=>({objects:[],truncated:false}));assert.equal((await crearCopia(f.args)).count,0);assert.deepEqual((await verificarCopia(f.saved.body,clave)).records,[])});
