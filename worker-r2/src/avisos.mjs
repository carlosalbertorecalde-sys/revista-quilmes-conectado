// Adaptador de correo. No enviar hasta configurar y verificar remitente y destinatario.
export function mensajeAviso(aviso){
  if(!aviso||![7000000000,8000000000].includes(aviso.umbral)||!Number.isSafeInteger(aviso.bytes)||aviso.bytes<aviso.umbral)throw Error("Aviso inválido");
  const gb=aviso.umbral/1e9;
  return {subject:"Quilmes Conectado: alerta de "+gb+" GB",text:"El almacenamiento contabilizado (incluidas reservas pendientes) alcanzó "+(aviso.bytes/1e9).toFixed(3)+" GB. El sistema rechazará nuevas cargas que alcancen los 9 GB. Esta alerta no es un límite de facturación de Cloudflare. Revisá el almacenamiento y las operaciones."};
}
export async function enviarAviso(env,aviso){
  if(!env.QC_EMAIL||!env.QC_EMAIL_FROM||!env.QC_EMAIL_TO)throw Error("Correo no configurado");
  const result=await env.QC_EMAIL.send({...mensajeAviso(aviso),from:env.QC_EMAIL_FROM,to:env.QC_EMAIL_TO});
  if(!result||typeof result.messageId!=="string"||!result.messageId)throw Error("Envío no confirmado");
  return {messageId:result.messageId};
}
