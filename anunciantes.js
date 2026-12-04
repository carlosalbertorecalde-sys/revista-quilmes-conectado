'use strict';
const el=id=>document.getElementById(id),form=el('request'),status=el('status'),send=el('send');
let widget=null,busy=false,completed=false,challengePending=null;
function ready(){send.disabled=busy||completed||widget===null;send.textContent=busy?'Procesando solicitud…':'Enviar solicitud';form.setAttribute('aria-busy',String(busy))}
function message(text,focus=false){status.textContent=text;if(focus){status.focus({preventScroll:true});status.scrollIntoView({block:'nearest',behavior:'auto'})}}
function payment(){const required=el('payment').value==='receipt';el('receiptGroup').hidden=!required;el('receipt').required=required;if(!required)el('receipt').value=''}
el('payment').addEventListener('change',payment);
const now=new Date(),next=new Date(now.getFullYear(),now.getMonth()+1,1);el('edition').value=next.getFullYear()+'-'+String(next.getMonth()+1).padStart(2,'0');
function encode(file,max,label){if(!file||file.size<1||file.size>max)throw Error('Revisá el tamaño de '+label+'.');return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('No se pudo leer '+label+'.'));reader.onabort=()=>reject(Error('Se interrumpió la lectura de '+label+'.'));reader.onload=()=>resolve({type:file.type,data:String(reader.result).split(',')[1]});reader.readAsDataURL(file)})}
async function dimensions(file){const u=URL.createObjectURL(file);try{return await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve([i.naturalWidth,i.naturalHeight]);i.onerror=()=>reject(Error('La publicidad no es una imagen válida.'));i.src=u})}finally{URL.revokeObjectURL(u)}}
function finishChallenge(error,token){const p=challengePending;if(!p)return;challengePending=null;clearTimeout(p.timer);if(error)p.reject(Error(error));else if(typeof token==='string'&&token)p.resolve(token);else p.reject(Error('No se obtuvo la verificación de seguridad.'))}
function freshChallenge(){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>finishChallenge('La verificación tardó demasiado. Volvé a presionar Enviar solicitud.'),90000);challengePending={resolve,reject,timer};try{window.turnstile.reset(widget);window.turnstile.execute('#challenge')}catch{finishChallenge('No se pudo iniciar la verificación de seguridad.')}})}
async function start(){try{const response=await fetch('./api/anunciantes?config=1',{cache:'no-store'}),data=await response.json();if(!response.ok||!data.sitekey)throw Error('El portal todavía no está habilitado.');if(!window.turnstile)throw Error('No se pudo cargar la verificación de seguridad. Actualizá la página.');widget=window.turnstile.render('#challenge',{sitekey:data.sitekey,action:'qc_advertiser',execution:'execute',appearance:'execute',retry:'never','refresh-expired':'never',callback:t=>finishChallenge(null,t),'expired-callback':()=>finishChallenge('La verificación venció. Volvé a presionar Enviar solicitud.'),'error-callback':()=>{finishChallenge('No se pudo completar la verificación de seguridad. Volvé a intentarlo.');return true},'timeout-callback':()=>finishChallenge('La verificación de seguridad venció. Volvé a intentarlo.'),'unsupported-callback':()=>finishChallenge('Este navegador no admite la verificación de seguridad. Abrí el formulario en Chrome.')});form.hidden=false;message('Completá los datos y presioná Enviar solicitud cuando estés listo.');payment();ready()}catch(e){message(e.message,true)}}
form.addEventListener('submit',event=>event.preventDefault());
el('send').addEventListener('click',async event=>{
 event.preventDefault();if(!event.isTrusted||busy||completed||widget===null)return;
 if(!form.reportValidity()){message('Faltan datos obligatorios. Revisá los campos señalados.',true);return}
 busy=true;ready();let posted=false;
 try{
  message('Preparando los archivos…',true);
  const ad=el('ad').files[0],format=el('format').value,pay=el('payment').value,receipt=el('receipt').files[0];
  const body={person:el('person').value,business:el('business').value,phone:el('phone').value,address:el('address').value,contacts:{facebook:el('socialFacebook').value,whatsapp:el('socialWhatsApp').value,instagram:el('socialInstagram').value},edition:el('edition').value,format,payment:pay,consent:el('consent').checked};
  const [w,h]=await dimensions(ad);if(!w||!h||(format==='half'?w<=h:w>=h))throw Error('El formato de la imagen no coincide con el espacio elegido. Media página: horizontal. Página completa: vertical.');
  body.ad=await encode(ad,4000000,'la publicidad');body.receipt=pay==='receipt'?await encode(receipt,3000000,'el comprobante'):null;
  message('Verificando seguridad. Completá la verificación si aparece.',true);
  body.turnstile=await freshChallenge();
  message('Enviando solicitud y archivos…',true);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
  let r,data;
  try{posted=true;r=await fetch('./api/anunciantes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});data=await r.json()}finally{clearTimeout(timer)}
  if(!r.ok||!data.ok){posted=false;throw Error(data.error||'No se confirmó el envío. (HTTP '+r.status+')')}
  if(typeof data.id!=='string'||!data.id)throw Error('El servidor no confirmó una referencia.');
  completed=true;form.hidden=true;status.hidden=true;el('successReference').textContent=data.id;const receiptSuccess=el('receiptSuccess');receiptSuccess.hidden=false;receiptSuccess.focus({preventScroll:true});receiptSuccess.scrollIntoView({block:'start',behavior:'auto'});
 }catch(e){message(posted?'No se confirmó la recepción (QC-RED). Consultá con la administración antes de repetir el envío. Los archivos siguen seleccionados.':(e.message||'No se pudo enviar.')+' Los archivos siguen seleccionados.',true)}
 finally{busy=false;ready()}
});
el('successAccept').addEventListener('click',()=>location.assign('./'));
start();
