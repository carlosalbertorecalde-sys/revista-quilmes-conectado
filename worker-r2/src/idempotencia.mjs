// QC-016: an operation identifies exactly one upload. No overwrite on collision.
export function operationKey(op){
 if(typeof op!=="string"||!/^[a-f0-9]{64}$/.test(op))throw Error("Operación inválida");
 return "qc/"+[op.slice(0,8),op.slice(8,12),op.slice(12,16),op.slice(16,20),op.slice(20,32)].join("-")+".webp";
}
export async function operationMetadata(op,data){
 operationKey(op);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),v=>v.toString(16).padStart(2,"0")).join("");
 return {qcOperation:op,qcSha256:digest};
}
export function matchesOperation(object,meta,size){
 return !!object&&object.size===size&&object.customMetadata?.qcOperation===meta.qcOperation&&object.customMetadata?.qcSha256===meta.qcSha256;
}
