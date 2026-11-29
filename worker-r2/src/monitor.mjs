export function decidirAviso(bytes,previous,now){
 if(!Number.isSafeInteger(bytes)||bytes<0||!Number.isFinite(now))throw Error("Estado inválido");
 const day=new Date(now).toISOString().slice(0,10);
 const level=bytes>=9000000000?9:bytes>=8000000000?8:bytes>=7000000000?7:0;
 if(previous&&(!/^\d{4}-\d{2}-\d{2}$/.test(previous.day)||previous.day>day||![0,7,8,9].includes(previous.level)))throw Error("Historial inválido");
 const notify=level!==0&&(!previous||previous.level!==level||previous.day!==day);
 return {notify,level,record:{day,level}};
}

export async function autorizarMonitor(request,secret){
 if(typeof secret!=="string"||secret.length<32||secret.length>256)return false;
 const auth=request.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer ")||auth.length>263)return false;
 const enc=new TextEncoder();
 const a=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(auth.slice(7))));
 const b=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(secret)));
 let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
