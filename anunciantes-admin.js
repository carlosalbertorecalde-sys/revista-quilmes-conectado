'use strict';
(()=>{
const root=document.createElement('section');root.id='qcAdvertisersPanel';root.hidden=false;
root.innerHTML='<h2>Portal de anunciantes</h2><p class="small">Solicitudes privadas. El pago se verifica manualmente. Al aprobar el diseño y verificar el pago, se guarda automáticamente en PUBLICIDADES para la carga masiva. No publica la revista.</p><p><a href="./anunciantes.html" target="_blank" rel="noopener noreferrer">Abrir formulario para comerciantes</a></p><button type="button" id="qaLoad">Consultar solicitudes</button><p id="qaStatus" role="status" aria-live="polite"></p><div id="qaList"></div><button type="button" id="qaNext" hidden>Ver más solicitudes</button>';
const panel=document.getElementById('primaryPanel');if(!panel)return;panel.before(root);
const get=id=>document.getElementById(id),list=get('qaList'),status=get('qaStatus'),next=get('qaNext');let cursor=null,busy=false,attachmentDialog=null,attachmentCleanup=null,attachmentGeneration=0;
function say(s){status.textContent=s}
function node(tag,content){const n=document.createElement(tag);if(content!==undefined)n.textContent=content;return n}
function action(text,fn){const b=node('button',text);b.type='button';b.onclick=()=>run(fn);return b}
async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){say(e.message)}finally{busy=false}}
async function api(params='',opts={}){if(typeof token!=='string'||!token||!connected)throw Error('Primero conectá GitHub en el apartado 1.');const r=await fetch('./api/anunciantes'+params,{...opts,cache:'no-store',headers:{'Authorization':'Bearer '+token,...(opts.headers||{})}});if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(data.error||'No se pudo consultar el portal.')}return r}
function select(options,value){const s=node('select');for(const [v,t] of options){const o=node('option',t);o.value=v;s.append(o)}s.value=value;return s}
function label(text,control){const n=node('label',text);n.append(control);return n}
function clear(){closeAttachment();list.replaceChildren();cursor=null;next.hidden=true}
async function load(append=false){if(!append)clear();const r=await api(cursor?'?cursor='+encodeURIComponent(cursor):''),d=await r.json();for(const item of d.items)render(item);cursor=d.cursor;next.hidden=!cursor;say(!list.children.length?'No hay solicitudes.':'Solicitudes cargadas. Los comprobantes no son públicos.')}
get('qaLoad').onclick=()=>run(()=>load(false));next.onclick=()=>run(()=>load(true));
let directLoaded=false;
window.qcOpenAdvertisers=()=>{
 if(location.hash!=='#solicitudes-anunciantes')return;
 root.scrollIntoView({block:'start',behavior:'auto'});
 if(connected&&!directLoaded&&!busy){directLoaded=true;run(()=>load(false))}
};
window.addEventListener('load',()=>window.qcOpenAdvertisers());
window.addEventListener('hashchange',()=>{directLoaded=false;window.qcOpenAdvertisers()});

