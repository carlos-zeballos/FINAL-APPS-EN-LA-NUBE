# Guion de exposición y demostración

## Antes de presentar

Usa el PowerPoint en vista del moderador. Cada lámina incluye notas. Abre dos ventanas, una para el cliente y otra para el personal. Comprueba el catálogo y recuerda que el enlace de Cloudflare cambia al reiniciar el túnel. Si el túnel no está disponible, usa la instancia local. Ten listo el [PDF ficticio](../docs/comprobante-demo.pdf). Inicia sesión en privado y oculta el código de consulta al proyectar.

## Reparto de la exposición

| Integrante | Láminas | Tema |
|---|---|---|
| Kenny Tejada | 1 a 4 | Portada, contexto, problemática y alcance |
| Dulexi Vilera | 5 a 8 | Estrategia, arquitectura en AWS, diagrama físico e implementación |
| Carlos Zeballos | 9 a 12 | Servicios AWS, automatización, catálogo y reserva con anticipo |
| Carlos Avalos | 13 a 16 | Comprobantes, revisión manual, agenda e historial |
| Gerver Torres | 17 a 20 | Seguridad, validación, costos, limitaciones y recomendaciones |
| Carlos Zeballos | Demo | Recorrido en vivo de la aplicación |

Cada lámina indica en el pie quién la expone y sus notas empiezan con el nombre.

## Exposición · 6 minutos

| Láminas | Tiempo | Qué decir |
|---|---:|---|
| 1–3 | 1 min | El estudio de belleza en Lima estimó unas 216 reservas al mes. El flujo por mensajes y hoja local producía demoras, cruces de citas y dificultades para seguir anticipos. |
| 4–5 | 45 s | El alcance cubre agenda, reservas y anticipos. Se conserva la revisión humana. Los 120 minutos de retención son un supuesto configurable. |
| 6–7 | 1 min | La demo corre en la Mac con Docker Compose. Nginx enruta a dos servicios. PostgreSQL conserva datos y sesiones. S3Mock almacena comprobantes. Un evento idempotente permite reintentar una confirmación. |
| 8–13 | 1 min 30 s | Recorre las capturas reales. El cliente elige turno, ve el cálculo y adjunta el PDF. El personal revisa, aprueba y posteriormente consulta el historial. |
| 14–16 | 1 min | Separa autenticación de negocio e IAM. Terraform define VPC, dos zonas, ALB, EC2, Aurora y S3. El despliegue, el balanceo y la recuperación aún deben probarse en AWS. |
| 17–18 | 45 s | Compara US$153,80 y US$90,43 por mes a 720 horas. El perfil reducido pierde la réplica lectora y el segundo host. Los US$120,69 del parcial omitían componentes. Pasa al flujo en vivo. |

## Demo en vivo · 4 a 5 minutos

1. Elige un servicio y un día futuro. Selecciona un turno libre y registra a «Cliente ficticio · sustentación» con teléfono 900000041.
2. Muestra el total, el anticipo del 20 % y el saldo. Guarda el código de consulta fuera de la proyección.
3. Adjunta el comprobante ficticio. Muestra la cita pendiente y el anticipo en revisión.
4. En la ventana de personal, filtra por la fecha elegida. Abre la ficha, descarga el archivo y aprueba con una observación.
5. Vuelve a consultar el estado desde la ventana del cliente y muestra la cita confirmada y el anticipo aprobado.
6. Abre el historial. Si queda tiempo, reprograma hacia otro turno disponible. Cancela la cita ficticia al terminar.

Consulta el [registro de verificación](../docs/verificacion.md), [diagrama técnico](../docs/arquitectura.md) y [fuentes oficiales de costos](../docs/costos.md).

## Regenerar

Instala las dependencias de requisitos.txt en un entorno virtual con Python 3.9 o posterior. Ejecuta **python presentacion/generar.py** desde la raíz. Se crean ambos formatos con las capturas incluidas. En otro sistema operativo, define **NAO_FONT_DIR** con la ruta a los TTF Arial, Arial Bold y Georgia con los nombres indicados en el script.

Para repetir las capturas, arranca una demo aislada con catálogo ficticio. Con Node y Chrome disponibles, ejecuta **node presentacion/capturar.mjs**. Define **NAO_CAPTURE_URL** para apuntar a esa demo, **NAO_CAPTURE_ENV** con la ubicación del archivo local de configuración y **CHROME_PATH** si Chrome está en otra ruta. La automatización crea y aprueba una cita ficticia y enmascara el código de consulta en las imágenes.
