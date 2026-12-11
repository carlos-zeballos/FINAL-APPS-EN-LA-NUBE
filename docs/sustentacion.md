# Sustentación de Nao Lash Studio

## Contenido para 16 diapositivas

| N.º | Diapositiva | Contenido visible |
|---:|---|---|
| 1 | Nao Lash Studio | Gestión de reservas y control de anticipos. Desarrollo de Aplicaciones en la Nube · IDAT · 2026. Kenny Tejada, Dulexi Vilera, Carlos Zeballos, Carlos Avalos y Gerver Torres. Docente Ing. Alberto Velásquez. |
| 2 | Cómo trabaja el estudio | WhatsApp o Instagram → revisión manual de horarios → anticipo → registro en hoja local. |
| 3 | Problemas del parcial | Demoras, turnos duplicados, dependencia de un equipo, pérdida de información, anticipos difíciles de controlar e historial disperso. |
| 4 | Demanda y operación | ≈216 citas mensuales. Lunes a sábado de 09:00 a 19:00, hora de Lima. Dos cabinas de pestañas, una de cejas y labios. |
| 5 | Decisión Refactor | Se traslada el proceso a una app propia. Se mantiene la decisión humana sobre el anticipo. |
| 6 | Recorrido del cliente | Tratamiento → fecha y turno → datos → código privado → comprobante → consulta de estado. |
| 7 | Dos microservicios | Reservas posee catálogo, agenda y clientes. Anticipos posee comprobantes y decisiones. Integración HTTP y credenciales PostgreSQL separadas. |
| 8 | Protección contra dobles citas | Estación compatible, intervalos semiabiertos y restricción de exclusión PostgreSQL. Dos cabinas permiten atención paralela. |
| 9 | Anticipo y vencimiento | 20 % redondeado en céntimos. Retención configurable de 120 minutos como supuesto. La revisión rechazada admite corrección durante la retención. |
| 10 | Consistencia de la aprobación | Decisión y evento en una transacción. Reintentos en anticipos. Reservas confirma y registra el identificador aplicado. |
| 11 | Acceso y privacidad | Permisos backend por rol, sesión revocable, código privado aleatorio. Comprobantes en S3 privado, acceso autorizado durante la sesión. |
| 12 | Importación de la hoja | Plantilla CSV, simulación, informe por fila, control de conflictos y deduplicación. Se usa una plantilla ficticia en la demo. |
| 13 | Arquitectura física | Inserta el diagrama. ALB HTTPS, dos AZ, EC2 con Docker y ASG, Aurora privado, endpoint S3, IAM y CloudWatch. |
| 14 | Perfiles y costos | Objetivo con dos EC2 y réplica. Demo con un EC2 y un escritor. Estimaciones base de US$153,80 y US$90,43 al mes. |
| 15 | Verificación y entrega | Docker Compose y pruebas HTTP locales. GitHub Actions, ECR por SHA y migración serializada con SSM. Ver el registro de pruebas para distinguir evidencia local y AWS. |
| 16 | Demostración y cierre | Crear, cargar, revisar, confirmar y consultar. Mostrar disponibilidad, historial y el resumen del CSV. |

## Guion de demostración

**Antes de la clase.** Arranca Compose con la retención de ejemplo de 120 minutos. Abre dos ventanas en http://localhost:8080. Usa el [comprobante ficticio](comprobante-demo.pdf) incluido. Verifica que el catálogo esté sembrado. Usa una fecha futura de lunes a sábado.

| Tiempo | Acción visible | Punto para explicar |
|---|---|---|
| 0:00–0:45 | Selecciona Lash lifting y un turno. Registra a «Cliente Demo» con teléfono ficticio. Guarda el código. | El catálogo marca sus precios como demo. S/ 89,03 corresponde a S/ 17,81 de anticipo. |
| 0:45–1:30 | Adjunta el PDF. Consulta el estado. | La reserva queda pendiente y el anticipo pasa a revisión. |
| 1:30–2:30 | Inicia sesión como encargada. Filtra la fecha futura, abre la cita y descarga el archivo. Rechaza con una observación. | El comprobante requiere sesión. El rol no puede editar catálogo. |
| 2:30–3:30 | En la vista cliente consulta otra vez y adjunta la corrección. Aprueba desde la agenda y vuelve a consultar. | El resultado final queda confirmado y aparece en historial. |
| 3:30–4:15 | Reprograma la cita. Quita el filtro de fecha si la mueves a otro día y vuelve a abrir el detalle. | El turno original queda disponible. Precio y duración de la reserva permanecen. |
| 4:15–5:00 | Entra como administradora. Valida e importa la plantilla histórica. Envía otra vez el mismo archivo. | Muestra aceptados y rechazados. La repetición devuelve el informe sin duplicar citas. |
| 5:00–6:00 | Muestra pruebas, diagrama y costos. | Explica qué se probó localmente, qué configura Terraform y qué requiere una ejecución en AWS. |

