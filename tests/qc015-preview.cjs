const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
const s=fs.readFileSync('admin.html','utf8');
const fragment=s.slice(s.indexOf('async function compress('),s.indexOf('async function saveManifest'));
const helper=s.slice(s.indexOf('let qcPreviewObserver='),s.indexOf('function smartRender(){'));
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});try{
const p=await browser.newPage({viewport:{width:390,height:844}});
await p.route('**/*',r=>r.abort());
const results=await p.evaluate(async ({fragment,helper})=>{
 const run=new Function(fragment+'\n'+helper+'\n'+
 'async function decodeLocalImage(f){return createImageBitmap(f)};return {qcObserveAdPreview,qcResetAdPreviews,compress}');
 const api=run(),out=[];
 for(const [layout,w,h] of [[1,500,700],[2,800,400],[2,800,600],[1,600,600]]){
 const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.fillStyle='#2469a0';ctx.fillRect(0,0,w,h);ctx.fillStyle='#efb040';ctx.fillRect(w/4,h/4,w/2,h/2);
 const f=new File([await new Promise(r=>c.toBlob(r))],'ad.png',{type:'image/png'}),img=document.createElement('img');img.width=100;img.height=100;document.body.append(img);api.qcObserveAdPreview(img,{file:f,name:'ad'},layout);
 const deadline=Date.now()+10000;while(img.dataset.qcPreview==='pending'&&Date.now()<deadline)await new Promise(r=>setTimeout(r,30));
 const check=document.createElement('canvas');check.width=img.naturalWidth;check.height=img.naturalHeight;const cc=check.getContext('2d');cc.drawImage(img,0,0);const pixel=[...cc.getImageData(10,10,1,1).data];out.push({layout,width:img.naturalWidth,height:img.naturalHeight,status:img.dataset.qcPreview,pixel});img.remove();
 }return out;
},{fragment,helper});
for(const r of results){assert.equal(r.status,'ready');assert.equal(r.width,1080);assert.equal(r.height,r.layout===1?1920:960);assert(r.pixel.slice(0,3).some(x=>x<230))}
console.log(JSON.stringify(results));console.log('4 previews passed; network blocked');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
