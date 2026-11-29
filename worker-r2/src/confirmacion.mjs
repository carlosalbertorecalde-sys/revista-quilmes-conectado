export function validarConfirmacion(x){
 if(!x||typeof x!=="object"||!["head","commit"].every(k=>/^[a-f0-9]{40}$/.test(x[k]||""))||x.head===x.commit)throw Error("Versiones GitHub inválidas");
 return {head:x.head,commit:x.commit};
}

export function validarPadre(commit,head){
 if(!Array.isArray(commit?.parents)||commit.parents.length!==1||commit.parents[0].sha!==head)throw Error("El cambio no deriva de la edición esperada");
}

export function referenciasR2(manifests){
 if(!Array.isArray(manifests)||manifests.length!==2)throw Error("Ediciones incompletas");
 const prefix="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev/imagenes/",keys=new Set();
 for(const m of manifests){
  if(!m||!Number.isInteger(m._pages)||m._pages<1||m._pages>10000||!m._layouts||typeof m._layouts!=="object"||Array.isArray(m._layouts))throw Error("Edición inválida");
  for(const [n,a] of Object.entries(m)){
   if(!/^\d+$/.test(n))continue;
   if(typeof a?.image!=="string")throw Error("Referencia inválida");
   if(a.image.startsWith(prefix)){
    const key=a.image.slice(prefix.length);
    if(!/^qc\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/.test(key))throw Error("Referencia R2 inválida");
    keys.add(key);
   }else if(!/^anuncios\/[A-Za-z0-9._-]+\.(webp|png|jpe?g)$/i.test(a.image))throw Error("Origen de imagen desconocido");
  }
 }
 return keys;
}

export async function confirmarEdicion(input,git,exists){
 const {head,commit}=validarConfirmacion(input);
 if(await git.head()!==head)throw Error("La edición cambió; reconectá");
 validarPadre(await git.commit(commit),head);
 const previous=referenciasR2(await git.manifests(head));
 const next=referenciasR2(await git.manifests(commit));
 for(const key of next)if(!previous.has(key)&&!await exists(key))throw Error("Una imagen nueva no está disponible; no se publicó");
 if(await git.head()!==head)throw Error("La edición cambió durante la comprobación");
 await git.advance(commit);
 return {ok:true,sha:commit};
}
export function clienteGit(auth,fetcher=(url,init)=>globalThis.fetch(url,init)){
 if(!/^Bearer [A-Za-z0-9_]{20,255}$/.test(auth||""))throw Error("Credencial inválida");
 const base="https://api.github.com/repos/carlosalbertorecalde-sys/revista-quilmes-conectado/";
 const sha=s=>{if(!/^[a-f0-9]{40}$/.test(s||""))throw Error("SHA inválido");return s};
 async function call(path,method="GET",body){
  const r=await fetcher(base+path,{method,headers:{Authorization:auth,Accept:"application/vnd.github+json","User-Agent":"Quilmes-Conectado","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"manual"});
  if(!r.ok)throw Error("GitHub rechazó el cambio o no está disponible");
  return r.json();
 }
 return {
  head:async()=>sha((await call("git/ref/heads/main")).object?.sha),
  commit:s=>call("git/commits/"+sha(s)),
  manifests:s=>Promise.all(["anuncios.json","borrador.json"].map(async name=>{
   const f=await call("contents/"+name+"?ref="+sha(s));
   if(f.encoding!=="base64"||typeof f.content!=="string")throw Error("Manifiesto inválido");
   const bytes=Uint8Array.from(atob(f.content.replace(/\s/g,"")),x=>x.charCodeAt(0));
   return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  })),
  advance:async s=>{const r=await call("git/refs/heads/main","PATCH",{sha:sha(s),force:false});if(r.object?.sha!==s)throw Error("Cambio no confirmado")}
 }
}
