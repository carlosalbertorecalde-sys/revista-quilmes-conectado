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
get('forgetToken')?.addEventListener('click',()=>{clear();say('Sesión cerrada.')});get('connect')?.addEventListener('click',()=>{clear();say('')});
function safeFileName(business,id,mime){const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'}[mime];if(!ext)throw Error('Formato no permitido.');return business.replace(/[\\/:*?"<>|]/g,'_').slice(0,70)+'-'+id.slice(0,8)+'.'+ext}
async function file(item,kind,onlyReady=false){const r=await api('?id='+encodeURIComponent(item.id)+'&file='+kind+(onlyReady?'&ready=1':''));const blob=await r.blob();return new File([blob],safeFileName(kind==='ad'?item.business:'comprobante',item.id,blob.type),{type:blob.type})}
function closeAttachment(){
 attachmentGeneration++;if(attachmentCleanup){attachmentCleanup();attachmentCleanup=null}
 if(attachmentDialog){attachmentDialog.remove();attachmentDialog=null}
}
async function viewAttachment(item,kind){
 closeAttachment();
 const generation=attachmentGeneration;
 const f=await file(item,kind);
 if(generation!==attachmentGeneration)return;
 if(!f.size||f.size>(kind==='ad'?4000000:3000000))throw Error('Tamaño de archivo inválido.');
 const dialog=node('dialog');dialog.setAttribute('aria-label',kind==='ad'?'Publicidad privada':'Comprobante privado');dialog.style.cssText='width:min(94vw,680px);max-height:90vh;overflow:auto;border:1px solid #b4c9bd;border-radius:12px;padding:16px;color:#193e2e;background:white';
 const heading=node('h3',kind==='ad'?'Publicidad recibida':'Comprobante privado');heading.style.marginTop='0';
 const info=node('p','Archivo original · '+Math.ceil(f.size/1024)+' KB');const content=node('div');const close=node('button','Cerrar');close.type='button';close.onclick=closeAttachment;
 const feedback=node('p');feedback.setAttribute('role','status');
 dialog.append(heading,info,close,content,feedback);
 attachmentDialog=dialog;document.body.append(dialog);dialog.addEventListener('cancel',e=>{e.preventDefault();closeAttachment()});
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
 dialog.showModal();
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
   const img=node('img');img.alt=heading.textContent;img.style.cssText='display:block;width:100%;height:auto;object-fit:contain';img.onerror=()=>{feedback.textContent='No se pudo visualizar la imagen.'};img.src=url;content.append(img);
  }
 }catch(e){if(generation===attachmentGeneration)feedback.textContent='No se pudo abrir el archivo. '+(e.message||'')}
 say('Archivo recibido para revisión privada. No se publicó nada.');
}
window.qcPrivateDownloadResult=(ok,message)=>{if(attachmentDialog){const p=attachmentDialog.querySelector('[role="status"]');if(p)p.textContent=String(message||'')}say(message|| (ok?'Archivo guardado.':'No se guardó el archivo.'))};

function render(item,replace=null){const card=node('section');card.style.border='1px solid #b4c9bd';card.append(node('h3',item.business),node('p',item.person+' · '+item.phone),node('p',item.address||'Sin dirección indicada'),node('p','Edición '+item.edition+' · '+(item.format==='half'?'Media página':'Página completa')),node('p','Referencia '+item.id),node('p',item.payment==='promo'?'Solicita bonificación':'Adjuntó comprobante'));
if(Object.keys(item.contacts||{}).length)card.append(node('p','Redes comerciales autorizadas: '+Object.entries(item.contacts).map(([k,v])=>k+': '+v).join(' · ')));
if(item.attachmentsExpired){card.append(node('p','Adjuntos vencidos (60 días). Se conserva el registro administrativo.'))}else{if(item.attachmentsExpireAt){const expiry=new Date(item.attachmentsExpireAt);const days=Math.max(0,Math.ceil((expiry-Date.now())/86400000));card.append(node('p','Adjuntos disponibles hasta '+expiry.toLocaleDateString('es-AR')+' · '+days+' día(s) restantes.'));if(days<=7)card.append(node('p','Atención: vencimiento próximo. Revisá el anuncio y verificá el pago antes del vencimiento.'))}card.append(action('Ver publicidad',()=>viewAttachment(item,'ad')));if(item.receiptType)card.append(action('Ver comprobante privado',()=>viewAttachment(item,'receipt')));}
const pay=select([['pending','Pendiente'],['paid','Pago verificado'],['free','Bonificado'],['rejected','Rechazado']],item.payState),ad=select([['pending','Pendiente'],['approved','Aprobada'],['rejected','Rechazada']],item.adState),included=node('input');included.type='checkbox';included.style.width='auto';included.checked=item.included;
card.append(label('Estado del pago',pay),label('Estado de la publicidad',ad),label('Ya incorporada al borrador (marcar después de guardarla)',included));
card.append(action('Guardar revisión',async()=>{if(included.checked&&!item.included&&!confirm('¿Confirmás que ya guardaste esta publicidad en el borrador?'))return;const willExport=ad.value==='approved'&&['paid','free'].includes(pay.value)&&!included.checked&&!item.attachmentsExpired;if(willExport&&!window.qcNativeExportEnabled)throw Error('Para aprobar y descargar automáticamente, abrí el administrador en la aplicación Android actualizada.');const r=await api('',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:item.id,payState:pay.value,adState:ad.value,included:included.checked,version:item.updated})});const d=await r.json();render(d.item,card);if(willExport){say('Revisión guardada. Guardando en PUBLICIDADES…');try{await qcFolderTransfer.exportAd(d.item);say('Publicidad y enlaces guardados en PUBLICIDADES. No se publicó nada.')}catch(e){say('Revisión guardada; descarga pendiente. '+e.message+' Usá Reintentar guardar en PUBLICIDADES.')}}else say('Revisión guardada. No se publicó nada.')}));
if(qcFolderTransfer.ready(item)&&!item.attachmentsExpired)card.append(action('Reintentar guardar en PUBLICIDADES',async()=>{say('Guardando en PUBLICIDADES…');await qcFolderTransfer.exportAd(item);say('Publicidad y enlaces guardados en PUBLICIDADES. No se publicó nada.')}));
if(replace)replace.replaceWith(card);else list.append(card)}
})();