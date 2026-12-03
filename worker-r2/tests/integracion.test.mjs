import test from "node:test";
import assert from "node:assert/strict";
import {planLimpieza} from "../src/limpieza.mjs";
import {mensajeAviso,enviarAviso} from "../src/avisos.mjs";
import {subirImagen} from "./fixtures/cliente-historico.mjs";
const origin="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev",keys=["qc/00000000-0000-0000-0000-000000000001.webp","qc/00000000-0000-0000-0000-000000000002.webp","qc/00000000-0000-0000-0000-000000000003.webp","qc/00000000-0000-0000-0000-000000000004.webp"],now=1728000000;
const m=k=>({_pages:1,_layouts:{"1":1},...(k?{"1":{image:origin+"/imagenes/"+k}}:{})});
const objs=keys.map((key,i)=>({key,size:100,uploaded:i===3?now:0}));
test("limpieza conserva dos ediciones y cargas recientes",()=>assert.deepEqual(planLimpieza([m(keys[0]),m(keys[1])],objs,now),{protegidos:2,candidatos:[keys[2]],bytes:100,soloInforme:true}));
test("limpieza falla cerrada",()=>{assert.throws(()=>planLimpieza([m()],objs,now));assert.throws(()=>planLimpieza([m(keys[0]),m()],objs.slice(1),now));assert.throws(()=>planLimpieza([m(),{_pages:1,_layouts:{},1:{image:"https://example.org/a.webp"}}],objs,now))});
test("avisos",async()=>{for(const gb of [7,8])assert.match(mensajeAviso({umbral:gb*1e9,bytes:gb*1e9}).subject,new RegExp(gb+" GB"));const aviso={umbral:7e9,bytes:7e9};await assert.rejects(enviarAviso({},aviso));assert.equal((await enviarAviso({QC_EMAIL_FROM:"sender@example.org",QC_EMAIL_TO:"recipient@example.org",QC_EMAIL:{send:async()=>({messageId:"test"})}},aviso)).messageId,"test")});
test("cliente carga y bloqueo",async()=>{const bytes=new Uint8Array(12);assert.equal(await subirImagen(bytes,"test",async()=>({ok:true,json:async()=>({ok:true,key:keys[0]})})),origin+"/imagenes/"+keys[0]);await assert.rejects(subirImagen(bytes,"test",async()=>({ok:false,status:507,json:async()=>({})})),/bloqueada/)});

