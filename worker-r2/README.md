# Quilmes Conectado — preparación R2
Rama de prueba, no publicar todavía. El Worker de producción conserva su configuración original; el código incluido es una etapa diagnóstica, no un reemplazo verificado del original.

- Nombre Worker: revista-quilmes-admin.
- Raíz de compilación: worker-r2.
- Binding: QC_IMAGENES -> quilmes-conectado-imagenes (privado, Standard).
- Pruebas de lógica: node --test worker-r2/tests/cuota.test.mjs desde la raíz del repo.
- No se incluyen credenciales ni datos privados. keep_vars preserva variables de dashboard, pero se deben revisar las demás vinculaciones y secretos antes de desplegar.
- No habilitar compilaciones ni escrituras hasta terminar integración y pruebas.

## Pendientes
Serializar reservas de espacio mediante almacenamiento transaccional (Durable Object SQLite), reconciliar con inventario real de R2 y fallar cerrado si el contador no es confiable. El módulo de cuota evalúa el total proyectado, incluyendo cargas pendientes, con umbrales de 7, 8 y 9 GB decimales. No constituye un bloqueo operativo por sí solo.
Autenticar cargas con permisos verificados del administrador sin exponer tokens; servir solamente objetos publicados; actualizar todas las rutas de carga y los manifiestos sin alterar la distribución aprobada. Evitar borrados por edad solamente; proteger ambos manifiestos y las cargas en curso, registrar candidatos y verificar cambios concurrentes.
Implementar notificaciones por correo con un mecanismo verificado, controlar operaciones de lectura/escritura y límites del Worker, probar concurrencia, rollback y compatibilidad con MacroDroid. La alerta de facturación de Cloudflare es independiente y no limita gastos. El acceso manual o por otras credenciales a R2 puede eludir el contador de la aplicación.
