const REPO="carlosalbertorecalde-sys/revista-quilmes-conectado";
const SHA=/^[a-f0-9]{40}$/;
export function parseGitRef(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length>1000000)throw Error("referencias-invalidas");
 let i=0,head=null,service=false,flushed=false;
 const decoder=new TextDecoder("utf-8",{fatal:true});
 while(i<bytes.length){
  if(i+4>bytes.length)throw Error("referencias-incompletas");
  const hex=decoder.decode(bytes.slice(i,i+4));i+=4;
  if(!/^[a-f0-9]{4}$/i.test(hex))throw Error("referencias-invalidas");
  const n=parseInt(hex,16);
  if(n===0){flushed=true;continue}
  if(n<4||i+n-4>bytes.length)throw Error("referencias-incompletas");
  const line=decoder.decode(bytes.slice(i,i+n-4));i+=n-4;flushed=false;
  if(line==="# service=git-upload-pack\n"){service=true;continue}
  const m=/^([a-f0-9]{40}) refs\/heads\/main(?:\0[^\n]*)?\n?$/.exec(line);
  if(m){if(head!==null)throw Error("referencias-duplicadas");head=m[1]}
 }
 if(!service||!flushed||!SHA.test(head||""))throw Error("referencias-incompletas");
 return head;
}
export async function leerHead(fetcher){
 const headers={Accept:"application/json","User-Agent":"Quilmes-Conectado","Cache-Control":"no-cache"};
 let r;
 try{r=await fetcher("https://api.github.com/repos/"+REPO+"/git/ref/heads/main",{headers,redirect:"manual"})}catch{throw Error("github-red")}
 if(r.ok){const sha=(await r.json()).object?.sha;if(!SHA.test(sha||""))throw Error("github-sha");return sha}
 if(![403,429].includes(r.status))throw Error("github-http-"+r.status);
 const alt=await fetcher("https://github.com/"+REPO+".git/info/refs?service=git-upload-pack",{headers:{"Accept":"application/x-git-upload-pack-advertisement","User-Agent":"Quilmes-Conectado","Cache-Control":"no-cache","Git-Protocol":"version=0"},redirect:"manual"});
 if(!alt.ok)throw Error("git-refs-http-"+alt.status);
 if(!(alt.headers.get("content-type")||"").startsWith("application/x-git-upload-pack-advertisement"))throw Error("git-refs-tipo");
 const declared=alt.headers.get("content-length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>1000000))throw Error("git-refs-tamano");
 return parseGitRef(new Uint8Array(await alt.arrayBuffer()));
}
export async function leerManifiestosGit(fetcher){
 const head=await leerHead(fetcher);
 const manifests=await Promise.all(["anuncios.json","borrador.json"].map(async name=>{
  const r=await fetcher("https://raw.githubusercontent.com/"+REPO+"/"+head+"/"+name,{headers:{Accept:"application/json","User-Agent":"Quilmes-Conectado"},redirect:"manual"});
  if(!r.ok)throw Error("git-manifiesto-http-"+r.status);
  return r.json();
 }));
 return {head,manifests};
}