## Preguntas y respuestas

1. **¿Por qué Refactor?** Se reemplaza la hoja local por flujos de autoservicio, verificación e historial que se pueden adaptar a las tres estaciones.
2. **¿Por qué dos servicios?** La agenda coordina estaciones y turnos. Anticipos coordina archivos y decisiones humanas. Cada servicio puede evolucionar con contratos HTTP y almacenamiento de esquema propio.
3. **¿Cómo se evita la cita doble si dos clientes pulsan a la vez?** El bloqueo transaccional coordina la selección de cabina y la restricción GiST impone la regla en PostgreSQL. Un intervalo que sí cruza otro en la misma estación queda rechazado.
4. **¿Pueden coincidir dos citas?** Sí, si hay dos cabinas compatibles libres. Para pestañas existen P1 y P2. Un turno de cejas también puede usar C1 a la misma hora.
5. **¿Cómo se redondea?** Con céntimos enteros y redondeo al más cercano. En el ejemplo de 8.903 céntimos se obtiene un anticipo de 1.781.
6. **¿Subir un PDF prueba que llegó dinero?** La carga deja una solicitud de revisión. La encargada verifica el pago en el canal del estudio y registra su decisión.
7. **¿Qué pasa si falla la red después de aprobar?** La decisión y su evento ya están guardados. Un trabajador vuelve a entregarlo. Reservas reconoce el mismo UUID y conserva una sola confirmación.
8. **¿Y si expiró antes de que el evento se aplicara?** El horario ya quedó disponible. La reconciliación registra el caso cerrado y deja una observación en anticipos para tratamiento operativo.
9. **¿Por qué se usan dos esquemas en Aurora?** Permiten compartir cómputo y respaldos con aislamiento lógico. Las credenciales de aplicación tienen permiso solo sobre su esquema.
10. **¿Para qué se usa el lector de Aurora?** Da una réplica que puede promoverse. La aplicación usa el escritor para consistencia inmediata en los flujos.
11. **¿Cómo se controla la privacidad?** El código de cliente tiene un secreto aleatorio. El archivo requiere una sesión de personal válida, y el bucket de AWS bloquea acceso público. IAM autoriza al host.
12. **¿Por qué cuesta más que el parcial?** El presupuesto incluye ALB, LCU, direcciones públicas y otros costos operativos. La referencia depende de consumos y tarifas regionales.
13. **¿Qué se sacrifica con el perfil demo?** Tiene un solo host y un escritor sin réplica. Si alguno falla, hay interrupción.
14. **¿Se cargó la hoja real?** Se verificó la importación con un CSV ficticio. La hoja original queda como insumo pendiente para una migración efectiva.

## Trazabilidad

| Problema del parcial | Funcionalidad | Componente | Evidencia |
|---|---|---|---|
| Demora fuera de horario | Catálogo, disponibilidad y solicitud web | React + reservas | Guion, creación y consulta en `test/e2e.mjs` |
| Duplicidad de citas | Asignación de cabina y exclusión por intervalo | PostgreSQL, `db/reservas.sql` | Solicitudes concurrentes y reprogramación en `test/e2e.mjs` |
| Dependencia de una computadora | Agenda web autenticada y almacenamiento central | React, reservas, Aurora | Roles en `test/e2e.mjs` y diseño Terraform |
| Riesgo de pérdida de información | Volúmenes en local, respaldo Aurora y versionado S3 | Compose, Terraform | `test/persistence.mjs` y recursos de respaldo |
| Confusión con anticipos | Cálculo, carga, revisión manual e idempotencia | Reservas y anticipos | `test/rules.mjs` y flujo de estados en `test/e2e.mjs` |
| Dificultad de consultar historial | Filtros, bitácora y carga inicial | Reservas y PostgreSQL | Consulta de historial e importación repetida en `test/e2e.mjs` |
