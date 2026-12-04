'use strict';
(()=>{
const ORIGIN='https://revista-quilmes-conectado.pages.dev',REDIRECT=ORIGIN+'/recuperar.html',AUTH='https://nqyawnegjnihnhnvaytz.supabase.co/auth/v1',KEY="sb_publishable_-DGbMU9BAYwWTxHiXmCd6w__PK6JhF0",STORE='qc-password-recovery-pkce-v1';
const el=id=>document.getElementById(id);let busy=false,accessToken=null;
const status=(message)=>{el('status').textContent=message;el('status').focus({preventScroll:true})};
function view(name){for(const id of ['request','reset','done'])el(id).hidden=id!==name}
function clearVerifier(){try{localStorage.removeItem(STORE)}catch{}}
function b64(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function pending(){try{const p=JSON.parse(localStorage.getItem(STORE)||'null');return p&&typeof p.verifier==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(p.verifier)&&Number.isFinite(p.created)&&Date.now()-p.created>=0&&Date.now()-p.created<3600000?p:null}catch{return null}}
async function auth(path,method,body,token=null){
 const headers={'apikey':KEY,'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
 try{const res=await fetch(AUTH+path,{method,headers,body:body===null?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:ctl.signal});
 return {ok:res.ok,status:res.status,data:await res.json().catch(()=>null)}}finally{clearTimeout(timer)}
}
async function start(){
 if(location.origin!==ORIGIN){status('La recuperación todavía no está habilitada en esta versión de prueba.');return}
 const query=new URLSearchParams(location.search),fragment=location.hash;
 const code=query.get('code'),bad=query.has('error')||query.has('error_code')||!!fragment;
 history.replaceState(null,'',location.pathname);
 if(bad){clearVerifier();view('request');status('El enlace no es válido o venció. Pedí uno nuevo.');return}
 if(!code){view('request');status('Ingresá el correo que usás para entrar a la aplicación.');return}
 const p=pending();clearVerifier();
 if(!p||code.length>256||!/^[A-Za-z0-9_-]+$/.test(code)){view('request');status('Abrí el enlace en el mismo navegador donde lo solicitaste, o pedí otro.');return}
 try{
  const r=await auth('/token?grant_type=pkce','POST',{auth_code:code,code_verifier:p.verifier});
  if(!r.ok||typeof r.data?.access_token!=='string'||r.data.access_token.length>8192)throw Error();
  accessToken=r.data.access_token;view('reset');status('Enlace verificado. Ahora podés elegir una nueva contraseña.');
 }catch{view('request');status('El enlace no pudo verificarse. Pedí uno nuevo.')}
}
el('recover').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||location.origin!==ORIGIN||!el('recover').reportValidity())return;
 const previous=pending();if(previous&&Date.now()-previous.created<60000){status('Esperá un minuto antes de pedir otro enlace.');return}
 busy=true;el('send').disabled=true;
 try{
  const verifier=b64(crypto.getRandomValues(new Uint8Array(48))),challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  localStorage.setItem(STORE,JSON.stringify({verifier,created:Date.now()}));
  const r=await auth('/recover?redirect_to='+encodeURIComponent(REDIRECT),'POST',{email:el('email').value.trim(),code_challenge:challenge,code_challenge_method:'s256'});
  if(!r.ok){if(r.status===429){status('Esperá unos minutos antes de solicitar otro enlace.');return}clearVerifier();status('No pudimos iniciar la recuperación. Intentá más tarde.');return}
  status('Si el correo está registrado y puede recibir mensajes, llegará un enlace de recuperación. Revisá también correo no deseado. Abrilo en este mismo navegador.');
 }catch{clearVerifier();status('No se confirmó la solicitud. Revisá tu conexión e intentá más tarde.')}
 finally{busy=false;el('send').disabled=false}
});
el('passwordForm').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!accessToken||!el('passwordForm').reportValidity())return;
 const password=el('password').value;if(password!==el('confirm').value){status('Las contraseñas no coinciden.');return}
 busy=true;el('save').disabled=true;
 try{
  const r=await auth('/user','PUT',{password},accessToken);
  el('password').value='';el('confirm').value='';
  if(!r.ok){if(r.status===401||r.status===403){accessToken=null;view('request');status('La sesión de recuperación venció. Pedí un enlace nuevo.')}else status('No se pudo cambiar la contraseña. Revisá los requisitos e intentá nuevamente.');return}
  const token=accessToken;accessToken=null;clearVerifier();view('done');status('Contraseña cambiada correctamente.');
  try{await auth('/logout?scope=global','POST',null,token)}catch{}
 }catch{el('password').value='';el('confirm').value='';status('No pudimos confirmar el cambio. Probá ingresar con la nueva contraseña antes de repetir.')}
 finally{busy=false;el('save').disabled=false}
});
window.addEventListener('pagehide',()=>{accessToken=null;el('password').value='';el('confirm').value=''});
window.addEventListener('pageshow',e=>{if(e.persisted&&!accessToken&&!el('reset').hidden){view('request');status('Volvé a solicitar un enlace de recuperación.')}});
start();
})();
