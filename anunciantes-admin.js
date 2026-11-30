'use strict';
(()=>{
const root=document.createElement('section');root.id='qcAdvertisersPanel';root.hidden=false;
root.innerHTML='<h2>Portal de anunciantes</h2><p class="small">Solicitudes privadas. El pago se verifica manualmente. Una aprobación no publica la imagen.</p><p><a href="./anunciantes.html" target="_blank" rel="noopener noreferrer">Abrir formulario para comerciantes</a></p><button type="button" id="qaLoad">Consultar solicitudes</button><p id="qaStatus" role="status" aria-live="polite"></p><div id="qaList"></div><button type="button" id="qaNext" hidden>Ver más solicitudes</button>';
const panel=document.getElementById('primaryPanel');if(!panel)return;panel.before(root);
const get=id=>document.getElementById(id),list=get('qaList'),status=get('qaStatus'),next=get('qaNext');let cursor=null,busy=false;
function say(s){status.textContent=s}
function node(tag,content){const n=document.createElement(tag);if(content!==undefined)n.textContent=content;return n}
function action(text,fn){const b=node('button',text);b.type='button';b.onclick=()=>run(fn);return b}
async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){say(e.message)}finally{busy=false}}
async function api(params='',opts={}){if(typeof token!=='string'||!token||!connected)throw Error('Primero conectá GitHub en el apartado 1.');const r=await fetch('./api/anunciantes'+params,{...opts,cache:'no-store',headers:{'Authorization':'Bearer '+token,...(opts.headers||{})}});if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(data.error||'No se pudo consultar el portal.')}return r}
function select(options,value){const s=node('select');for(const [v,t] of options){const o=node('option',t);o.value=v;s.append(o)}s.value=value;return s}
function label(text,control){const n=node('label',text);n.append(control);return n}
function clear(){list.replaceChildren();cursor=null;next.hidden=true}
async function load(append=false){if(!append)clear();const r=await api(cursor?'?cursor='+encodeURIComponent(cursor):''),d=await r.json();for(const item of d.items)render(item);cursor=d.cursor;next.hidden=!cursor;say(!list.children.length?'No hay solicitudes.':'Solicitudes cargadas. Los comprobantes no son públicos.')}
get('qaLoad').onclick=()=>run(()=>load(false));next.onclick=()=>run(()=>load(true));
const backupButton=action('Descargar copia de seguridad cifrada',async()=>{
 if(typeof BRANCH!=='string'||BRANCH!=='main'||location.origin!=='https://revista-quilmes-conectado.pages.dev'||typeof token!=='string'||!token||!connected)throw Error('Primero conectá GitHub en el panel oficial.');
 if(!confirm('Se descargará una copia cifrada de los registros comerciales en este dispositivo. Guardala en un lugar privado, separado de la clave de recuperación. No se modifica la revista. ¿Continuar?'))return;
 const credential=token;
 backupButton.disabled=true;
 try{
  const r=await fetch(QC_WORKER+'/api/respaldo-exportar',{method:'GET',headers:{Authorization:'Bearer '+credential},cache:'no-store',redirect:'error'});
  if(!connected||token!==credential)throw Error('Sesión cambiada. No se descargó la copia.');
  if(!r.ok)throw Error(r.status===503?'Respaldo todavía no disponible.':'No se pudo descargar la copia de seguridad.');
  const match=/^attachment; filename="(QC_RESPALDO_\d{4}-\d{2}-\d{2}\.json)"$/.exec(r.headers.get('Content-Disposition')||'');
  if(!match||r.headers.get('Content-Type')!=='application/octet-stream')throw Error('Formato de respaldo no confirmado.');
  const blob=await r.blob();
  if(!connected||token!==credential||blob.size<64||blob.size>4_000_256)throw Error('Copia no confirmada o sesión cambiada.');
  const url=URL.createObjectURL(blob),a=node('a');
  a.href=url;a.download=match[1];document.body.append(a);try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}
  say('Descarga solicitada. Verificá el archivo en Descargas y guardalo fuera de Cloudflare.');
 }finally{backupButton.disabled=false}
});
const manualBackup=action('Crear respaldo comercial ahora',async()=>{
 if(typeof BRANCH!=='string'||BRANCH!=='main'||location.origin!=='https://revista-quilmes-conectado.pages.dev'||typeof token!=='string'||!token||!connected)throw Error('Primero conectá GitHub en el panel oficial.');
 if(!confirm('Se guardará una nueva copia cifrada en el depósito privado, respetando el límite de almacenamiento. No se publica nada. ¿Continuar?'))return;
 const credential=token;manualBackup.disabled=true;
 try{
  const r=await fetch(QC_WORKER+'/api/respaldo-manual',{method:'POST',headers:{Authorization:'Bearer '+credential},cache:'no-store',redirect:'error'});
  if(!connected||token!==credential)throw Error('Sesión cambiada. Verificá el estado antes de repetir.');
  if(r.status===429)throw Error('Ya solicitaste un respaldo reciente. No se generó otro.');
  if(!r.ok)throw Error('Respaldo manual no confirmado. Verificá el estado antes de repetir.');
  const d=await r.json();
  if(!d.realizado||d.estado!=='confirmado')throw Error('Respaldo manual no confirmado.');
  say('Nueva copia cifrada confirmada. Podés descargarla con el botón siguiente.');
 }finally{manualBackup.disabled=false}
});
manualBackup.id='qaBackupNow';root.append(manualBackup);
backupButton.id='qaBackupDownload';root.append(backupButton);

