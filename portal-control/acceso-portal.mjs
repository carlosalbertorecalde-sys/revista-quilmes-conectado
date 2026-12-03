export function portalPermitido(env,path,tipo){
 if(env.QC_CUOTA_CONJUNTA_READY!=="1")return false;
 if(env.QC_PORTAL_INTERNO==="1")return ["/put","/get","/list","/rate"].includes(path);
 return env.QC_PORTAL_INTERNO==="0"&&env.QC_PORTAL_ADMIN_READONLY==="1"&&(path==="/list"||(path==="/rate"&&tipo==="admin"));
}
