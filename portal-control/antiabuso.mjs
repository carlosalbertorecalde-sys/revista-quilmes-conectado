// Límites iniciales conservadores; no registrar IP, sólo identificador HMAC temporal.
export const POLITICAS=Object.freeze({
 envio:Object.freeze({minuto:20,dia:1000,origen:5,ventana:600000}),
 admin:Object.freeze({minuto:60,dia:3000,origen:30,ventana:60000})
});
export async function identidadOrigen(request,secret,now=Date.now()){
 const ip=request.headers.get('CF-Connecting-IP');
 if(!ip||ip.length>64||!(/^[0-9a-fA-F:.]+$/.test(ip))||typeof secret!=='string'||secret.length<32||secret.length>256)throw Error('Origen no verificable');
 const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('HMAC',key,enc.encode('qc-portal-v1:'+Math.floor(now/86400000)+':'+ip.toLowerCase()));
 return Array.from(new Uint8Array(signature),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function reservarIntento(store,tipo,id,now=Date.now()){
 const p=Object.hasOwn(POLITICAS,tipo)?POLITICAS[tipo]:null;
 if(!p||typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||!Number.isSafeInteger(now)||now<0)throw Error('Control de intentos inválido');
 const key='portal-intentos-v1-'+tipo;
 const day=Math.floor(now/86400000),minute=Math.floor(now/60000),window=Math.floor(now/p.ventana);
 const old=await store.get(key);
 if(old&&(!Number.isSafeInteger(old.day)||!Number.isSafeInteger(old.minute)||!Number.isSafeInteger(old.window)||old.day>day||old.minute>minute||old.window>window||!Number.isSafeInteger(old.daily)||old.daily<0||!Number.isSafeInteger(old.perMinute)||old.perMinute<0||!old.origins||typeof old.origins!=='object'||Array.isArray(old.origins)))throw Error('Estado de intentos inválido');
 const s={day,minute,window,daily:old?.day===day?old.daily:0,perMinute:old?.minute===minute?old.perMinute:0,origins:old?.window===window?{...old.origins}:{}};
 const count=s.origins[id]??0;if(!Number.isSafeInteger(count)||count<0)throw Error('Contador inválido');
 if(s.daily>=p.dia||s.perMinute>=p.minuto||count>=p.origen)return false;
 s.daily++;s.perMinute++;s.origins[id]=count+1;
 await store.put(key,s);return true;
}