get('forgetToken')?.addEventListener('click',()=>{clear();say('Sesión cerrada.')});get('connect')?.addEventListener('click',()=>{clear();say('')});
function safeFileName(business,id,mime){const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'}[mime];if(!ext)throw Error('Formato no permitido.');return business.replace(/[\\/:*?"<>|]/g,'_').slice(0,70)+'-'+id.slice(0,8)+'.'+ext}
async function file(item,kind,onlyReady=false){const r=await api('?id='+encodeURIComponent(item.id)+'&file='+kind+(onlyReady?'&ready=1':''));const blob=await r.blob();return new File([blob],safeFileName(kind==='ad'?item.business:'comprobante',item.id,blob.type),{type:blob.type})}
async function download(item,kind){const f=await file(item,kind),url=URL.createObjectURL(f),a=node('a');a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);say('Archivo descargado. Conservá el comprobante en privado.')}
function render(item,replace=null){const card=node('section');card.style.border='1px solid #b4c9bd';card.append(node('h3',item.business),node('p',item.person+' · '+item.phone),node('p',item.address||'Sin dirección indicada'),node('p','Edición '+item.edition+' · '+(item.format==='half'?'Media página':'Página completa')),node('p','Referencia '+item.id),node('p',item.payment==='promo'?'Solicita bonificación':'Adjuntó comprobante'));
if(item.attachmentsExpired){card.append(node('p','Adjuntos vencidos (60 días). Se conserva el registro administrativo.'))}else{if(item.attachmentsExpireAt){const expiry=new Date(item.attachmentsExpireAt);const days=Math.max(0,Math.ceil((expiry-Date.now())/86400000));card.append(node('p','Adjuntos disponibles hasta '+expiry.toLocaleDateString('es-AR')+' · '+days+' día(s) restantes.'));if(days<=7)card.append(node('p','Atención: vencimiento próximo. Revisá el anuncio y verificá el pago antes del vencimiento.'))}card.append(action('Descargar publicidad',()=>download(item,'ad')));if(item.receiptType)card.append(action('Descargar comprobante privado',()=>download(item,'receipt')));}
const pay=select([['pending','Pendiente'],['paid','Pago verificado'],['free','Bonificado'],['rejected','Rechazado']],item.payState),ad=select([['pending','Pendiente'],['approved','Aprobada'],['rejected','Rechazada']],item.adState),included=node('input');included.type='checkbox';included.style.width='auto';included.checked=item.included;
card.append(label('Estado del pago',pay),label('Estado de la publicidad',ad),label('Ya incorporada al borrador (marcar después de guardarla)',included));
card.append(action('Guardar revisión',async()=>{if(included.checked&&!item.included&&!confirm('¿Confirmás que ya guardaste esta publicidad en el borrador?'))return;const r=await api('',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:item.id,payState:pay.value,adState:ad.value,included:included.checked,version:item.updated})});const d=await r.json();render(d.item,card);say('Revisión guardada. No se publicó nada.')}));
if(!item.attachmentsExpired&&item.adState==='approved'&&['paid','free'].includes(item.payState)&&!item.included)card.append(action('Preparar para el borrador',async()=>{if(!smartCanEdit())throw Error('Elegí Próxima edición (borrador), sin programación, antes de continuar.');const f=await file(item,'ad',true),b=await decodeLocalImage(f),w=b.width,h=b.height;b.close();if(item.format==='half'?w<=h:w>=h)throw Error('El diseño no coincide con el formato contratado. Solicitá una corrección.');if(!smartCanEdit())throw Error('La edición cambió. Volvé a intentar.');const named=new File([f],safeFileName(item.business,item.id,f.type),{type:f.type});openSmart('ads');if(get('smartDialog').hidden)throw Error('No se pudo abrir la carga del borrador.');await importSmartFiles({files:[named]});if(!smartItems.length)return;smartItems[0].name=item.business;smartRender();smartMsg(get('smartStatus').textContent+' · Revisá y guardá el borrador. Luego marcá la solicitud como incorporada.')}));
if(replace)replace.replaceWith(card);else list.append(card)}
})();