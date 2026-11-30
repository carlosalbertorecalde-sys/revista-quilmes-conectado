import test from 'node:test';
import assert from 'node:assert/strict';
import {crearCopia} from './respaldo-registros.mjs';
import {ensayarRecuperacion,planRotacion} from './respaldo-registros-recuperacion.mjs';
const id='11111111-1111-4111-8111-111111111111',clave=new Uint8Array(32).fill(9),created='2026-10-01T00:00:00Z';
const meta={id,person:'Ficticio',business:'Prueba',phone:'0000000',address:'',edition:'2026-12',format:'half',payment:'promo',adType:'image/png',receiptType:'',payState:'paid',adState:'approved',included:'true',created,updated:created};
async function copia(){let body;await crearCopia({clave,leerConsistente:fn=>fn(async()=>({objects:[{key:'solicitudes/v2/registros/'+id,customMetadata:meta}],truncated:false})),guardarPrivado:async x=>{body=x.body;return true}});return body}
test('recuperación aislada preserva metadatos y estados, sin adjuntos',async()=>{const r=await ensayarRecuperacion(await copia(),clave);assert.equal(r.count,1);assert.deepEqual(r.registros[0][1].customMetadata,meta);assert.ok(JSON.parse(r.registros[0][1].body).revision);assert.equal(r.adjuntosRecuperados,0)});
test('recuperación rechaza clave incorrecta',async()=>{await assert.rejects(ensayarRecuperacion(await copia(),new Uint8Array(32)))});
const now=Date.parse('2026-11-30T00:00:00Z');
function item(date,id,confirmada=true){return {path:'respaldos/v1/registros/'+date+'/'+id+'.json',fecha:Date.parse(date+'T00:00:00Z'),confirmada}}
const old=item('2026-10-01',id),recent=item('2026-11-29','22222222-2222-4222-8222-222222222222'),unconfirmed=item('2026-10-02','33333333-3333-4333-8333-333333333333',false);
test('rotación simulada propone solo copias vencidas confirmadas',()=>{const p=planRotacion([old,recent,unconfirmed],now,30);assert.equal(p.soloInforme,true);assert.deepEqual(p.candidatos,[old.path]);assert.equal(p.protegido,recent.path);assert.equal(p.noConfirmadas,1)});
test('última copia confirmada se protege aunque sea antigua',()=>{assert.deepEqual(planRotacion([old],now,30).candidatos,[])});
test('inventario fuera de prefijo se rechaza',()=>{assert.throws(()=>planRotacion([{...old,path:'solicitudes/v2/registros/'+id}],now,30))});
test('inventario duplicado se rechaza',()=>{assert.throws(()=>planRotacion([old,old],now,30))});
test('sin copias confirmadas no propone borrar',()=>{assert.deepEqual(planRotacion([unconfirmed],now,30).candidatos,[])});
