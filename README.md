# Nao Lash Studio

Aplicación académica de reservas y verificación manual de anticipos para un estudio de belleza en Lima. El proyecto aplica la estrategia **Refactor** del parcial. El catálogo de ejemplo usa precios, duraciones y clientes ficticios. La paleta rosa y terracota, el logotipo tipográfico y las demás decisiones visuales son una propuesta para la demostración.

## Entregables del examen final

| Entregable | Archivo |
|---|---|
| Presentación final (20 láminas, con notas) | [PowerPoint](presentacion/Nao_Lash_Studio_Final.pptx) · [PDF](presentacion/Nao_Lash_Studio_Final.pdf) |
| Diagrama de arquitectura física | [PNG](docs/diagrama/arquitectura-fisica.png) · [SVG editable](docs/diagrama/arquitectura-fisica.svg) · [descripción](docs/arquitectura.md) |
| Resumen de costos | [PDF](docs/Resumen_de_costos.pdf) · [Markdown](docs/costos.md) |
| Código de los microservicios | `src/` (reservas y anticipos) y `web/` (frontend) |
| Infraestructura como código | `infra/` (Terraform: VPC, CloudFront, ALB, EC2 Auto Scaling, Aurora, S3, ECR, SSM, Secrets Manager, CloudWatch, IAM) |

![Arquitectura física](docs/diagrama/arquitectura-fisica.png)

## Arranque local

Requiere Docker con Compose v2. En instalaciones con el binario independiente, sustituye `docker compose` por `docker-compose`.

```sh
cp .env.example .env
docker compose up -d --build --wait
```

