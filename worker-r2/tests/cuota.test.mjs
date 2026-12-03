import test from "node:test";
import assert from "node:assert/strict";
import {evaluarEspacio} from "../src/cuota.mjs";
for (const [a,b,c,n,p] of [[0,0,1,"normal",true],[6999999999,0,1,"alerta-7gb",true],[7999999999,0,1,"alerta-8gb",true],[8999999999,0,1,"bloqueado",false],[8500000000,400000000,100000000,"bloqueado",false],[9000000000,0,0,"bloqueado",false],[8999999999,0,0,"alerta-8gb",true]]) {
  test("cuota "+[a,b,c].join("/"),()=>{
    const r=evaluarEspacio(a,b,c);
    assert.equal(r.nivel,n);
    assert.equal(r.permitido,p);
  });
}
test("rechaza valores inválidos y desbordamientos",()=>{
  for (const n of [-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>evaluarEspacio(n,0,0));
  assert.throws(()=>evaluarEspacio(Number.MAX_SAFE_INTEGER,1,0));
});

