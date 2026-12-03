// Authenticate only short-lived GitHub-issued tokens from the exact production monitoring workflow.
const ISS="https://token.actions.githubusercontent.com";
const AUD="quilmes-conectado-r2-monitor";
const REPO="carlosalbertorecalde-sys/revista-quilmes-conectado";
const WORKFLOW=REPO+"/.github/workflows/qc-alerta-almacenamiento.yml@refs/heads/main";
const enc=new TextEncoder();
function decode(s){
 if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error("Invalid encoding");
 return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),x=>x.charCodeAt(0));
}
function parse(s){return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(decode(s)))}
export async function autorizarGithub(request,fetcher=(url,init)=>globalThis.fetch(url,init),now=Date.now(),diagnostic=()=>{}){
 let stage='claims';
 try{
  const auth=request.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer ")||auth.length>12000)return false;
  const parts=auth.slice(7).split(".");if(parts.length!==3)return false;
  const [head,body,sig]=parts,h=parse(head),p=parse(body),t=Math.floor(now/1000);
  if(h.alg!=="RS256"||typeof h.kid!=="string"||h.kid.length<1||h.kid.length>128||h.crit!==undefined)return false;
  if(p.iss!==ISS||p.aud!==AUD||p.repository!==REPO||p.repository_id!=="1468116997"||p.ref!=="refs/heads/main"||p.workflow_ref!==WORKFLOW||!["schedule","workflow_dispatch","push"].includes(p.event_name))return false;
  if(p.job_workflow_ref!==undefined&&p.job_workflow_ref!==WORKFLOW)return false;
  if(![p.exp,p.nbf,p.iat].every(Number.isSafeInteger)||p.exp<=t||p.nbf>t+30||p.iat>t+30||p.iat<t-600||p.exp-p.iat>600||p.exp<=p.iat)return false;
  stage="keys-fetch";
  const res=await fetcher(ISS+"/.well-known/jwks",{redirect:"manual",headers:{Accept:"application/json","User-Agent":"Quilmes-Conectado-Monitor/1.0"}});
  if(!res.ok){diagnostic("keys-http");return false}
  stage="keys-parse";
  const jwks=await res.json(),matches=jwks.keys.filter(k=>k.kid===h.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig"));
  if(matches.length!==1){diagnostic("keys-match");return false}
  stage="key-import";
  const {n,e}=matches[0];
  if(typeof n!=="string"||typeof e!=="string"){diagnostic("key-format");return false}
  const key=await crypto.subtle.importKey("jwk",{kty:"RSA",n,e,alg:"RS256",ext:true,key_ops:["verify"]},{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  stage="signature";
  const valid=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode(sig),enc.encode(head+"."+body));
  if(!valid)diagnostic("signature");
  return valid;
 }catch{diagnostic(stage);return false}
}