Abre [http://localhost:8080](http://localhost:8080). En **Acceso del personal**, usa `admin` con `LocalAdminDemo123` o `encargada` con `LocalStaffDemo123`. Estas cuentas solo son para la configuración local de ejemplo. Para conservar registros al bajar el entorno, usa `docker compose down`. La opción `-v` borra los volúmenes del proyecto.

## Flujo y reglas

1. Selecciona un servicio y un turno. El sistema asigna una estación compatible, conserva el precio y los minutos de la cita y entrega un código privado de consulta.
2. Guarda el código y adjunta un PDF, JPG o PNG de hasta 5 MiB. El anticipo queda en revisión y la cita sigue pendiente. El pago se realiza por el canal que indique el estudio; en la demostración se usa un comprobante ficticio.
3. El personal consulta agenda y comprobante. Una decisión de aprobación es también la acción de confirmar. Si la revisión se rechaza, el cliente puede sustituir el archivo dentro de la retención original.

Los turnos empiezan cada 15 minutos y deben caber en el horario de lunes a sábado, 09:00 a 19:00, hora de Lima. Las cabinas P1 y P2 sirven pestañas. C1 sirve cejas y labios. Se usa el intervalo `[inicio, fin)` para admitir turnos consecutivos. PostgreSQL serializa los cambios de agenda mediante bloqueo transaccional y además impone una restricción de exclusión GiST por estación. El anticipo se calcula en céntimos con `floor((precio + 2) / 5)`, que redondea al céntimo más cercano. Ejemplo ficticio de S/ 89,03 con anticipo S/ 17,81 y saldo S/ 71,22.

**Supuestos.** La reserva pendiente vence a los 120 minutos configurables o al empezar el turno, lo que ocurra primero. La expiración se registra al consultar o modificar la agenda y libera el turno en esa misma operación. Subir o rechazar un comprobante mantiene el vencimiento. Reprogramar tampoco amplía la retención. La cancelación libera de inmediato el turno. En un uso comercial queda por acordar qué hace el estudio con pagos recibidos después del vencimiento o luego de una cancelación.

| Entidad | Transiciones | Actor |
|---|---|---|
| Reserva | Creación → Pendiente | Cliente |
| Reserva | Pendiente → Confirmada | Servicio de reservas, tras aprobación de personal |
| Reserva | Pendiente → Expirada | Sistema |
| Reserva | Pendiente/Confirmada → Cancelada, o reprogramación sin cambiar estado | Administradora o encargada |
| Reserva | Confirmada → Atendida, desde el inicio del turno | Administradora o encargada |
| Reserva | Importación de cita histórica → Atendida | Administradora |
| Anticipo | Sin comprobante/Rechazado → En revisión | Cliente con su código, mientras la cita siga pendiente |
| Anticipo | En revisión → Aprobado/Rechazado | Administradora o encargada |
| Anticipo | Aprobación sin aplicar en una cita cerrada → Rechazado, con observación | Reconciliación automática |

### Permisos

| Operación | Administradora | Encargada |
|---|---|---|
| Agenda, filtros, detalle, archivo e historial | Sí | Sí |
| Revisión del anticipo, cancelación, reprogramación y atención | Sí | Sí |
| Alta/edición/desactivación del catálogo | Sí | — |
| Vista previa y aplicación de CSV | Sí | — |

El backend valida ambos roles. Contraseñas con scrypt y sal aleatoria. Token del personal de 256 bits, duración de 8 horas, revocable al cerrar sesión. La interfaz lo conserva en memoria y la base almacena su hash. El código del cliente combina UUID y secreto aleatorio de 256 bits. El secreto se presenta en una cabecera, el servidor conserva su hash, y el código no se incluye en enlaces ni registros. La consulta pública devuelve el estado y los importes de esa cita. Límites de solicitud por IP por proceso, reforzados en login. La descarga privada exige un token vigente del personal en cada petición; la respuesta fuerza descarga.

### Consistencia entre servicios

Cada microservicio accede a su propio esquema y credencial. Anticipos obtiene autorización e importe por HTTP de reservas. Guarda la decisión y un evento en una sola transacción. Tras el commit, intenta entregar ese evento e inspecciona el resultado. Un trabajador reintenta cada 5 segundos y usa `FOR UPDATE SKIP LOCKED` para coordinar réplicas. Reservas actualiza la cita, el historial y el identificador aplicado en su transacción. Si la respuesta se pierde, el mismo evento devuelve el resultado persistido sin volver a modificar la cita. Si expiró o se canceló antes de aplicar la aprobación, el sistema registra el cierre y refleja un rechazo con observación. El panel distingue una revisión registrada que sigue sincronizando.

### Importación

Usa [la plantilla](web/public/plantilla.csv) en UTF‑8 con coma, fechas `AAAA-MM-DD`, hora de Lima y el ID del servicio actual. Se admiten hasta 500 citas históricas ya atendidas por archivo. Para la carga académica, sus datos de precio y duración se reconstruyen del catálogo seleccionado, y no se presume la existencia de un pago histórico. La vista previa prueba inserciones dentro de una transacción que se revierte. El informe identifica filas aceptadas y rechazadas, detecta duplicados por servicio, teléfono y turno, y comprueba conflictos. El hash del contenido aplicado impide repetir el mismo archivo. Un archivo corregido se puede volver a enviar; las citas existentes se detectan por los datos de la fila. Aquí solo se incluye una plantilla ficticia.

## Verificación

```sh
npm ci
npm run check
npm run build
npm test
node test/e2e.mjs
docker compose restart postgres s3 reservas anticipos
node test/persistence.mjs
```

Las pruebas de integración deben ejecutarse en una instancia con datos ficticios y volúmenes limpios. El caso de expiración usa `HOLD_MINUTES=1 docker compose up -d --build --wait`, seguido de `node test/e2e.mjs` y `node test/expiration.mjs`. La prueba de recuperación `bash test/reconcile.sh` interrumpe reservas en la instalación de pruebas y simula un acuse perdido. [Registro de verificación](docs/verificacion.md) y [guion y trazabilidad](docs/sustentacion.md).

## Despliegue reproducible

Consulta el [diagrama y los perfiles](docs/arquitectura.md) y el [procedimiento de AWS y GitHub Actions](docs/despliegue.md). Revisa la [estimación mensual](docs/costos.md) antes de aplicar Terraform.

## Repositorio

| Ruta | Contenido |
|---|---|
| `web/` | React, Vite, interfaz y plantilla CSV |
| `src/` | APIs TypeScript, reconciliación y migración |
| `db/` | Esquemas, restricciones y configuración del proxy local |
| `test/` | Reglas, integración HTTP, persistencia, expiración y reconciliación |
| `infra/` | Terraform, inicialización EC2 y entrega por SSM |
| `.github/workflows/` | Verificación y despliegue manual con OIDC |
| `docs/` | Arquitectura, despliegue, costos y sustentación |
