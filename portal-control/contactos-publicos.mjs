// Redes comerciales expresamente indicadas para publicar. No usar el teléfono privado de contacto.
export function normalizePublicContacts(raw){
 const out={};if(raw===undefined)return out;if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['facebook','whatsapp','instagram'].includes(k)))throw Error('Redes públicas inválidas.');
 for(const k of ['facebook','whatsapp','instagram']){if(raw[k]===undefined)continue;if(typeof raw[k]!=='string'||raw[k].length>200)throw Error('Revisá los enlaces públicos.');let v=raw[k].trim();if(!v)continue;
 if(k==='whatsapp'){if(/^https:\/\/wa\.me\//i.test(v)){const u=new URL(v);if(u.hostname!=='wa.me'||u.username||u.password||u.port||u.search||u.hash)throw Error('WhatsApp público inválido.');v=u.pathname.replace(/^\/|\/$/g,'')}if(!/^\+?[0-9 ()-]+$/.test(v))throw Error('WhatsApp público inválido.');v=v.replace(/\D/g,'');if(!/^[0-9]{10,15}$/.test(v))throw Error('WhatsApp público: incluí código de país y área.')}
 else{v=v.replace(/^@/,'');if(/^https:\/\//i.test(v)){const u=new URL(v),hosts=k==='facebook'?['facebook.com','www.facebook.com','m.facebook.com']:['instagram.com','www.instagram.com'];if(!hosts.includes(u.hostname)||u.username||u.password||u.port||u.search||u.hash)throw Error('Enlace de red social inválido.');v=u.pathname.replace(/^\/|\/$/g,'')}if(!(k==='facebook'?/^[A-Za-z0-9.]{1,100}$/:/^[A-Za-z0-9._]{1,30}$/).test(v)||['.','..'].includes(v))throw Error('Usuario de red social inválido.')}
 out[k]=v
 }return out
}
