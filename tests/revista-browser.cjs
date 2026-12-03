const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const official='https://revista-quilmes-conectado.pages.dev';
const api='https://api.github.com/repos/carlosalbertorecalde-sys/revista-quilmes-conectado/';
const root=process.cwd();
const r2Mode=process.env.QC_TEST_R2==='1',r2='https://revista-quilmes-r2.carlosalbertorecalde.workers.dev';
function fixturePdf(orientation=null){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 500] /Resources << >> /Contents 4 0 R >>','<< /Length 25 >>\nstream\n0 0 1 rg 20 20 90 90 re f\nendstream','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 300] /Resources << >> /Contents 6 0 R >>','<< /Length 25 >>\nstream\n1 0 0 rg 30 30 90 90 re f\nendstream'];
 if(orientation){objects[1]='<< /Type /Pages /Kids [3 0 R] /Count 1 >>';objects[2]=objects[2].replace('300 500',orientation==='horizontal'?'500 300':'300 500');objects.splice(4);}
 let s='%PDF-1.4\n',offset=[0];for(let i=0;i<objects.length;i++){offset.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}const xref=Buffer.byteLength(s);s+='xref\n0 '+offset.length+'\n0000000000 65535 f \n'+offset.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offset.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return Buffer.from(s);
}
(async()=>{
 const browser=await chromium.launch({headless:true});try{
 const ctx=await browser.newContext({viewport:{width:412,height:870},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let head='fixture-head',current={_pages:2,_layouts:{1:1}},draft={_pages:8,_layouts:{1:1,2:2},1:{name:'Existing',image:'anuncios/existing.webp'},7:{name:'Keep',image:'anuncios/keep.webp'}},draftSha='draft-start',tree=null,commits=0,writes=0,conflict=false,failReload=false,reloadFailed=false;
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PUT,PATCH,OPTIONS','access-control-allow-headers':'*'};
 const logs=[];let r2Writes=0,r2Blocked=false,r2InterruptAfter=null,r2LoseAckAt=null;const r2Keys=new Set(),r2Operations=new Map();
 const testPortal=process.env.QC_TEST_PORTAL==='1';let portalImage=null,portalSubmission=null;
 let portalItem={id:'12345678-1234-1234-1234-123456789012',business:'Comercio ficticio',person:'Persona de prueba',phone:'1155550000',address:'',edition:'2027-01',format:'full',payment:'receipt',adType:'image/png',receiptType:'image/png',contacts:{facebook:'Comercio.QC',whatsapp:'5491144440000',instagram:'comercio'},payState:'pending',adState:'pending',included:false,updated:'fixture-v1'};

 await ctx.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(testPortal&&url.origin==='https://challenges.cloudflare.com')return r.fulfill({contentType:'application/javascript',body:"window.turnstile={opts:null,render:(el,opts)=>{window.turnstile.opts=opts;return 1},reset:()=>{},execute:()=>window.turnstile.opts.callback('fixture-turnstile')};"});
  if(testPortal&&url.origin===official&&url.pathname==='/api/anunciantes'){
   if(url.searchParams.get('config')==='1')return r.fulfill({json:{sitekey:'fixture-only'}});
   if(req.method()==='POST'){portalSubmission=req.postDataJSON();return r.fulfill({status:201,json:{ok:true,id:portalItem.id}});}
   assert.equal(req.headers().authorization,'Bearer fixture-only');
   if(req.method()==='PATCH'&&url.searchParams.get('bulk')==='1'){const d=req.postDataJSON();assert.equal(d.items.length,1);assert.equal(d.items[0].id,portalItem.id);assert.equal(d.items[0].version,portalItem.updated);portalItem={...portalItem,included:true,updated:'fixture-v3'};return r.fulfill({json:{results:[{id:portalItem.id,ok:true}]}});}
   if(req.method()==='PATCH'){const d=req.postDataJSON();assert.equal(d.version,portalItem.updated);portalItem={...portalItem,payState:d.payState,adState:d.adState,included:d.included,updated:'fixture-v2'};return r.fulfill({json:{ok:true,item:portalItem}});}
   if(url.searchParams.get('file')==='ad'){if(url.searchParams.get('ready')==='1'){assert.equal(portalItem.payState,'paid');assert.equal(portalItem.adState,'approved')}return r.fulfill({contentType:'image/png',body:portalImage});}
   if(url.searchParams.get('file')==='receipt'){return portalItem.receiptType==='application/pdf'?r.fulfill({contentType:'application/pdf',body:fixturePdf()}):r.fulfill({contentType:'image/png',body:portalImage});}
   return r.fulfill({json:{items:[portalItem],cursor:null}});
  }
  if(req.url().startsWith(api)){
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
   if(req.headers().authorization!=='Bearer fixture-only')throw Error('Unexpected credential');
   const p=url.pathname.slice(new URL(api).pathname.length),method=req.method(),body=req.postDataJSON();
   let out,status=200;
   if(method==='GET'&&p==='contents/anuncios.json')out={sha:'public-start',content:Buffer.from(JSON.stringify(current)).toString('base64')};
   else if(method==='GET'&&p==='contents/borrador.json'){if(reloadFailed){status=503;out={message:'fixture reload unavailable'};}else out={sha:draftSha,content:Buffer.from(JSON.stringify(draft)).toString('base64')};}
   else if(method==='GET'&&p.startsWith('git/ref/heads/'))out={object:{sha:head}};
   else if(method==='GET'&&p.startsWith('git/commits/'))out={tree:{sha:'fixture-base-tree'}};
   else if(method==='PUT'&&p.startsWith('contents/anuncios/')){assert.ok(Buffer.from(body.content,'base64').length>0);assert.equal(body.branch,'main');await new Promise(r=>setTimeout(r,600));out={content:{path:p.slice('contents/'.length)}};}
   else if(method==='POST'&&p==='git/blobs'){assert.equal(body.encoding,'base64');assert.ok(Buffer.from(body.content,'base64').length>0);out={sha:'blob-'+(++writes)};}
   else if(method==='POST'&&p==='git/trees'){tree=body.tree;out={sha:'tree-'+writes};}
   else if(method==='POST'&&p==='git/commits'){assert.deepEqual(body.parents,[head]);out={sha:'commit-'+(++commits)};}
   else if(method==='PATCH'&&p.startsWith('git/refs/heads/')){assert.equal(body.force,false);if(conflict){status=422;out={message:'fixture conflict'};}else{const entry=tree.find(x=>x.path==='borrador.json');assert.ok(entry);draft=JSON.parse(entry.content);draftSha='draft-'+commits;head=body.sha;if(failReload)reloadFailed=true;out={object:{sha:head}};}}
   else{throw Error('Unexpected API route '+method+' '+p);}
   logs.push(method+' '+p);return r.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(out)});
  }
  if(url.origin===r2){
   assert.equal(r2Mode,true);
   const method=req.method(),p=url.pathname;
   if(method==='OPTIONS')return r.fulfill({status:204,headers:cors});
   if(p.startsWith('/imagenes/'))return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9XcAAAAASUVORK5CYII=','base64')});
   assert.equal(req.headers().authorization,'Bearer fixture-only');
   let out,status=200;
   if(p==='/api/carga'&&method==='POST'){
    assert.equal(req.headers()['content-type'],'image/webp');
    if(r2InterruptAfter!==null&&r2Writes===r2InterruptAfter){r2InterruptAfter=null;return r.abort('failed');}
    const op=url.searchParams.get('op'),bytes=req.postDataBuffer();if(op!==null)assert.match(op,/^[a-f0-9]{64}$/);
    if(op&&r2Operations.has(op)){const previous=r2Operations.get(op);assert.deepEqual(bytes,previous.bytes);out={ok:true,key:previous.key,reutilizada:true};status=201;}
    else if(r2Blocked){status=507;out={ok:false};}
    else{const key='qc/00000000-0000-4000-8000-'+String(++r2Writes).padStart(12,'0')+'.webp';r2Keys.add(key);assert.ok(bytes.length>=12);if(op)r2Operations.set(op,{key,bytes});if(r2LoseAckAt===r2Writes){r2LoseAckAt=null;assert.ok(op);return r.abort('failed');}out={ok:true,key};status=201;}
   }else if(p==='/api/vista'&&method==='POST'){
    out={};for(const k of req.postDataJSON()){assert.ok(r2Keys.has(k));out[k]=r2+'/imagenes/'+k+'?exp=9999999999&sig='+'a'.repeat(64);}
   }else if(p==='/api/confirmar'&&method==='POST'){
    const body=req.postDataJSON();assert.equal(body.head,head);
    if(conflict){status=409;out={ok:false};}
    else{const entry=tree.find(x=>x.path==='borrador.json');assert.ok(entry);draft=JSON.parse(entry.content);for(const a of Object.values(draft)){if(a?.image?.startsWith(r2))assert.ok(r2Keys.has(a.image.slice((r2+'/imagenes/').length)));}
    draftSha='draft-'+commits;head=body.commit;if(failReload)reloadFailed=true;out={ok:true,sha:head};}
   }else throw Error('Unexpected Worker mock route '+method+' '+p);
   logs.push(method+' R2 '+p);return r.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(out)});
  }
  if(url.origin===official||url.origin==='https://preview.invalid'){
   const rel=decodeURIComponent(url.pathname).replace(/^\//,'')||'index.html';
   const f=path.resolve(root,rel);
   if(f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()){const ext=path.extname(f),types={'.css':'text/css','.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.wasm':'application/wasm','.json':'application/json'};if(rel==='admin.html'){const html=fs.readFileSync(f,'utf8').replace(/const QC_R2=(?:false|true),/,'const QC_R2='+r2Mode+',');return r.fulfill({body:html,contentType:'text/html'});}return r.fulfill({path:f,contentType:types[ext]||'application/octet-stream'});}
   return r.fulfill({status:404,body:'fixture not found'});
  }
  return r.abort('blockedbyclient');
 });
 const page=await ctx.newPage();page.on('dialog',d=>d.accept());
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('https://preview.invalid/admin.html');await page.locator('#token').fill('fixture-only');await page.locator('#connect').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('sin conexión'));assert.equal(logs.length,0);
 await page.goto(official+'/admin.html');await page.locator('#rememberToken').check();await page.locator('#token').fill('fixture-only');await page.locator('#connect').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Sesión recordada'));
 await page.reload();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Sesión recordada'));assert.equal(await page.locator('#token').inputValue(),'');
 const second=await ctx.newPage();second.on('dialog',d=>d.accept());await second.goto(official+'/admin.html');await second.waitForFunction(()=>document.querySelector('#status').textContent.includes('Sesión recordada'));
 assert.equal(await second.evaluate(()=>Object.values(localStorage).some(s=>s.includes('fixture-only'))),false);
 await second.locator('#forgetToken').click();await second.waitForFunction(()=>document.querySelector('#edition').disabled);assert.equal(await second.evaluate(()=>window.qcSessionVault.read()),'');await second.close();
 await page.reload();await page.waitForFunction(()=>document.readyState==='complete');assert.equal(await page.locator('#edition').isDisabled(),true);
 await page.locator('#token').fill('fixture-only');await page.locator('#connect').click();await page.waitForFunction(()=>!document.querySelector('#edition').disabled);
 console.log('OK: sesión cifrada local, recarga, nueva pestaña, desconexión y eliminación de credencial');
 await page.locator('#smartOpen').click();assert.equal(await page.locator('#smartDialog').isVisible(),false);
 assert.equal(await page.locator('#smartNotice').isVisible(),true);assert.match(await page.locator('#smartNotice').innerText(),/Estás en Edición publicada/);
 await page.locator('#edition').selectOption('borrador.json');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Editando borrador'));
 const makePng=async(w,h)=>Buffer.from(await page.evaluate(([w,h])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#10549a';x.fillRect(0,0,w,h);return c.toDataURL('image/png').split(',')[1];},[w,h]),'base64');
 const h=await makePng(240,100),v=await makePng(100,240);
 assert.deepEqual(await page.evaluate(()=>qcContacts.normalize({facebook:'https://www.facebook.com/Comercio.QC',whatsapp:'+54 9 11 5555 0000',instagram:'@comercio'})),{facebook:'Comercio.QC',whatsapp:'5491155550000',instagram:'comercio'});
 assert.equal(await page.evaluate(()=>{try{qcContacts.normalize({facebook:'https://evil.example/a'});return false}catch{return true}}),true);
 const reader=await ctx.newPage();await reader.route('**/anuncios.json',r=>r.fulfill({json:{_pages:1,_layouts:{1:1},1:{name:'Prueba',image:'anuncios/social.png',contacts:{facebook:'Comercio.QC',whatsapp:'5491155550000',instagram:'comercio'}}}}));await reader.route('**/borrador.json',r=>r.fulfill({json:{}}));await reader.route('**/anuncios/social.png',r=>r.fulfill({contentType:'image/png',body:v}));await reader.goto(official+'/index.html');await reader.locator('#sheet .qc-contact-icons a').first().waitFor();await reader.waitForFunction(()=>document.querySelector('#sheet .ad img')?.naturalWidth>0);const loc=await reader.locator('#sheet .qc-contact-icons a').evaluateAll(els=>els.map(a=>({href:a.href,rect:a.getBoundingClientRect().toJSON()})));assert.deepEqual(loc.map(x=>x.href),['https://www.facebook.com/Comercio.QC','https://wa.me/5491155550000','https://www.instagram.com/comercio/']);const rect=await reader.locator('#sheet .ad').boundingBox();for(const x of loc){assert.ok(x.rect.bottom<=rect.y+rect.height+1);assert.ok(x.rect.top>=rect.y);assert.ok(x.rect.left>=rect.x)}await reader.locator('#sheet .ad img').click({position:{x:20,y:20}});await reader.locator('#zoom .qc-contact-icons a').first().waitFor();assert.equal(await reader.locator('#zoom .qc-contact-icons a').count(),3);await reader.close();
 console.log('OK: Facebook, WhatsApp e Instagram dentro de imagen, sin franja externa, incluidos en ampliación y enlaces validados');
 const file=(name,buffer)=>({name,mimeType:'image/png',buffer});
 if(testPortal){
  portalImage=v;
  const merchant=await ctx.newPage();
  await merchant.goto(official+'/anunciantes.html');
  await merchant.locator('#person').fill('Persona ficticia');
  await merchant.locator('#business').fill('Comercio ficticio');
  await merchant.locator('#phone').fill('1155550000');await merchant.locator('#socialFacebook').fill('Comercio.QC');await merchant.locator('#socialWhatsApp').fill('5491144440000');await merchant.locator('#socialInstagram').fill('comercio');
  await merchant.locator('#edition').fill('2027-01');
  await merchant.locator('#format').selectOption('full');
  await merchant.locator('#ad').setInputFiles(file('publicidad.png',v));
  await merchant.locator('#receipt').setInputFiles(file('comprobante.png',h));
  await merchant.locator('#consent').check();
  await merchant.waitForTimeout(250);
  assert.equal(portalSubmission,null,'Selecting receipt and consent must not send');
  await merchant.locator('#business').press('Enter');
  await merchant.evaluate(()=>{document.querySelector('#request').requestSubmit();document.querySelector('#send').click()});
  await merchant.waitForTimeout(250);
  assert.equal(portalSubmission,null,'Implicit submission and synthetic click must not send');
  await merchant.locator('#receipt').setInputFiles(file('comprobante-revisado.png',h));
  await merchant.waitForTimeout(200);
  assert.equal(portalSubmission,null,'Replacing receipt must not send');
  assert.equal(await merchant.locator('#send').getAttribute('type'),'button');
  await merchant.locator('#send').click();
  await merchant.waitForFunction(()=>document.querySelector('#status').textContent.includes('Solicitud recibida'));
  assert.equal(portalSubmission.business,'Comercio ficticio');assert.deepEqual(portalSubmission.contacts,{facebook:'Comercio.QC',whatsapp:'5491144440000',instagram:'comercio'});assert.equal(portalSubmission.payment,'receipt');assert.equal(portalSubmission.consent,true);assert.equal(portalSubmission.ad.type,'image/png');assert.equal(portalSubmission.receipt.type,'image/png');
  console.log('OK: comprobante seleccionado y reemplazado, Enter y submit implícito no envían; solo el clic explícito envía');
  await merchant.close();
  const previous=JSON.stringify(draft),previousCommits=commits;
  await page.locator('#qaLoad').click();await page.waitForFunction(()=>document.querySelector('#qaList').textContent.includes('Comercio ficticio'));
  await page.getByRole('button',{name:'Ver publicidad',exact:true}).click();
  const viewer=page.getByRole('region',{name:'Publicidad privada'});
  await viewer.waitFor();
  await page.waitForFunction(()=>document.querySelector('.qcPrivateAttachment img')?.naturalWidth>0);
  assert.ok((await viewer.boundingBox()).height>180);
  assert.equal(await viewer.locator('img').evaluate(e=>e.src.startsWith('data:image/png;base64,')),true);
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.equal(await page.getByRole('link',{name:'Descargar archivo original'}).count(),1);
  await viewer.getByRole('button',{name:'Cerrar',exact:true}).click();
  assert.equal(await page.locator('.qcPrivateAttachment').count(),0);
  await page.evaluate(()=>{window.nativeTokenEnabled=true});
  await page.getByRole('button',{name:'Ver comprobante privado',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.qcPrivateAttachment img')?.naturalWidth>0);
  assert.equal(await page.getByRole('link',{name:'Descargar archivo original'}).count(),0);
  assert.match(await page.getByRole('region',{name:'Comprobante privado'}).innerText(),/descarga directa en la app requiere una actualización/);
  await page.getByRole('button',{name:'Cerrar',exact:true}).click();
  await page.evaluate(()=>{window.nativeTokenEnabled=false});
  portalItem.receiptType='application/pdf';
  await page.getByRole('button',{name:'Ver comprobante privado',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.qcPrivateAttachment')?.textContent.includes('Página 1 de 2'));
  await page.getByRole('button',{name:'Siguiente',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.qcPrivateAttachment')?.textContent.includes('Página 2 de 2'));
  await page.getByRole('button',{name:'Cerrar',exact:true}).click();portalItem.receiptType='image/png';
  console.log('OK: visor integrado de altura visible, imagen data URL, descarga navegador y PDF de dos páginas sin diálogo modal');
  assert.equal(await page.getByRole('button',{name:'Reintentar guardar en PUBLICIDADES'}).count(),0);
  await page.evaluate(()=>{window.qcNativeExportEnabled=true;window.fixturePrompt=window.prompt;window.prompt=(type,data)=>{if(type!=='QC_EXPORT_AD')throw Error('Unexpected bridge');const v=JSON.parse(data);window.fixtureExport=v;queueMicrotask(()=>window.qcFolderExportResult(v.request,true,''));return 'ACCEPTED'}});
  await page.locator('#qaList select').nth(0).selectOption('paid');
  await page.locator('#qaList select').nth(1).selectOption('approved');
  await page.getByRole('button',{name:'Guardar revisión'}).click();
  await page.waitForFunction(()=>document.querySelector('#qaStatus').textContent.includes('enlaces guardados en PUBLICIDADES'));
  const exported=await page.evaluate(()=>window.fixtureExport);assert.equal(exported.id,portalItem.id);assert.deepEqual(exported.contacts,portalItem.contacts);assert.ok(!('phone' in exported)&&!('person' in exported));
  assert.equal(JSON.stringify(draft),previous);assert.equal(commits,previousCommits);
  const name='QC_PUBLICIDAD_'+portalItem.id+'.png',hash=require('node:crypto').createHash('sha256').update(v).digest('hex');
  await page.evaluate(({name,id,hash})=>{window.qcNativeFolderEnabled=true;window.qcNativeFolderReady();window.qcFolderSetMetadata({[name]:{id,sha256:hash}})},{name,id:portalItem.id,hash});
  const folderPromise=page.waitForEvent('filechooser');await page.locator('#folderOpen').click();const folder=await folderPromise;await folder.setFiles([file(name,v),file('folder-horizontal-1.png',h),file('folder-horizontal-2.png',h)]);
  await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled&&document.querySelector('#smartCount').textContent.startsWith('3 de'));
  assert.deepEqual(await page.evaluate(()=>smartItems.find(x=>x.requestId).contacts),portalItem.contacts);
  assert.deepEqual((await page.evaluate(()=>smartPlan.map(p=>p.layout))).sort(),[1,2]);
  assert.equal(JSON.stringify(draft),previous);assert.equal(commits,previousCommits);
  await page.locator('#smartClose').click();await page.evaluate(()=>{window.qcNativeFolderEnabled=false;window.qcNativeFolderReady();window.qcFolderSetMetadata({});window.prompt=window.fixturePrompt;delete window.fixturePrompt});
  console.log('OK: formulario, aprobación, exportación automática a carpeta simulada, asociación por ID y SHA-256, carga masiva y distribución sin publicación');
 }

 assert.equal(await page.locator('#batch,#multi,#queue').count(),0);assert.equal(await page.getByText('Cargar varias imágenes (hasta 30)',{exact:true}).count(),0);console.log('OK: obsolete 30-image upload removed');
 assert.equal(await page.locator('#manualDetails').evaluate(e=>e.open),false);assert.equal(await page.locator('#pages').isVisible(),false);
 const chooserPromise=page.waitForEvent('filechooser');await page.locator('#smartOpen').click();const directChooser=await chooserPromise;assert.equal(directChooser.isMultiple(),true);
 assert.equal(await page.locator('#smartDialog').isVisible(),true);assert.equal(await page.locator('#smartHeading').isVisible(),true);assert.equal(await page.locator('#edition').isVisible(),false);assert.equal(await page.locator('#smartClose').isVisible(),true);
 await page.evaluate(()=>{window.fixtureDecode=window.createImageBitmap;window.createImageBitmap=()=>Promise.reject(Error('fixture Android decoder unavailable'))});
 await directChooser.setFiles([file('h1.png',h),file('h2.png',h)]);
 await page.waitForFunction(()=>document.querySelector('#smartCount').textContent==='2 de 500 imágenes seleccionadas'&&!document.querySelector('#smartAddMore').disabled);
 const morePromise=page.waitForEvent('filechooser');await page.locator('#smartAddMore').click();const moreChooser=await morePromise;await moreChooser.setFiles([file('v1.png',v)]);
 await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
 assert.match(await page.locator('#smartStatus').innerText(),/3 imágenes.*2 horizontales.*1 verticales.*2 páginas/);
 assert.equal(await page.locator('#smartFiles').evaluate(e=>e.files.length),1);assert.match(await page.locator('#smartCount').innerText(),/3 de 500/);assert.equal(await page.locator('#smartPreview img').count(),3);console.log('OK: inline mobile panel, image decoder fallback, retained file selection');
 await page.locator('#smartFiles').setInputFiles([{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('invalid')}]);await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Se conservaron 3 imágenes anteriores'));assert.match(await page.locator('#smartCount').innerText(),/3 de 500/);assert.equal(await page.locator('#smartPreview img').count(),3);console.log('OK: direct chooser, accumulated batches, rollback invalid batch, folded manual tools');
 await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 3 imágenes'),{},{timeout:30000});
 assert.equal(draft[1].name,'Existing');assert.equal(draft[7].name,'Keep');assert.equal(Object.keys(draft).filter(k=>/^\d+$/.test(k)).length,5);assert.deepEqual(current,{_pages:2,_layouts:{1:1}});
 await page.locator('#smartClose').click();
 assert.equal(await page.locator('#smartDialog').isVisible(),false);assert.equal(await page.locator('#edition').isVisible(),true);await page.evaluate(()=>{window.createImageBitmap=window.fixtureDecode;delete window.fixtureDecode});
 await page.locator('#articleOpen').click();await page.locator('#articleStart').fill('7');
 await page.locator('#smartFiles').setInputFiles([{name:'report.pdf',mimeType:'application/pdf',buffer:fixturePdf()},file('extra.png',v)]);
 await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled,{},{timeout:60000});
 assert.match(await page.locator('#smartStatus').innerText(),/páginas 7 a 9/);
 await page.locator('#articleTitle').fill('Fixture report');await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 3 imágenes'),{},{timeout:30000});
 assert.equal(Object.values(draft._articles)[0].count,3);assert.equal(draft._layouts[7],1);assert.equal(draft._layouts[9],1);
 await page.locator('#smartClose').click();
 await page.locator('#smartOpen').click();await page.locator('#smartFiles').setInputFiles([file('conflict.png',v)]);await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
 const old=JSON.stringify(draft);conflict=true;await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('No se confirmó la carga'));assert.equal(JSON.stringify(draft),old);
 conflict=false;
 await page.locator('#smartClose').click();
 await page.locator('#partialSelect').selectOption('2:2');
 await page.locator('#partialFill').click();
 await page.locator('#smartFiles').setInputFiles([file('fill-bottom.png',h)]);
 await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
 await page.locator('#smartSave').click();
 await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 1 imágenes'),{},{timeout:30000});
 assert.equal(draft[7].name,'Keep');assert.equal(draft[8].name,'fill-bottom');
 await page.locator('#smartClose').click();
 await page.locator('#emptyPageSelect').selectOption('5');
 await page.locator('#emptyFill').click();
 await page.locator('#smartFiles').setInputFiles([file('full-page.png',v)]);
 await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
 await page.locator('#smartSave').click();
 await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 1 imágenes'),{},{timeout:30000});
 assert.equal(draft._layouts[5],1);assert.equal(draft[25].name,'full-page');
 await page.locator('#smartClose').click();
 const beforeSchedule=commits;
 await page.locator('#publishDate').fill('2099-12-01');
 await page.locator('#scheduleEdition').click();
 assert.match(await page.locator('#status').innerText(),/páginas vacías/);
 assert.equal(commits,beforeSchedule);assert.equal(draft._publishAt,undefined);
 await page.locator('#smartOpen').click();
 await page.locator('#smartFiles').setInputFiles([{name:'wrong.pdf',mimeType:'application/pdf',buffer:fixturePdf()}]);
 await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('No se agregó esta tanda'));
 assert.equal(await page.locator('#smartSave').isDisabled(),true);assert.equal(commits,beforeSchedule);
 await page.locator('#smartClose').click();
 failReload=true;
 await page.locator('#smartOpen').click();await page.locator('#smartFiles').setInputFiles([file('saved-once.png',v)]);await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('El borrador se guardó, pero no se pudo recargar'));
 assert.equal(commits,beforeSchedule+1);assert.equal(Object.values(draft).filter(x=>x?.name==='saved-once').length,1);assert.equal(await page.locator('#smartSave').isDisabled(),true);
 await page.locator('#smartClose').click();await page.locator('#smartOpen').click();assert.equal(await page.locator('#smartDialog').isVisible(),false);
 reloadFailed=false;failReload=false;await page.locator('#token').fill('fixture-only');await page.locator('#connect').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Conectado'));
 console.log('OK: committed once, refresh failure requires reconnect');
 await page.locator('#edition').selectOption('borrador.json');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Editando borrador'));
 await page.locator('#manualDetails > summary').click();assert.equal(await page.locator('#pages').isVisible(),true);
 await page.locator('#page').selectOption('6');await page.locator('#name').fill('Manual fixture');await page.locator('#photo').setInputFiles(file('manual.png',v));
 await page.locator('#publish').click();await page.waitForFunction(()=>document.querySelector('main > section').inert===true);assert.equal(await page.locator('#edition').evaluate(e=>e.closest('section').inert),true);
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Publicidad guardada en borrador'));
 assert.equal(draft[31].name,'Manual fixture');assert.equal(await page.locator('#edition').evaluate(e=>e.closest('section').inert),false);assert.deepEqual(current,{_pages:2,_layouts:{1:1}});
 console.log('OK: manual upload locks navigation and preserves active edition');
 await page.locator('#reserveNumbers').fill('12, 13-14');await page.locator('#reserveSave').click();
 await page.waitForFunction(()=>document.querySelector('#reserveStatus').textContent.includes('Reservas guardadas'));
 assert.deepEqual(draft._reservedPages,[12,13,14]);assert.ok(draft._pages>=14);
 const beforeBlocked=commits;await page.locator('#reserveNumbers').fill('2, 15');await page.locator('#reserveSave').click();
 await page.waitForFunction(()=>document.querySelector('#reserveStatus').textContent.includes('ya tienen contenido'));
 assert.equal(commits,beforeBlocked);assert.deepEqual(draft._reservedPages,[12,13,14]);
 await page.getByRole('button',{name:'Liberar página 14',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#reserveStatus').textContent.includes('Reserva liberada'));
 assert.deepEqual(draft._reservedPages,[12,13]);
 const reservedPlan=await page.evaluate(()=>allocatePages({_pages:5,_reservedPages:[2,3]},Array.from({length:4},()=>({layout:1,items:[{}]}))).map(p=>p.page));
 assert.deepEqual(reservedPlan,[1,4,5,6]);
 await page.locator('#emptyPageSelect').selectOption('12');await page.locator('#emptyFill').click();await page.locator('#smartFiles').setInputFiles([file('reserved-fill.png',v)]);
 await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 1 imágenes'));
 assert.equal(draft[67].name,'reserved-fill');assert.deepEqual(draft._reservedPages,[13]);await page.locator('#smartClose').click();
 await page.locator('#quickDeletePage').selectOption('12');await page.locator('#quickDelete').click();
 await page.waitForFunction(()=>document.querySelector('#quickDeleteStatus').textContent.includes('Página 12 eliminada'));
 assert.ok(!Object.values(draft).some(x=>x?.name==='reserved-fill'));assert.equal(draft[7].name,'Keep');assert.deepEqual(draft._reservedPages,[12]);assert.deepEqual(current,{_pages:2,_layouts:{1:1}});
 console.log('OK: reserve multiple pages, skip reservations, reject occupied pages, release, fill and delete one page safely');
 assert.equal(await page.locator('#folderOpen').isVisible(),false);
 await page.evaluate(()=>{window.qcNativeFolderEnabled=true;window.qcNativeFolderReady()});
 assert.equal(await page.locator('#folderOpen').isVisible(),true);
 const folderChoice=page.waitForEvent('filechooser');await page.locator('#folderOpen').click();const folder=await folderChoice;
 assert.equal(folder.isMultiple(),true);assert.equal(await page.locator('#smartFolderFiles').getAttribute('accept'),'application/x-qc-publicidades,image/jpeg,image/png,image/webp');
 const beforeFolder=commits;await folder.setFiles(Array.from({length:32},(_,i)=>file('folder-'+i+'.png',i%2?h:v)));
 await page.waitForFunction(()=>document.querySelector('#smartCount').textContent==='32 de 500 imágenes seleccionadas'&&!document.querySelector('#smartSave').disabled);
 assert.equal(await page.locator('#smartPreview img').count(),32);assert.equal(commits,beforeFolder);
 assert.equal(await page.evaluate(()=>smartPlan.some(p=>reservedPages(manifest).includes(p.page))),false);
 await page.locator('#smartClose').click();assert.equal(commits,beforeFolder);
 console.log('OK: native-capability folder chooser, 32 file preview, reservations retained, no write before confirmation');
 const allPromise=page.waitForEvent('filechooser');await page.locator('#folderOpen').click();const all=await allPromise;
 await all.setFiles(Array.from({length:500},(_,i)=>file('large-fixture-'+i+'.png',i<300?h:v)));
 await page.waitForFunction(()=>document.querySelector('#smartCount').textContent==='500 de 500 imágenes seleccionadas'&&!document.querySelector('#smartSave').disabled,{},{timeout:60000});
 assert.equal(await page.locator('#smartPreview img').count(),500);assert.equal(await page.locator('#smartAddMore').isVisible(),false);
 assert.equal(await page.evaluate(()=>smartPlan.some(p=>reservedPages(manifest).includes(p.page))),false);
 assert.equal(commits,beforeFolder);await page.locator('#smartClose').click();assert.equal(commits,beforeFolder);
 console.log('OK: 500 small fixture images, preview, reservation protection and no premature commit');



 if(r2Mode){
  assert.ok(r2Writes>0);assert.ok(logs.some(s=>s==='POST R2 /api/confirmar'));assert.ok(!logs.some(s=>s.startsWith('PUT contents/anuncios/')||s==='POST git/blobs'||s.startsWith('PATCH git/refs/heads/')));
  const ref=Object.values(draft).find(x=>x?.image?.startsWith(r2))?.image;assert.ok(ref);
  assert.equal(await page.evaluate(s=>qcR2Ref(s),ref),true);
  const signed=await page.evaluate(async s=>(await qcVista([s])).get(s),ref);assert.ok(signed.startsWith(ref+'?exp='));
  const before=JSON.stringify(draft),beforeCommits=commits,beforeWrites=r2Writes;
  r2Blocked=true;await page.locator('#smartOpen').click();await page.locator('#smartFiles').setInputFiles([file('quota-blocked.png',v)]);await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('9 GB'));assert.equal(JSON.stringify(draft),before);assert.equal(commits,beforeCommits);assert.equal(r2Writes,beforeWrites);r2Blocked=false;
  await page.locator('#smartClose').click();
  console.log('OK: R2 mock upload, signed draft preview, atomic confirmation, 9 GB rejection without GitHub fallback');
  const recoveryBefore=JSON.stringify(draft),recoveryWrites=r2Writes;
  r2InterruptAfter=r2Writes+1;
  await page.locator('#smartOpen').click();
  await page.locator('#smartFiles').setInputFiles([file('recovery-one.png',h),file('recovery-two.png',h)]);
  await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
  await page.locator('#smartSave').click();
  await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Etapa: subir imagen 2 de 2'),{},{timeout:30000});
  assert.equal(JSON.stringify(draft),recoveryBefore);assert.equal(r2Writes,recoveryWrites+1);
  assert.match(await page.locator('#smartStatus').innerText(),/Imágenes confirmadas: 1 de 2/);
  await page.locator('#smartSave').click();
  await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 2 imágenes'),{},{timeout:30000});
  assert.equal(r2Writes,recoveryWrites+2);
  assert.equal(Object.values(draft).filter(x=>x?.name==='recovery-one'||x?.name==='recovery-two').length,2);
  await page.locator('#smartClose').click();
  console.log('OK: interruption on second upload, confirmed image reused on retry, atomic draft');
  // Simulate closing and reopening the selection, then reselect exactly the same files.
  const reopenBefore=JSON.stringify(draft),reopenWrites=r2Writes;
  r2InterruptAfter=r2Writes+1;
  const recoveryFiles=[file('reopen-one.png',h),file('reopen-two.png',h)];
  await page.locator('#smartOpen').click();await page.locator('#smartFiles').setInputFiles(recoveryFiles);
  await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
  await page.locator('#smartSave').click();
  await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Etapa: subir imagen 2 de 2'),{},{timeout:30000});
  assert.equal(JSON.stringify(draft),reopenBefore);assert.equal(r2Writes,reopenWrites+1);
  assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem(qcRecoveryKey)).refs));
  await page.locator('#smartClose').click();await page.locator('#smartOpen').click();
  await page.locator('#smartFiles').setInputFiles(recoveryFiles);
  await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
  await page.locator('#smartSave').click();
  await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 2 imágenes'),{},{timeout:60000});
  assert.equal(r2Writes,reopenWrites+2);
  assert.equal(Object.values(draft).filter(x=>x?.name==='reopen-one'||x?.name==='reopen-two').length,2);
  assert.equal(await page.evaluate(()=>localStorage.getItem(qcRecoveryKey)),null);
  await page.locator('#smartClose').click();
  console.log('OK: closed selection, reselected same files, verified checkpoint and recovered acknowledged upload');
  // A successful write whose HTTP acknowledgment was lost must reuse its operation id.
  const lostBefore=JSON.stringify(draft),lostWrites=r2Writes; r2LoseAckAt=r2Writes+2;
  const lostFiles=[file('lost-ack-one.png',h),file('lost-ack-two.png',h)];
  await page.evaluate(()=>{window.qcOriginalRandom=Math.random;Math.random=()=>0.1;});
  await page.locator('#smartOpen').click();await page.locator('#smartFiles').setInputFiles(lostFiles);
  await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);
  await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Etapa: subir imagen 2 de 2'),{},{timeout:30000});
  assert.equal(JSON.stringify(draft),lostBefore);assert.equal(r2Writes,lostWrites+2);
  await page.locator('#smartClose').click();await page.evaluate(()=>{Math.random=()=>0.9;});await page.locator('#smartOpen').click();await page.locator('#smartFiles').setInputFiles(lostFiles);
  await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled);await page.locator('#smartSave').click();
  await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 2 imágenes'),{},{timeout:60000});
  assert.equal(r2Writes,lostWrites+2);assert.equal(Object.values(draft).filter(x=>x?.name==='lost-ack-one'||x?.name==='lost-ack-two').length,2);
  await page.evaluate(()=>{Math.random=window.qcOriginalRandom;delete window.qcOriginalRandom;});await page.locator('#smartClose').click();console.log('OK: lost upload acknowledgment after changed random distribution, stable operation id, no duplicate write in Worker simulation');

 }
 if(testPortal){
  const name='QC_PUBLICIDAD_'+portalItem.id+'.png',hash=require('node:crypto').createHash('sha256').update(v).digest('hex');
  await page.evaluate(({name,id,hash})=>window.qcFolderSetMetadata({[name]:{id,sha256:hash}}),{name,id:portalItem.id,hash:'0'.repeat(64)});
  const badChoice=page.waitForEvent('filechooser');await page.locator('#folderOpen').click();await (await badChoice).setFiles([file(name,v)]);
  await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('no coincide con su ficha'));assert.equal(await page.locator('#smartSave').isDisabled(),true);await page.locator('#smartClose').click();
  await page.evaluate(({name,id,hash})=>window.qcFolderSetMetadata({[name]:{id,sha256:hash}}),{name,id:portalItem.id,hash});
  const goodChoice=page.waitForEvent('filechooser');await page.locator('#folderOpen').click();await (await goodChoice).setFiles([file(name,v),file('qc-batch-one.png',h),file('qc-batch-two.png',h)]);
  await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled&&document.querySelector('#smartCount').textContent.startsWith('3 de'));
  await page.locator('#smartSave').click();await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 3 imágenes'),{},{timeout:30000});
  assert.equal(portalItem.included,true);const match=Object.entries(draft).find(([k,x])=>x?.requestId===portalItem.id);assert.ok(match);assert.deepEqual(match[1].contacts,portalItem.contacts);assert.equal(draft._layouts[Math.ceil(Number(match[0])/6)],1);
  await page.locator('#smartClose').click();const again=page.waitForEvent('filechooser');await page.locator('#folderOpen').click();await (await again).setFiles([file(name,v)]);await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('solicitudes no disponibles omitidos'));assert.equal(await page.locator('#smartSave').isDisabled(),true);await page.locator('#smartClose').click();
  console.log('OK: hash alterado rechazado; guardado masivo confirmado, contactos persistidos, marcado posterior y reimportación sin duplicados');
 }
 if(r2Mode){
  // Accelerate only the deliberate upload pause and compression in the simulated load test.
  // Actual selection, hashes, requests, progress, allocation and atomic commit remain exercised.
  await page.evaluate(()=>{
   window.qcTestOriginalCompress=compress;
   window.qcTestOriginalTimeout=window.setTimeout;
   compress=async()=>new Uint8Array([82,73,70,70,4,0,0,0,87,69,66,80]);
   window.setTimeout=(fn,ms,...args)=>window.qcTestOriginalTimeout(fn,ms===1250?0:ms,...args);
  });
  for(const count of [19,40,500]){
   const countBefore=Object.keys(draft).filter(k=>/^\d+$/.test(k)).length,writeBefore=r2Writes,commitBefore=commits,publicBefore=JSON.stringify(current);
   await page.locator('#smartOpen').click();
   await page.locator('#smartFiles').setInputFiles(Array.from({length:count},(_,i)=>file('load-'+count+'-'+i+'.png',i%2?h:v)));
   await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled,{},{timeout:60000});
   await page.locator('#smartSave').click();
   await page.waitForFunction(n=>document.querySelector('#smartStatus').textContent.includes('Guardadas '+n+' imágenes'),count,{timeout:120000});
   assert.equal(r2Writes,writeBefore+count);assert.equal(commits,commitBefore+1);
   assert.equal(Object.keys(draft).filter(k=>/^\d+$/.test(k)).length,countBefore+count);
   assert.equal(JSON.stringify(current),publicBefore);
   await page.locator('#smartClose').click();
   console.log('OK: '+count+' advertisements committed in isolated R2 simulation');
  }
  await page.evaluate(()=>{compress=window.qcTestOriginalCompress;window.setTimeout=window.qcTestOriginalTimeout;delete window.qcTestOriginalCompress;delete window.qcTestOriginalTimeout;});
 }
 // QC-014: real PDF conversion in ads, mixed formats, preserved allocation, skipped ZIP.
 const pdfBefore=JSON.stringify(draft),pubBefore=JSON.stringify(current),pdfCommits=commits;
 await page.locator('#smartOpen').click();
 assert.match(await page.locator('#smartFiles').getAttribute('accept'),/application\/pdf/);
 await page.locator('#smartFiles').setInputFiles([
  {name:'QC_PUBLICIDAD_pdf-vertical.pdf',mimeType:'application/pdf',buffer:fixturePdf('vertical')},
  {name:'QC_PUBLICIDAD_pdf-horizontal.pdf',mimeType:'application/pdf',buffer:fixturePdf('horizontal')},
  file('QC_PUBLICIDAD_pair.png',h),
  {name:'backup.zip',mimeType:'application/zip',buffer:Buffer.from('PK fixture')}
 ]);
 await page.waitForFunction(()=>!document.querySelector('#smartSave').disabled,{},{timeout:60000});
 assert.match(await page.locator('#smartStatus').innerText(),/1 ZIP omitidos/);
 assert.equal(await page.evaluate(()=>smartItems.length),3);
 assert.deepEqual(await page.evaluate(()=>smartItems.map(x=>[x.file.type,x.width>x.height])),[['image/webp',false],['image/webp',true],['image/png',true]]);
 assert.deepEqual(await page.evaluate(()=>smartPlan.map(x=>[x.layout,x.items.length]).sort((a,b)=>a[0]-b[0])),[[1,1],[2,2]]);
 await page.evaluate(async()=>{const item=smartItems[0],parts=JSON.parse(item.sourceKey);await importSmartFiles({files:[new File([new Uint8Array(parts[1])],parts[0],{type:'application/pdf',lastModified:parts[2]})]});});
 assert.equal(await page.evaluate(()=>smartItems.length),3);
 assert.match(await page.locator('#smartStatus').innerText(),/1 archivos repetidos/);
 assert.equal(JSON.stringify(draft),pdfBefore);assert.equal(commits,pdfCommits);
 await page.locator('#smartSave').click();
 await page.waitForFunction(()=>document.querySelector('#smartStatus').textContent.includes('Guardadas 3 imágenes'),{},{timeout:60000});
 assert.equal(commits,pdfCommits+1);assert.equal(JSON.stringify(current),pubBefore);
 for(const [name,layout] of [['QC_PUBLICIDAD_pdf-vertical',1],['QC_PUBLICIDAD_pdf-horizontal',2],['QC_PUBLICIDAD_pair',2]]){const entry=Object.entries(draft).find(([k,a])=>a?.name===name);assert.ok(entry,name);assert.equal(draft._layouts[Math.ceil(Number(entry[0])/6)],layout);}
 await page.locator('#smartClose').click();
 console.log('OK: QC-014 single-page PDF vertical/horizontal converted to WebP, mixed selection, ZIP and repeat skipped, draft saved only');
 assert.deepEqual(errors,[]);console.log('OK: browser image batch, mixed PDF, existing ads, preview-origin lock, atomic mock conflict');
 console.log('OK: fill partial, fill empty, schedule guard, reject multi-page PDF in ads mode');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
