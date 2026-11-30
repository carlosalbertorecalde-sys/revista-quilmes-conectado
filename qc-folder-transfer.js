'use strict';
// Interfaz entre el administrador oficial y el acceso SAF limitado a PUBLICIDADES.
window.qcFolderTransfer=(()=>{
 const pending=new Map();let metadata={};
 const idOk=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
 const fileId=name=>/^QC_PUBLICIDAD_([0-9a-f-]{36})\.(jpg|png|webp)$/i.exec(name)?.[1]?.toLowerCase()||null;
 const ready=item=>item&&idOk(item.id)&&item.adState==='approved'&&['paid','free'].includes(item.payState)&&!item.included;
 function setMetadata(value){metadata=value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
 window.qcFolderSetMetadata=setMetadata;
 window.qcFolderExportResult=(request,ok,message)=>{const p=pending.get(request);if(!p)return;pending.delete(request);ok?p.resolve():p.reject(Error(message||'No se pudo guardar en PUBLICIDADES.'))};
 function exportAd(item){if(!window.qcNativeExportEnabled)throw Error('Abrí el administrador desde la aplicación Android actualizada para guardar en PUBLICIDADES.');if(!ready(item)||item.attachmentsExpired)throw Error('La solicitud no está lista para descargar.');const request=crypto.randomUUID(),data={request,id:item.id,name:item.business,edition:item.edition,format:item.format,contacts:qcContacts.normalize(item.contacts||{})};return new Promise((resolve,reject)=>{pending.set(request,{resolve,reject});try{if(prompt('QC_EXPORT_AD',JSON.stringify(data))!=='ACCEPTED')throw Error('Android no pudo iniciar la descarga.');}catch(e){pending.delete(request);reject(e)}setTimeout(()=>{if(pending.delete(request))reject(Error('Descarga no confirmada. Podés volver a intentarla sin duplicar archivos.'))},180000)})}
 async function portal(params='',opts={}){if(!connected||!token)throw Error('Conectá el administrador.');const r=await fetch('./api/anunciantes'+params,{...opts,cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+token,...opts.headers}});if(!r.ok)throw Error('No se pudieron verificar las solicitudes ('+r.status+').');return r.json()}
 async function records(){let cursor=null,map=new Map(),pages=0;do{if(++pages>200)throw Error('Demasiadas solicitudes para verificar la carpeta.');const result=await portal('?bulk=1'+(cursor?'&cursor='+encodeURIComponent(cursor):''));for(const x of result.items||[])if(idOk(x.id))map.set(x.id,x);cursor=result.cursor||null}while(cursor);return map}
 async function prepare(file,item,recordsMap){const id=fileId(file.name);if(!id){if(/^QC_PUBLICIDAD_[0-9a-f-]{36}\./i.test(file.name))throw Error('Nombre de publicidad del portal inválido.');return true}
 if(!idOk(id))throw Error('Identificador de publicidad inválido.');
 const record=recordsMap.get(id);if(!ready(record))return false;
 const meta=metadata[file.name];if(!meta||meta.id!==id||!/^[a-f0-9]{64}$/.test(meta.sha256||''))throw Error('Falta la ficha de '+file.name+'. Volvé a guardar la solicitud en PUBLICIDADES.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==meta.sha256)throw Error('La imagen no coincide con su ficha: '+file.name);
 if(record.format==='half'?item.width<=item.height:item.width>=item.height)throw Error('El formato de '+record.business+' no coincide con el contratado.');
 item.name=record.business;item.contacts=qcContacts.normalize(record.contacts||{});item.requestId=id;item.requestEdition=record.edition;return true}
 function contains(m,id){return Object.entries(m||{}).some(([k,v])=>/^\d+$/.test(k)&&v?.requestId===id)}
 async function verify(items,editions){const linked=items.filter(x=>x.requestId);if(!linked.length)return;const map=await records(),seen=new Set();for(const item of linked){const id=item.requestId,r=map.get(id);if(!ready(r)||seen.has(id)||editions.some(x=>contains(x.m,id)))throw Error('Una solicitud ya fue incorporada o dejó de estar aprobada. Volvé a importar la carpeta.');if(r.edition!==item.requestEdition||JSON.stringify(qcContacts.normalize(r.contacts||{}))!==JSON.stringify(item.contacts))throw Error('Los datos comerciales cambiaron. Volvé a importar la carpeta.');seen.add(id)}}
 async function mark(items){const ids=items.filter(x=>x.requestId).map(x=>x.requestId);if(!ids.length)return 0;let failures=0;let map;try{map=await records()}catch{return ids.length}const batch=[];for(const id of ids){const r=map.get(id);if(r?.included)continue;if(!ready(r)){failures++;continue}batch.push({id,version:r.updated,payState:r.payState})}
 for(let i=0;i<batch.length;i+=20){const group=batch.slice(i,i+20);try{const result=await portal('?bulk=1',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:group})});const done=new Set((result.results||[]).filter(x=>x.ok===true).map(x=>x.id));failures+=group.filter(x=>!done.has(x.id)).length}catch{failures+=group.length}}return failures}
 return Object.freeze({exportAd,ready,fileId,records,prepare,contains,verify,mark,setMetadata});
})();
