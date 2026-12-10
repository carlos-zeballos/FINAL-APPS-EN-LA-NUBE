# Registro de verificación

**Local, 30 de noviembre de 2026.** Ejecución con Docker Compose, Colima, contenedores Node 22, PostgreSQL 16 y S3Mock persistente. Se usaron datos ficticios. Los resultados siguientes corresponden a la ejecución local.

| Prueba | Evidencia observada |
|---|---|
| Tipos, compilación y dependencias | TypeScript y Vite terminaron correctamente. La auditoría npm reportó cero vulnerabilidades tras actualizar el analizador de CSV. |
| Navegador | Chrome mostró catálogo y horarios. A 390 px, se comprobó que el contenido no desborda horizontalmente y que el personal puede iniciar y cerrar sesión. |
| Reglas de atención e importes | Pruebas unitarias y HTTP cubrieron domingo, fuera de horario, fin posterior a las 19:00, intervalo válido que acaba a las 19:00 y anticipo redondeado. |
| Reserva válida y concurrencia | Dos peticiones simultáneas por C1 produjeron una reserva y un 409. Dos peticiones simultáneas por pestañas ocuparon ambas cabinas. Una tercera recibió 409. |
| Carga y revisión manual | El archivo inválido recibió 400. Una carga válida dejó la cita pendiente. Rechazo con observación, nueva carga y aprobación confirmaron la cita. Repetir la aprobación con el mismo identificador mantuvo una sola confirmación. |
| Control de acceso | La agenda y la descarga sin token recibieron 401. Un código de cliente no permitió descargar ni consultar otra reserva. El rol encargada recibió 403 al consultar la administración de catálogo. Ambas credenciales de base de datos carecen de lectura sobre el esquema del otro servicio. |
| Cambios y liberación | Reprogramar sobre un intervalo ocupado recibió 409. Tras cancelar y reprogramar, quedaron libres los turnos originales. Con una retención de un minuto, la cita pasó a expirada y liberó la estación. |
| Persistencia | Tras reiniciar PostgreSQL, S3Mock y ambos servicios, se recuperó la cita confirmada y se descargaron los mismos bytes del comprobante. |
| Reconciliación | Se simuló un acuse de recibo perdido después del commit y se detuvo reservas. Al reactivar el servicio, el evento se reconcilió y el historial conservó una sola confirmación. |
| CSV | La vista previa y aplicación aceptaron una fila y rechazaron duplicado, conflicto y domingo. La segunda aplicación reconoció el archivo. |
| Terraform | `terraform init -backend=false` y `terraform validate` terminaron correctamente con el proveedor AWS bloqueado. |

**AWS pendiente.** Falta ejecutar el plan con identidad y parámetros de la cuenta, aplicar los recursos, ejecutar el flujo de publicación y confirmar HTTPS, alta de instancias, failover y restauración en AWS. GitHub Actions está configurado en el proyecto y queda por ejecutarse en un repositorio remoto. La importación de la hoja original requiere recibirla y mapear sus columnas.

## Revisión previa al despliegue en una cuenta nueva

Se reconstruyeron ambos contenedores en un entorno dedicado de Docker Compose y pasó la integración HTTP. El frontend usa rutas relativas `/api` del mismo origen, por lo que el diseño con ALB y el entorno local no requieren CORS. Los tokens de personal se validan contra PostgreSQL desde cualquier réplica y los archivos se leen y escriben mediante la API de S3. El análisis de los archivos del proyecto no encontró patrones de claves AWS ni archivos de clave privada. Compose usa credenciales ficticias para S3Mock.

Se corrigió la interpolación de los parámetros de ECR, Aurora, Secrets Manager, S3 y CloudWatch en la plantilla EC2. Terraform pasó `validate`. Se generó el script completo con valores ficticios mediante `terraform console` y se verificó con `bash -n` tanto el arranque como el script de entrega interno.
