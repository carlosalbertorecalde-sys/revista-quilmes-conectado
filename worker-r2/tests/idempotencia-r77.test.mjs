import test from 'node:test';
import assert from 'node:assert/strict';
import {ControlCarga} from '../src/control.mjs';
import {operationKey} from '../src/idempotencia.mjs';
test('R77 reintento concurrente conserva una sola imagen y una sola reserva',async()=>{
 const op='a'.repeat(64), key=operationKey(op), data=new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80]).buffer;
 const store={s:{version:1,bytes:0,avisos:[]},async get(){return this.s},async put(k,v){this.s=v}};
 let object,writes=0;const bucket={async head(){return object},async put(k,d,o){writes++;object={size:d.byteLength,customMetadata:o.customMetadata};return object}};
 const ctrl=new ControlCarga(store,bucket);
 const results=await Promise.all([ctrl.guardar(key,data,op),ctrl.guardar(key,data,op)]);
 assert.deepEqual(results.map(r=>r.status),[201,200]);assert.equal(writes,1);assert.equal(store.s.bytes,12);
 const changed=data.slice(0);new Uint8Array(changed)[4]=1;assert.equal((await ctrl.guardar(key,changed,op)).status,409);assert.equal(writes,1);
});
