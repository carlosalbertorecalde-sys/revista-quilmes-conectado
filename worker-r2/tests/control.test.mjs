import test from "node:test";
import assert from "node:assert/strict";
import {reservar,inventariar,ControlCarga} from "../src/control.mjs";
test("umbrales 7/8/9 GB y sin avisos duplicados",()=>{
 const a=reservar({version:1,bytes:6999999999,avisos:[]},1);
 assert.equal(a.estado.avisos[0].umbral,7000000000);
 assert.equal(reservar(a.estado,1).estado.avisos.length,1);
 const b=reservar(a.estado,1000000000);
 assert.equal(b.estado.avisos.length,2);
 const c=reservar(b.estado,1000000000);
 assert.equal(c.resultado.permitido,false);assert.equal(c.estado,b.estado);
});
test("inventario paginado",async()=>{
 assert.equal(await inventariar({list:async({cursor})=>cursor?{objects:[{size:3}],truncated:false}:{objects:[{size:2}],truncated:true,cursor:"next"}}),5);
 await assert.rejects(inventariar({list:async()=>({objects:[],truncated:true,cursor:"same"})}));
});
const keys=["qc/00000000-0000-0000-0000-000000000001.webp","qc/00000000-0000-0000-0000-000000000002.webp"];
const data=new ArrayBuffer(12);new Uint8Array(data).set([82,73,70,70,0,0,0,0,87,69,66,80]);
const mockStore=bytes=>({s:{version:1,bytes,avisos:[]},async get(){return this.s},async put(k,v){this.s=v}});
test("cargas concurrentes no superan 9 GB",async()=>{
 const store=mockStore(8999999980);let writes=0;
 const ctrl=new ControlCarga(store,{async put(){writes++;return {key:"ok"}}});
 const r=await Promise.all(keys.map(k=>ctrl.guardar(k,data)));
 assert.equal(r.filter(x=>x.ok).length,1);assert.equal(writes,1);assert.equal(store.s.bytes,8999999992);
});
test("fallo de R2 conserva reserva incluso tras reinicio",async()=>{
 const store=mockStore(0);
 await assert.rejects(new ControlCarga(store,{async put(){throw Error("fallo")}}).guardar(keys[0],data));
 assert.equal((await new ControlCarga(store,{}).estado()).bytes,12);
});
test("rechaza carga inválida",async()=>{await assert.rejects(new ControlCarga(mockStore(0),{}).guardar(keys[0],new ArrayBuffer(12)))});

