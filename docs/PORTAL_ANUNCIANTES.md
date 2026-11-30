# Portal de anunciantes · implementación aislada

Estado: rama de desarrollo. No activado en producción. No publica, cobra, envía correos ni altera ediciones automáticamente.

- Formulario: anunciantes.html. Solicita nombre, comercio, WhatsApp, dirección opcional, edición, formato, imagen y comprobante; permite solicitar bonificación.
- Administración: nueva sección en admin.html; usa el token de GitHub ya existente, lo verifica en el servidor para la cuenta propietaria y el repositorio. Pago y anuncio se aprueban por separado. Solo una imagen aprobada con pago verificado o bonificado pasa a la carga inteligente del borrador. El operador confirma el guardado y marca la solicitud incorporada para evitar repetirla. No se publica el comprobante.
- Renovaciones: cada solicitud identifica la edición. No existe cobro ni renovación automática; registrar la nueva solicitud del mes.
- Backend: Pages Function /api/anunciantes. R2 privado dedicado, sin URLs públicas. Nunca usar el bucket público de imágenes ni guardar comprobantes en GitHub. Los registros completos se almacenan en un objeto por solicitud; la revisión usa escrituras condicionales.
- Pruebas: node --test tests/anunciantes.test.mjs. Son pruebas de lógica con servicios simulados; no reemplazan una prueba real ni las pruebas del lector.

## Activación (requiere autorización del propietario y configuración Cloudflare)

1. Crear un bucket R2 Standard exclusivo y privado, sin r2.dev ni dominio público, sin mezclarlo con imágenes de revista. Configurar copia/retención y acceso administrativo. Revisar presupuesto, uso, alertas y límite preventivo de almacenamiento agregado; el límite de 9 GB del cargador existente no protege automáticamente este nuevo bucket.
2. Configurar binding de R2 en Pages como QC_ADVERTISERS. Crear Turnstile para el host exacto; colocar QC_TURNSTILE_SITE_KEY como variable y QC_TURNSTILE_SECRET como secreto (no en GitHub).
3. Configurar QC_ADVERTISERS_HOST con hostname exacto (sin esquema) y mantener QC_ADVERTISERS_ENABLED=0 hasta completar límites de abuso y almacenamiento. Configurar rate limiting en el endpoint de envío (POST /api/anunciantes), y en el administrador según disponibilidad del plan. Si no se dispone de una protección/cuota suficiente, no habilitar el servicio público.
4. Para prueba previa: usar entorno de preview, bucket separado y hostname de preview permitido en Turnstile. No usar datos reales en pruebas; activar QC_ADVERTISERS_ENABLED=1 solo en ese entorno protegido. Comprobar alta, rechazo de captcha, privacidad de comprobantes y revisión con datos ficticios en preview. El administrador existente bloquea las escrituras de revista fuera del origen de producción: probar la integración con un borrador simulado en navegador aislado; no apuntar preview a la revista real. Tras desplegar, hacer una prueba controlada del flujo completo con una edición de prueba o borrador autorizado. Comprobar que las pruebas de regresión de la revista siguen aprobadas.
5. Tras aprobación, integrar la rama y desplegar. Revalidar permisos, límites, políticas de conservación de datos y aviso de privacidad antes de difundir el QR. Configurar el respaldo privado y un mecanismo de eliminación de solicitudes antiguas con política acordada; no activar borrados sin consentimiento.

No se necesita exponer claves privadas ni contraseñas. Si se revoca el token GitHub, el acceso al panel privado deja de funcionar. La integración de pagos es manual: un comprobante no prueba por sí solo que la transferencia se acreditó; verificar en Mercado Pago o el banco.
