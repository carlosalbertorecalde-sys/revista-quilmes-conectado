import test from 'node:test';
import assert from 'node:assert/strict';
import {CuotaCompartida,proyectar,inventario,LIMITE} from '../portal-control/cuota-compartida.mjs';
function store(){const m=new Map();return {async get(k){return structuredClone(m.get(k))},async put(k,v){m.set(k,structuredClone(v))}}}
const bucket=n=>({async list(){return {objects:[{size:n}],truncated:false}}});
async function init(a,b,c=0){const q=new CuotaCompartida(store());await q.conciliar({revista:bucket(a),anunciantes:bucket(b)},c,true);return q}
test('bloquea exactamente 9GB y suma ambos depósitos y otros',async()=>{const q=await init(8e9,8e8,1e8);let writes=0;const r=await q.escribir('anunciantes',1e8,()=>++writes);assert.equal(r.status,507);assert.equal(writes,0);assert.equal((await q.estado()).bloqueo,true)});
test('alertas decimales de 7 y 8 GB',()=>{const s={version:1,revista:6e9,anunciantes:1e9,otros:0};assert.equal(proyectar(s,0).nivel,7);assert.equal(proyectar(s,1e9).nivel,8)});
test('cargas concurrentes cruzadas no exceden cuota',async()=>{const q=await init(LIMITE-100,0);let writes=0;const result=await Promise.all(['revista','anunciantes'].map(k=>q.escribir(k,60,async()=>{writes++;await Promise.resolve();return true})));assert.equal(writes,1);assert.deepEqual(result.map(r=>r.status),[201,507])});
test('fallo incierto conserva reserva y bloquea siguiente carga',async()=>{const q=await init(LIMITE-100,0);await assert.rejects(q.escribir('anunciantes',60,async()=>{throw Error('red')}));assert.equal((await q.estado()).actual,LIMITE-40);assert.equal((await q.escribir('revista',40,()=>true)).status,507)});
test('sin inventario no hay escrituras',async()=>{const q=new CuotaCompartida(store());let wrote=false;await assert.rejects(q.escribir('revista',10,()=>{wrote=true}));assert.equal(wrote,false)});
test('conciliación sin exclusividad prohibida',async()=>{const q=await init(1,2);await assert.rejects(q.conciliar({revista:bucket(0),anunciantes:bucket(0)},0,false));assert.equal((await q.estado()).actual,3)});
test('conciliación libera espacio sólo con inventario completo',async()=>{const q=await init(1e9,2e9,300);await q.conciliar({revista:bucket(1e9),anunciantes:bucket(0)},300,true);assert.equal((await q.estado()).actual,1e9+300)});
test('paginación incompleta no habilita carga',async()=>{const b={async list(){return {objects:[{size:10}],truncated:true,cursor:'x'}}};await assert.rejects(inventario(b))});
test('contadores inválidos y origen arbitrario rechazados',async()=>{const q=await init(1,2);await assert.rejects(q.escribir('externo',10,()=>true));await assert.rejects(q.escribir('revista',-1,()=>true));await assert.rejects(q.escribir('revista',1.5,()=>true))});
test('reserva persistente antes de escribir, incluso al reiniciar',async()=>{const s=store();let q=new CuotaCompartida(s);await q.conciliar({revista:bucket(0),anunciantes:bucket(0)},0,true);await assert.rejects(q.escribir('anunciantes',42,()=>false));q=new CuotaCompartida(s);assert.equal((await q.estado()).actual,42)});