get('forgetToken')?.addEventListener('click',()=>{clear();say('Sesión cerrada.')});get('connect')?.addEventListener('click',()=>{clear();say('')});
function safeFileName(business,id,mime){const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'}[mime];if(!ext)throw Error('Formato no permitido.');return business.replace(/[\\/:*?"<>|]/g,'_').slice(0,70)+'-'+id.slice(0,8)+'.'+ext}
async function file(item,kind,onlyReady=false){const r=await api('?id='+encodeURIComponent(item.id)+'&file='+kind+(onlyReady?'&ready=1':''));const blob=await r.blob();return new File([blob],safeFileName(kind==='ad'?item.business:'comprobante',item.id,blob.type),{type:blob.type})}
function closeAttachment(){
 attachmentGeneration++;if(attachmentCleanup){attachmentCleanup();attachmentCleanup=null}
 if(attachmentDialog){for(const img of attachmentDialog.querySelectorAll('img'))img.removeAttribute('src');attachmentDialog.remove();attachmentDialog=null}
}
async function viewAttachment(item,kind,container){
 closeAttachment();
 const generation=attachmentGeneration;
 const dialog=node('div');dialog.className='qcPrivateAttachment';dialog.setAttribute('role','region');dialog.setAttribute('aria-label',kind==='ad'?'Publicidad privada':'Comprobante privado');dialog.style.cssText='display:block;position:relative;min-height:180px;width:100%;box-sizing:border-box;border:1px solid #b4c9bd;border-radius:12px;padding:12px;margin:12px 0;background:#fff;color:#193e2e;overflow-wrap:anywhere';
 const heading=node('h3',kind==='ad'?'Publicidad recibida':'Comprobante privado');heading.style.marginTop='0';
 const info=node('p','Cargando archivo privado…');const content=node('div');content.style.cssText='display:block;width:100%;min-height:100px;background:#f4f7f5';const close=node('button','Cerrar');close.type='button';close.onclick=closeAttachment;
 const feedback=node('p');feedback.setAttribute('role','status');
 dialog.append(heading,info,content,feedback,close);
 attachmentDialog=dialog;container.append(dialog);dialog.scrollIntoView({block:'start',behavior:'auto'});
 let f;
 try{f=await file(item,kind);if(!f.size||f.size>(kind==='ad'?4000000:3000000))throw Error('Tamaño de archivo inválido.')}
 catch(e){if(generation===attachmentGeneration){info.textContent='No se pudo obtener el archivo.';feedback.textContent=e.message||'Error de lectura.'}return}
 if(generation!==attachmentGeneration)return;
 info.textContent='Archivo original · '+Math.ceil(f.size/1024)+' KB';
 const url=URL.createObjectURL(f);let pdf=null,pdfTask=null,renderTask=null;
 attachmentCleanup=()=>{URL.revokeObjectURL(url);if(renderTask)try{renderTask.cancel()}catch{};if(pdfTask)Promise.resolve(pdfTask.destroy()).catch(()=>{})};
 if(window.qcNativePrivateDownload===true){
  const save=node('button','Guardar archivo en el dispositivo');save.type='button';save.onclick=()=>{
   const req=JSON.stringify({id:item.id,kind});const answer=window.prompt('QC_DOWNLOAD_PRIVATE',req);
   feedback.textContent=answer==='ACCEPTED'?'Elegí dónde guardar el archivo.':'No se pudo iniciar la descarga nativa.';
  };dialog.append(save);
 }else if(!window.nativeTokenEnabled){
  const save=node('a','Descargar archivo original');save.href=url;save.download=f.name;save.style.cssText='display:block;padding:12px 0;font-weight:650';save.onclick=()=>{feedback.textContent='Descarga solicitada al navegador.'};dialog.append(save);
 }else{
  feedback.textContent='Podés revisar el archivo aquí. Para guardar el original, usá el administrador en Chrome con tu sesión privada. La descarga directa en la app requiere una actualización.';
 }
 try{
  if(f.type==='application/pdf'){
   const lib=await pdfModule();if(generation!==attachmentGeneration)return;
   pdfTask=lib.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false,enableXfa:false});pdf=await pdfTask.promise;if(generation!==attachmentGeneration)return;
   const canvas=node('canvas');canvas.style.cssText='width:100%;height:auto;display:block';const nav=node('p');const prev=node('button','Anterior'),nextPage=node('button','Siguiente');prev.type=nextPage.type='button';
   let pageNo=1,rendering=false;
   const draw=async()=>{if(rendering||generation!==attachmentGeneration)return;rendering=true;prev.disabled=nextPage.disabled=true;try{const p=await pdf.getPage(pageNo);if(generation!==attachmentGeneration)return;const v=p.getViewport({scale:1});const viewport=p.getViewport({scale:Math.min(2,1440/v.width,2000/v.height)});canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);renderTask=p.render({canvasContext:canvas.getContext('2d'),viewport});await renderTask.promise;nav.textContent='Página '+pageNo+' de '+pdf.numPages}catch(e){if(generation===attachmentGeneration)feedback.textContent='No se pudo mostrar esta página del PDF.'}finally{renderTask=null;rendering=false;prev.disabled=pageNo<=1;nextPage.disabled=pageNo>=pdf.numPages}};
   prev.onclick=()=>{if(!rendering&&pageNo>1){pageNo--;draw()}};nextPage.onclick=()=>{if(!rendering&&pageNo<pdf.numPages){pageNo++;draw()}};
   content.append(nav,canvas,prev,nextPage);await draw();
  }else{
   const img=node('img');img.alt=heading.textContent;img.style.cssText='display:block;width:100%;height:auto;min-height:100px;object-fit:contain';content.append(img);
   const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('No se pudo leer la imagen recibida.'));reader.onabort=reader.onerror;reader.onload=()=>resolve(String(reader.result));reader.readAsDataURL(f)});
   if(generation!==attachmentGeneration)return;
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('No se pudo visualizar la imagen recibida.'));img.src=data});
   if(generation!==attachmentGeneration)return;
   info.textContent='Archivo original · '+Math.ceil(f.size/1024)+' KB · Imagen '+img.naturalWidth+' × '+img.naturalHeight;
  }
 }catch(e){if(generation===attachmentGeneration)feedback.textContent='No se pudo abrir el archivo. '+(e.message||'')}
 say('Archivo recibido para revisión privada. No se publicó nada.');
}
window.qcPrivateDownloadResult=(ok,message)=>{if(attachmentDialog){const p=attachmentDialog.querySelector('[role="status"]');if(p)p.textContent=String(message||'')}say(message|| (ok?'Archivo guardado.':'No se guardó el archivo.'))};

