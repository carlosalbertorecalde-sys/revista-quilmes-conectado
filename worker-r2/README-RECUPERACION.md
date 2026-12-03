# QC-016 — recuperación R77 (no publicar)
Origen: descarga autenticada de solo lectura del Worker revista-quilmes-r2, versión activa observada b0951cfd-a873-4d47-9109-2cea67e77a89. Veinte módulos recuperados del mapa de fuentes. No se incluyen credenciales, respuesta de settings ni datos R2.
Fallo confirmado: ENOENT worker-r2/wrangler.jsonc en ee65ec0. Esta preparación restaura la ruta y las dependencias, no una versión antigua.
Configuración deliberadamente local, sin cron, activación, monitor, limpieza, portal o avisos; sólo bucket de pruebas. No ejecutar deploy sin --dry-run ni habilitar builds todavía. No copiar esta configuración sobre producción.
En el repositorio original, portal-control/antiabuso.mjs ya existe y coincide; las otras tres dependencias se recuperaron.
Validación: node --check de módulos y node --test worker-r2/tests/*.test.mjs (54 aprobadas). La fixture cliente-historico es exclusivamente de pruebas antiguas.
Comando de compilación sin publicación: npx wrangler@4.170.0 deploy --dry-run --config worker-r2/wrangler.jsonc
Antes de reactivar preview: confirmar configuración de aislamiento y nombres de recursos, limitar vigilancia a worker-r2/** y dependencias portal-control/**; nunca promover este paquete a producción.
