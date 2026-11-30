export function claveValida(k){return typeof k==="string"&&/^qc\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/.test(k)}

export async function propietario(request,fetcher=(url,init)=>globalThis.fetch(url,init)){
 const auth=request.headers.get("Authorization")||"";
 if(!/^Bearer [A-Za-z0-9_]{20,255}$/.test(auth))return false;
 const r=await fetcher("https://api.github.com/user",{headers:{Authorization:auth,Accept:"application/vnd.github+json","User-Agent":"Quilmes-Conectado","X-GitHub-Api-Version":"2022-11-28"},redirect:"manual"});
 if(!r.ok)return false;
 const u=await r.json();return u.id===351245470&&u.login==="carlosalbertorecalde-sys";
}

export function publicada(ms,key,now){
 if(!claveValida(key))return false;
 if(!Array.isArray(ms)||ms.length!==2||!Number.isFinite(now))throw Error("Ediciones inválidas");
 for(const m of ms)if(!m||!Number.isInteger(m._pages)||m._pages<1||m._pages>10000||!m._layouts||typeof m._layouts!=="object"||Array.isArray(m._layouts)||(m._publishAt!==undefined&&!Number.isFinite(Date.parse(m._publishAt))))throw Error("Edición inválida");
 const m=ms.filter(m=>m._publishAt&&Date.parse(m._publishAt)<=now).sort((a,b)=>Date.parse(b._publishAt)-Date.parse(a._publishAt))[0]||ms[0];
 return Object.entries(m).some(([n,a])=>/^[1-9]\d*$/.test(n)&&Number(n)<=m._pages*6&&((Number(n)-1)%6)+1<=Math.max(1,Math.min(6,Number(m._layouts[Math.ceil(Number(n)/6)])||2))&&a?.image==="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/imagenes/"+key);
}

export async function cuerpoLimitado(request,max){
 const length=request.headers.get("Content-Length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw Error("Solicitud demasiado grande");
 if(!request.body)throw Error("Solicitud vacía");
 const reader=request.body.getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error("Solicitud demasiado grande")}chunks.push(value)}}finally{reader.releaseLock()}
 const data=new Uint8Array(n);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength}return data;
}

export async function firma(secret,key,exp){
 if(typeof secret!=="string"||secret.length<32||!claveValida(key)||!Number.isSafeInteger(exp))throw Error("Vista previa no configurada");
 const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const b=await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(key+"\n"+exp));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
}

export async function verificarFirma(secret,key,expRaw,sig,now){
 if(!/^\d{1,12}$/.test(expRaw||"")||!/^[a-f0-9]{64}$/.test(sig||""))return false;
 const exp=Number(expRaw),seconds=Math.floor(now/1000);if(exp<seconds||exp>seconds+900)return false;
 const expected=await firma(secret,key,exp);let diff=0;for(let j=0;j<64;j++)diff|=expected.charCodeAt(j)^sig.charCodeAt(j);return diff===0;
}