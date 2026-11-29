export async function edicionesGit(fetcher=(url,init)=>globalThis.fetch(url,init)){
 const headers={Accept:"application/vnd.github+json","User-Agent":"Quilmes-Conectado","X-GitHub-Api-Version":"2022-11-28"};
 const r=await fetcher("https://api.github.com/repos/carlosalbertorecalde-sys/revista-quilmes-conectado/git/ref/heads/main",{headers,cache:"no-store",redirect:"error"});
 if(!r.ok)throw Error("GitHub no disponible");
 const head=(await r.json()).object?.sha;
 if(!/^[a-f0-9]{40}$/.test(head||""))throw Error("Versión GitHub inválida");
 const manifests=await Promise.all(["anuncios.json","borrador.json"].map(async name=>{
   const r=await fetcher("https://raw.githubusercontent.com/carlosalbertorecalde-sys/revista-quilmes-conectado/"+head+"/"+name,{cache:"no-store",redirect:"error"});
   if(!r.ok)throw Error("Edición no disponible");
   return r.json();
 }));
 return {head,manifests};
}

export async function inventarioObjetos(bucket){
 const objects=[],cursors=new Set();let cursor;
 for(let i=0;i<100;i++){
   const p=await bucket.list({limit:1000,...(cursor?{cursor}:{})});
   if(!Array.isArray(p.objects)||typeof p.truncated!=="boolean")throw Error("Inventario inválido");
   for(const o of p.objects){objects.push({key:o.key,size:o.size,uploaded:o.uploaded instanceof Date?o.uploaded.getTime():NaN});if(objects.length>30000)throw Error("Inventario demasiado grande; revisión suspendida")}
   if(!p.truncated)return objects;
   if(!p.cursor||cursors.has(p.cursor))throw Error("Paginación inválida");
   cursor=p.cursor;cursors.add(cursor);
 }
 throw Error("Inventario incompleto");
}

export function segundaRevision(previous,plan,now,head){
 if(!Number.isFinite(now)||!Array.isArray(plan?.candidatos)||!/^[a-f0-9]{40}$/.test(head))throw Error("Revisión inválida");
 if(previous&&(!Number.isFinite(previous.at)||previous.at>now||!previous.first||typeof previous.first!=="object"))throw Error("Revisión previa inválida");
 const first={},confirmados=[];
 for(const k of plan.candidatos){
  const old=previous?.first[k];
  const since=Number.isFinite(old)&&old<=now?old:now;
  first[k]=since;
  if(now-since>=86400000)confirmados.push(k);
 }
 return {at:now,head,first,confirmados,protegidos:plan.protegidos,soloInforme:true};
}
