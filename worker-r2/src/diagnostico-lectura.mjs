const git="https://api.github.com/repos/carlosalbertorecalde-sys/revista-quilmes-conectado";
const pages="https://revista-quilmes-conectado.pages.dev";
const raw="https://raw.githubusercontent.com/carlosalbertorecalde-sys/revista-quilmes-conectado";
export async function diagnosticoLectura(fetcher=(url,init)=>globalThis.fetch(url,init)){
 const results={};
 const headers={Accept:"application/json","User-Agent":"Quilmes-Conectado","Cache-Control":"no-cache"};
 const q=async(name,url,cache)=>{
  try{
   const r=await fetcher(url,{headers,redirect:"manual",...(cache?{cache:"no-store"}:{})});
   results[name]={status:r.status};
   if(!r.ok)return null;
   const j=await r.json();
   results[name].json=true;
   return j;
  }catch(e){results[name]={error:String(e?.name||"Error").slice(0,40),detalle:String(e?.message||"").slice(0,160)};return null}
 };
 const [head,headCache,publicada,borrador]=await Promise.all([
   q("github",git+"/git/ref/heads/main",false),
   q("githubSinCache",git+"/git/ref/heads/main",true),
   q("pagesPublicada",pages+"/anuncios.json?qc="+Date.now(),false),
   q("pagesBorrador",pages+"/borrador.json?qc="+Date.now(),false)
 ]);
 const sha=head?.object?.sha||headCache?.object?.sha;
 if(/^[a-f0-9]{40}$/.test(sha||"")){
  const [g1,g2]=await Promise.all([q("gitPublicada",raw+"/"+sha+"/anuncios.json",false),q("gitBorrador",raw+"/"+sha+"/borrador.json",false)]);
  const canon=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
  results.coinciden=Boolean(g1&&g2&&publicada&&borrador&&canon(g1)===canon(publicada)&&canon(g2)===canon(borrador));
 }else results.coinciden=false;
 return results;
}
