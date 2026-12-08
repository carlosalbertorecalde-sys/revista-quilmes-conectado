# Pendiente para la próxima versión posterior a V068

Fecha: 2026-12-08. Pedido del propietario de Quilmes Conectado.

- Permitir eliminar páginas completamente vacías incluso antes de informes, renumerando de forma atómica los espacios, diseños, reservas, inicio de cada informe y referencias de portada. Mantener la protección de páginas pertenecientes a informes; no eliminar contenido involuntariamente.
- Contraportada: permitir identificarla explícitamente y mantenerla como última página después de la carga inteligente o inserciones, sin duplicarla ni dejar huecos. Conservar el contenido y orden relativo de las demás páginas.
- Pruebas de regresión: revista de 86 páginas, 110 imágenes, cuatro bloques editoriales, página 33 vacía, contraportada 86. Eliminar 33 debe producir 85 páginas, 110 imágenes idénticas, bloques de páginas 1, 3–10, 25–32 y contraportada 85; cero páginas vacías. Probar también múltiples informes posteriores, reservas, portada alternativa, carga masiva y conflictos de guardado. No alterar edición publicada.
- No se autoriza nueva APK en esta intervención. Cambios de código y pruebas funcionales pendientes para próxima versión.
- Adicional: revisar por qué el panel puede quedar con información anterior tras carga masiva; refrescar estado desde servidor tras guardar y antes de operaciones posteriores, preservando controles de concurrencia.