function render(item,replace=null){const card=node('section');card.style.border='1px solid #b4c9bd';card.append(node('h3',item.business),node('p',item.person+' · '+item.phone),node('p',item.address||'Sin dirección indicada'),node('p','Edición '+item.edition+' · '+(item.format==='half'?'Media página':'Página completa')),node('p','Referencia '+item.id),node('p',item.payment==='promo'?'Solicita bonificación':'Adjuntó comprobante'));
if(Object.keys(item.contacts||{}).length)card.append(node('p','Redes comerciales autorizadas: '+Object.entries(item.contacts).map(([k,v])=>k+': '+v).join(' · ')));
if(item.attachmentsExpired){card.append(node('p','Adjuntos vencidos (60 días). Se conserva el registro administrativo.'))}else{if(item.attachmentsExpireAt){const expiry=new Date(item.attachmentsExpireAt);const days=Math.max(0,Math.ceil((expiry-Date.now())/86400000));card.append(node('p','Adjuntos disponibles hasta '+expiry.toLocaleDateString('es-AR')+' · '+days+' día(s) restantes.'));if(days<=7)card.append(node('p','Atención: vencimiento próximo. Revisá el anuncio y verificá el pago antes del vencimiento.'))}const viewer=node('div');card.append(action('Ver publicidad',()=>viewAttachment(item,'ad',viewer)));if(item.receiptType)card.append(action('Ver comprobante privado',()=>viewAttachment(item,'receipt',viewer)));card.append(viewer);}
const pay=select([['pending','Pendiente'],['paid','Pago verificado'],['free','Bonificado'],['rejected','Rechazado']],item.payState),ad=select([['pending','Pendiente'],['approved','Aprobada'],['rejected','Rechazada']],item.adState),included=node('input');included.type='checkbox';included.style.width='auto';included.checked=item.included;
card.append(label('Estado del pago',pay),label('Estado de la publicidad',ad),label('Ya incorporada al borrador (marcar después de guardarla)',included));
const reviewStatus=node('p');reviewStatus.className='qcReviewStatus';reviewStatus.setAttribute('role','status');reviewStatus.setAttribute('aria-live','polite');reviewStatus.setAttribute('aria-atomic','true');reviewStatus.style.cssText='display:none;padding:10px 12px;border-radius:10px;margin:8px 0;font-weight:600;overflow-wrap:anywhere';
function feedback(text,kind='progress',reveal=false){
 reviewStatus.textContent=text;reviewStatus.style.display='block';
 reviewStatus.style.backgroundColor=kind==='error'?'#FCE4E4':kind==='success'?'#EAF7EE':'#FFF3CD';
 reviewStatus.style.color=kind==='error'?'#922222':'#193E2E';say(text);
 if(reveal&&reviewStatus.isConnected)reviewStatus.scrollIntoView({block:'nearest',behavior:'auto'});
}
const save=action('Guardar revisión',async()=>{
 if(included.checked&&!item.included&&!confirm('¿Confirmás que ya guardaste esta publicidad en el borrador?'))return;
 const willExport=ad.value==='approved'&&['paid','free'].includes(pay.value)&&!included.checked&&!item.attachmentsExpired;
 if(willExport&&!window.qcNativeExportEnabled){feedback('Para aprobar y descargar automáticamente, abrí el administrador en la aplicación Android actualizada.','error',true);return}
 save.disabled=true;if(retry)retry.disabled=true;
 feedback('Guardando revisión…','progress',true);
 let result=feedback;
 try{
  const r=await api('',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:item.id,payState:pay.value,adState:ad.value,included:included.checked,version:item.updated})});
  const d=await r.json();
  if(!d.item||d.item.id!==item.id)throw Error('El servidor no confirmó la solicitud correcta.');
  result=render(d.item,card).feedback;
  if(willExport){
   result('Revisión guardada. Guardando en PUBLICIDADES…','progress',true);
   try{await qcFolderTransfer.exportAd(d.item);result('Publicidad y enlaces guardados en PUBLICIDADES. No se publicó nada.','success',true)}
   catch(e){result('Revisión guardada; descarga pendiente. '+(e.message||'No se confirmó el archivo.')+' Usá Reintentar guardar en PUBLICIDADES.','error',true)}
  }else result('Revisión guardada. No se publicó nada.','success',true);
 }catch(e){result('No se pudo confirmar la revisión. '+(e.message||'Error de conexión.')+' Consultá el estado antes de repetir.','error',true)}
 finally{save.disabled=false;if(retry)retry.disabled=false}
});
card.append(save,reviewStatus);
let retry=null;
if(qcFolderTransfer.ready(item)&&!item.attachmentsExpired){
 retry=action('Reintentar guardar en PUBLICIDADES',async()=>{
  retry.disabled=true;save.disabled=true;
  feedback('Guardando en PUBLICIDADES…','progress',true);
  try{await qcFolderTransfer.exportAd(item);feedback('Publicidad y enlaces guardados en PUBLICIDADES. No se publicó nada.','success',true)}
  catch(e){feedback('No se confirmó la descarga. '+(e.message||'Error de guardado.'),'error',true)}
  finally{retry.disabled=false;save.disabled=false}
 });card.append(retry);
}
if(replace){if(attachmentDialog&&replace.contains(attachmentDialog))closeAttachment();replace.replaceWith(card)}else list.append(card);
return {feedback};
}
})();
