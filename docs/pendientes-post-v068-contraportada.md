# Pendiente para la próxima versión posterior a V068

Fecha: 2026-12-08. Pedido del propietario de Quilmes Conectado.

- Permitir eliminar páginas completamente vacías incluso antes de informes, renumerando de forma atómica los espacios, diseños, reservas, inicio de cada informe y referencias de portada. Mantener la protección de páginas pertenecientes a informes; no eliminar contenido involuntariamente.
- Contraportada: permitir identificarla explícitamente y mantenerla como última página después de la carga inteligente o inserciones, sin duplicarla ni dejar huecos. Conservar el contenido y orden relativo de las demás páginas.
- Pruebas de regresión: revista de 86 páginas, 110 imágenes, cuatro bloques editoriales, página 33 vacía, contraportada 86. Eliminar 33 debe producir 85 páginas, 110 imágenes idénticas, bloques de páginas 1, 3–10, 25–32 y contraportada 85; cero páginas vacías. Probar también múltiples informes posteriores, reservas, portada alternativa, carga masiva y conflictos de guardado. No alterar edición publicada.
- No se autoriza nueva APK en esta intervención. Cambios de código y pruebas funcionales pendientes para próxima versión.
- Adicional: revisar por qué el panel puede quedar con información anterior tras carga masiva; refrescar estado desde servidor tras guardar y antes de operaciones posteriores, preservando controles de concurrencia.

## Personalización de Inicio — pedido 9/12/2026
- Incorporar interruptor «Mostrar cartel superior» en Personalización del propietario. Ocultar el bloque panorámico completo (fotografía y logo integrado), sin dejar hueco; conservar logo del encabezado verde, nombre, menú y notificaciones. Revista Comercial y restantes accesos suben automáticamente. Guardar preferencia; permitir reactivar. Mantener diseño anterior como valor por defecto para instalaciones existentes salvo decisión del propietario; definir alcance global mediante configuración visual existente y permisos de propietario, sin añadir consultas periódicas. Verificar persistencia, sincronización, ambos estados y ausencia de cambios en revista y banners. Pendiente implementación y compilación, no autorizadas en esta intervención.
- Revisar colores pastel pendientes del monitor Cloudflare, sin alterar métricas ni límites.
- Miniaturas de Inicio: automatización de primera página y mes ya incorporada en commit web 574b698378d47ca3ffd4b09c127f0c0f6d1794c1; comprobar ejecución y transición real, no duplicar implementación.
