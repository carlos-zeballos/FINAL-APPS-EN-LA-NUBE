"""Genera PPTX editable y PDF con la misma retícula de 960 × 540 puntos."""
import os
from pathlib import Path
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import MSO_ANCHOR
from pptx.util import Pt
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader

HERE = Path(__file__).resolve().parent
NAME = 'Nao_Lash_Studio_Final'
APP_URL = os.getenv('NAO_APP_URL', '')
D = bool(APP_URL)  # True cuando la solución quedó desplegada en AWS
DIAGRAM = HERE.parent/'docs'/'diagrama'/'arquitectura-fisica.png'
FONT_DIR = Path(os.getenv('NAO_FONT_DIR', '/System/Library/Fonts/Supplemental'))
fonts = {'serif': ('Georgia', 'Georgia.ttf'), 'body': ('Arial', 'Arial.ttf'),
         'bold': ('Arial', 'Arial Bold.ttf')}
for key, (_, filename) in fonts.items():
    pdfmetrics.registerFont(TTFont(key, str(FONT_DIR / filename)))

cream, paper, ink, muted = 'F8F3ED', 'FFFBF7', '30221E', '66534D'
accent, pink, line, green = '783E41', 'EBD0C8', 'DDCEC4', '345341'
prs = Presentation()
prs.slide_width, prs.slide_height = Pt(960), Pt(540)
pdf = canvas.Canvas(str(HERE / f'{NAME}.pdf'), pagesize=(960, 540))
pdf.setTitle('Nao Lash Studio · Proyecto final')
notes = []
EXPONE = {1:'Kenny Tejada',2:'Kenny Tejada',3:'Kenny Tejada',4:'Kenny Tejada',
          5:'Dulexi Vilera',6:'Dulexi Vilera',7:'Dulexi Vilera',8:'Dulexi Vilera',
          9:'Carlos Zeballos',10:'Carlos Zeballos',11:'Carlos Zeballos',12:'Carlos Zeballos',
          13:'Carlos Avalos',14:'Carlos Avalos',15:'Carlos Avalos',16:'Carlos Avalos',
          17:'Gerver Torres',18:'Gerver Torres',19:'Gerver Torres',20:'Gerver Torres'}
slide = None


def color(hex_value):
    return RGBColor.from_string(hex_value)


def rect(x, y, w, h, fill, border=None):
    assert 0 <= x <= x+w <= 960 and 0 <= y <= y+h <= 540
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Pt(x), Pt(y), Pt(w), Pt(h))
    shape.fill.solid()
    shape.fill.fore_color.rgb = color(fill)
    if border:
        shape.line.color.rgb = color(border)
        pdf.setStrokeColor('#'+border)
    else:
        shape.line.fill.background()
    pdf.setFillColor('#'+fill)
    pdf.rect(x, 540-y-h, w, h, stroke=bool(border), fill=1)


def rule(x, y, ex, ey, c=line):
    wire = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Pt(x), Pt(y), Pt(ex), Pt(ey))
    wire.line.color.rgb = color(c)
    pdf.setStrokeColor('#'+c)
    pdf.setLineWidth(1)
    pdf.line(x, 540-y, ex, 540-ey)


def text(value, x, y, width, size=20, font='body', tint=ink):
    spacing = size*1.24
    lines = []
    for paragraph in value.split('\n'):
        row = ''
        for word in paragraph.split():
            candidate = (row+' '+word).strip()
            if row and pdfmetrics.stringWidth(candidate, font, size) > width-5:
                lines.append(row)
                row = word
            else:
                row = candidate
        lines.append(row)
    for i, row in enumerate(lines):
        top = y+i*spacing
        assert x+width <= 960 and top+spacing <= 540, (len(prs.slides), row)
        assert pdfmetrics.stringWidth(row, font, size) <= width-3, (len(prs.slides), row)
        box = slide.shapes.add_textbox(Pt(x), Pt(top), Pt(width), Pt(spacing))
        tf = box.text_frame
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.word_wrap = False
        tf.vertical_anchor = MSO_ANCHOR.TOP
        run = tf.paragraphs[0].add_run()
        run.text = row
        run.font.name = fonts[font][0]
        run.font.bold = font == 'bold'
        run.font.size = Pt(size)
        run.font.color.rgb = color(tint)
        pdf.setFont(font, size)
        pdf.setFillColor('#'+tint)
        pdf.drawString(x, 540-top-size*.92, row)
    return len(lines)*spacing


def begin(section, title, note, subtitle=None):
    global slide
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    who = EXPONE[len(prs.slides)]
    slide.notes_slide.notes_text_frame.text = f'Expone: {who}. ' + note
    notes.append((title, note))
    rect(0,0,960,540,cream)
    text(section.upper(), 48, 27, 800, 11, 'bold', accent)
    text(title, 48, 50, 860, 35, 'serif')
    if subtitle:
        text(subtitle, 49, 102, 860, 14, 'body', muted)
    rule(48, 500, 912, 500)
    text('NAO LASH STUDIO   /   IDAT', 48, 511, 320, 10, 'bold', muted)
    text(f'EXPONE · {who.upper()}', 560, 511, 280, 10, 'bold', accent)
    text(f'{len(prs.slides):02d} / 20', 865, 511, 48, 10, 'bold', muted)


def end():
    pdf.showPage()


def card(x,y,w,h,label,body, fill=paper):
    rect(x,y,w,h,fill,line)
    text(label,x+17,y+16,w-34,16,'bold',accent)
    text(body,x+17,y+47,w-34,17)


def image(file,x,y,w,h):
    f = HERE/'capturas'/f'{file}.png'
    with Image.open(f) as source:
        iw, ih = source.size
    scale = min(w/iw,h/ih)
    dw, dh = iw*scale, ih*scale
    px, py = x+(w-dw)/2, y+(h-dh)/2
    rect(px-1,py-1,dw+2,dh+2,paper,line)
    slide.shapes.add_picture(str(f),Pt(px),Pt(py),Pt(dw),Pt(dh))
    pdf.drawImage(ImageReader(f),px,540-py-dh,dw,dh,mask='auto')


def picture(f,x,y,w,h):
    with Image.open(f) as source:
        iw, ih = source.size
    scale = min(w/iw,h/ih)
    dw, dh = iw*scale, ih*scale
    px, py = x+(w-dw)/2, y+(h-dh)/2
    rect(px-1,py-1,dw+2,dh+2,paper,line)
    slide.shapes.add_picture(str(f),Pt(px),Pt(py),Pt(dw),Pt(dh))
    pdf.drawImage(ImageReader(f),px,540-py-dh,dw,dh,mask='auto')


def exhibit(label, file, x, y, w, h):
    text(label,x+4,y,w-8,12,'bold',accent)
    image(file,x+4,y+21,w-8,h-21)


def node(x,y,w,h,label,caption,fill=paper):
    rect(x,y,w,h,fill,line)
    text(label,x+12,y+9,w-24,15,'bold')
    text(caption,x+12,y+31,w-24,12,'body',muted)


begin('Proyecto final · 2026','Nao Lash Studio',
      'Presenta el caso de Nao Lash Studio, un estudio de belleza de Lima. La solución se implementó como dos microservicios en contenedores '+('y se desplegó en AWS' if D else 'y su despliegue en AWS quedó definido en Terraform')+' con CloudFront, un balanceador, EC2 en Auto Scaling, Aurora PostgreSQL y S3. Todo el código y la infraestructura como código están en GitHub.')
rect(48,130,529,329,pink)
text('Reservas y control\nde anticipos',73,153,462,45,'serif')
text('Desarrollo de Aplicaciones en la Nube',75,285,470,20,'bold')
text('Docente · Ing. Alberto Velásquez',75,322,460,17)
text('IDAT · Examen final',75,390,450,15,'bold',accent)
text('github.com/carlos-zeballos/FINAL-APPS-EN-LA-NUBE',75,418,480,12,'body',muted)
card(605,130,307,329,'EQUIPO','Kenny Tejada\nDulexi Vilera\nCarlos Zeballos\nCarlos Avalos\nGerver Torres')
end()

begin('Contexto','Cómo opera el estudio',
      'El parcial estimó unas 216 reservas al mes. El local trabaja de lunes a sábado de nueve a diecinueve horas. Las dos cabinas de pestañas atienden en paralelo y la tercera estación se dedica a cejas y labios.',
      'Estudio de belleza en Lima · pestañas, cejas y labios')
for x, heading, body in [(48,'216 reservas al mes','Estimación del parcial para 24 días operativos.'),(342,'3 estaciones','Dos cabinas de pestañas y una estación de cejas y labios.'),(636,'20 % de anticipo','El personal verifica el pago antes de confirmar el turno.')]:
    card(x,166,276,177,heading,body)
text('Atención · lunes a sábado · 09:00 a 19:00 · hora de Lima',49,397,855,23,'serif')
end()

begin('Problemática','Del mensaje a la hoja de cálculo',
      'Describe el flujo que se documentó en el parcial. Una persona recibe la solicitud, busca horario y verifica el anticipo. El registro queda en una hoja local. En alta demanda, dos solicitudes pueden competir por el mismo turno.')
for i,(label,body) in enumerate([
 ('01 · Entrada','Solicitudes por WhatsApp e Instagram.'),('02 · Coordinación','Horario y pago revisados manualmente.'),('03 · Registro','Agenda e historial en una hoja local.')]):
    card(48+i*294,139,276,136,label,body)
rect(48,305,864,130,pink)
text('Dónde falla el proceso',67,322,790,22,'serif')
text('Demoras fuera de horario · citas duplicadas · anticipos difíciles de rastrear',68,363,817,19)
text('Acceso desde un equipo · riesgo de pérdida · búsquedas lentas',68,397,817,17,'body',muted)
end()

begin('Alcance','Qué entrega el proyecto',
      'El alcance se concentra en reservas y control de anticipos. Explica que el pago y su validación se mantienen fuera del sistema bancario. El cliente sube evidencia y el personal decide. La importación admite citas históricas ya atendidas.')
card(48,151,423,299,'INCLUIDO','Catálogo y horarios por estación\nReserva y cálculo del 20 %\nComprobantes y revisión manual\nAgenda, historial e importación CSV')
card(489,151,423,299,'FUERA DEL ALCANCE','Pasarela y validación bancaria\nIntegraciones con redes sociales\nAplicación móvil nativa\nReportes avanzados')
end()

begin('Estrategia','Refactor del proceso de reservas',
      'Explica por qué se eligió Refactor. La coordinación de agenda pasa a una app propia con datos persistentes. Se conserva la revisión humana. La retención de 120 minutos es un supuesto configurable y vence como máximo al inicio de la cita.')
for i,(a,b) in enumerate([('Elegir','Catálogo y disponibilidad'),('Reservar','Turno retenido'),('Adjuntar','Archivo en revisión'),('Confirmar','Aprobación del personal')]):
    node(48+i*221,172,200,89,a,b,pink if i in [0,3] else paper)
    if i<3:
        rule(248+i*221,216,269+i*221,216,accent)
text('Retención propuesta · 120 minutos configurables',49,316,850,27,'serif')
text('Cancelar o vencer la reserva libera el turno. El comprobante queda en revisión hasta la decisión del personal.',49,373,840,19)
end()

begin('Arquitectura física · AWS','Cómo corre la solución en AWS',
      'Recorre la petición. El usuario entra por HTTPS a CloudFront, que entrega al balanceador por HTTP con una cabecera secreta. El ALB solo acepta tráfico de la red de CloudFront y envía las rutas de anticipos al puerto 8081 y el resto al 8080. Cada EC2 corre los dos microservicios en Docker. Aurora vive en subredes privadas y solo acepta conexiones del grupo de seguridad de las EC2. Los comprobantes van a S3 por un endpoint gateway, sin NAT. El perfil demo usa una EC2 y un escritor; el objetivo duplica EC2 y añade la réplica.',
      'us-east-1 · VPC 10.40.0.0/16 · dos zonas de disponibilidad · Terraform')
node(48,140,150,58,'Usuarios','Navegador · HTTPS')
node(222,140,170,58,'CloudFront','HTTPS · caché',pink)
rect(410,128,502,292,paper,line)
text('VPC · SUBREDES PÚBLICAS Y PRIVADAS EN 2 AZ',424,136,470,10,'bold',accent)
node(430,154,462,56,'Application Load Balancer','/api/anticipos/* → :8081 · resto → :8080',pink)
node(430,234,225,58,'EC2 AZ a · Docker','reservas + anticipos')
node(667,234,225,58,'EC2 AZ b · Docker','objetivo · ASG de 2 a 4')
node(430,318,225,58,'Aurora escritor','subred privada · :5432')
node(667,318,225,58,'Aurora réplica','objetivo · failover')
text('Endpoint gateway S3 · sin NAT',430,392,460,12,'bold',muted)
rule(198,169,222,169,accent)
rule(392,169,430,180,accent)
rule(542,210,542,234,accent)
rule(779,210,779,234,accent)
rule(542,292,542,318,accent)
rule(655,347,667,347,accent)
node(48,234,344,58,'Amazon S3 · comprobantes','privado · versionado · cifrado')
node(48,318,344,58,'GitHub Actions → ECR → SSM','despliegue por SHA con OIDC')
rule(430,263,392,263,accent)
text('Secrets Manager · CloudWatch Logs · ECR · Systems Manager · IAM de mínimo privilegio',49,434,862,15,'bold',accent)
text(('Desplegado: perfil demo con 1 EC2 y Aurora escritor.' if D else 'Definido en Terraform: perfil demo con 1 EC2 y Aurora escritor.')+' Perfil objetivo: 2 a 4 EC2 y réplica.',49,462,862,14,'body',muted)
end()

begin('Entregable · diagrama físico','Diagrama de arquitectura física',
      'Este es el diagrama físico entregado. Muestra subredes con su rango CIDR, zonas de disponibilidad, puertos, grupos de seguridad, sistema operativo y tamaño de instancia. El archivo en alta resolución está en docs/diagrama del repositorio para ampliarlo durante la exposición.')
picture(DIAGRAM,48,98,600,396)
card(668,112,244,372,'DETALLE','Puertos 443, 80, 8080, 8081 y 5432\nCIDR por subred\nGrupos de seguridad encadenados\nAmazon Linux 2023 y Docker\nEn línea punteada, lo que solo existe en el perfil objetivo')
end()

begin('Implementación','Dos servicios, dos responsabilidades',
      'Aclara que reservas y anticipos son servicios diferentes. En el objetivo AWS, cada EC2 ejecutaría una copia de cada servicio. Una respuesta perdida se reintenta a partir de un evento persistido. Reservas reconoce el identificador y evita confirmar dos veces.')
card(48,144,424,204,'RESERVAS','Estaciones, turnos y catálogo\nSesiones, agenda e historial\nEsquema PostgreSQL propio')
card(488,144,424,204,'ANTICIPOS','Archivos y decisiones de revisión\nEventos persistentes y reintentos\nEsquema PostgreSQL propio')
rect(48,374,864,72,pink)
text('Si se pierde la respuesta, se reintenta el mismo evento y se conserva una sola confirmación.',66,391,830,19)
end()

begin('Servicios AWS','Componentes base utilizados',
      'Relaciona cada servicio visto en clase con su función. CloudFront y el ALB forman la entrada. EC2 con Auto Scaling ejecuta los contenedores. Aurora PostgreSQL guarda los datos y S3 los archivos. ECR, Systems Manager, Secrets Manager, IAM y CloudWatch cubren la operación. Todo se crea con Terraform.',
      'Aprovisionados con Terraform en la cuenta AWS del equipo' if D else 'Definidos como código en Terraform, listos para aplicar')
items=[('CloudFront','Entrada HTTPS global y caché de /assets/*'),('VPC + ALB','2 AZ, subredes públicas y privadas, ruteo por microservicio'),('EC2 + Auto Scaling','t3.small · Amazon Linux 2023 · Docker'),
       ('Aurora PostgreSQL','Serverless v2 · privada · TLS · cifrada'),('Amazon S3','Comprobantes privados y versionados'),('Amazon ECR','Imágenes inmutables etiquetadas por SHA'),
       ('Systems Manager','Run Command y Parameter Store, sin SSH'),('Secrets Manager + IAM','Claves fuera del código, mínimo privilegio'),('CloudWatch Logs','Contenedores y PostgreSQL, 30 días')]
for i,(a,b) in enumerate(items):
    x=48+(i%3)*294; y=128+(i//3)*112
    rect(x,y,276,100,pink if i in (0,3) else paper,line)
    text(a,x+15,y+14,246,15,'bold',accent)
    text(b,x+15,y+42,246,13)
end()

begin('Automatización','Del commit a AWS',
      'Cada push ejecuta la verificación en GitHub Actions: tipos, build, pruebas de reglas y pruebas de integración con Docker Compose. El flujo de despliegue obtiene credenciales temporales por OIDC, publica las dos imágenes en ECR con el SHA del commit y usa Systems Manager para migrar la base y reemplazar los contenedores. No hay claves de AWS guardadas en GitHub.')
steps=[('git push','Rama main en GitHub'),('CI','check, build, pruebas y e2e con Compose'),('OIDC','Rol temporal, sin claves guardadas'),('ECR','Imágenes por SHA del commit'),('SSM','Migración y despliegue host por host')]
for i,(a,b) in enumerate(steps):
    node(48+i*177,140,156,104,a,b,pink if i in (0,4) else paper)
    if i<4:
        rule(204+i*177,192,225+i*177,192,accent)
card(48,282,424,168,'INFRAESTRUCTURA COMO CÓDIGO','terraform plan y apply crean VPC, ALB, ASG, Aurora, S3, CloudFront, IAM y secretos.')
card(488,282,424,168,'VOLVER ATRÁS','infra/deploy.sh con un SHA anterior. Una EC2 nueva lee el SHA activo de Parameter Store.')
end()

begin('Evidencia real · cliente','Catálogo y horario',
      'Muestra el catálogo con nombre, precio y duración. El cliente elige una fecha y un turno disponible. Los precios que se ven son ficticios. El sistema verifica de nuevo la disponibilidad al registrar la solicitud.')
image('01-catalogo-horario',48,118,655,363)
card(722,175,190,169,'QUÉ OBSERVAR','Servicio de demo, turno elegido e importes calculados al pie.')
end()

begin('Evidencia real · cliente','Reserva y anticipo del 20 %',
      'En el servicio ficticio de 89 soles con 3 céntimos, el 20 por ciento redondeado es 17 soles con 81 céntimos. El cálculo se realiza en céntimos enteros. El sistema entrega un código privado, oculto en la captura.')
exhibit('01 · SOLICITUD REGISTRADA','02-reserva-anticipo',48,123,420,325)
exhibit('02 · ESTADO TRAS LA REVISIÓN','07-estado-confirmado',492,123,420,325)
text('Ejemplo de demo · S/ 89,03 total · S/ 17,81 de anticipo · S/ 71,22 de saldo',49,462,860,15,'bold',accent)
end()

begin('Evidencia real · comprobantes','Subir el PDF deja la cita pendiente',
      'El PDF usado es ficticio. La carga deja el anticipo en revisión y la cita pendiente. El código de consulta se enmascaró antes de tomar la captura.')
image('03-comprobante-recibido',48,116,504,359)
card(580,155,332,233,'LO QUE VE EL CLIENTE','Comprobante recibido. Anticipo en revisión. Cita pendiente hasta la decisión del personal.')
text('PDF, JPG y PNG · máximo 5 MiB',580,406,332,16,'bold',accent)
end()

begin('Evidencia real · personal','La aprobación es manual',
      'El personal descarga el comprobante desde una sesión con permiso y registra su decisión. La aplicación conserva la observación. Al aprobar, el servicio de reservas confirma la cita.')
image('05-revision-manual',48,120,864,340)
text('La persona autorizada puede aprobar o rechazar, dejando observaciones.',49,464,860,16,'bold',accent)
end()

begin('Evidencia real · personal','Agenda administrativa',
      'La agenda filtra por fecha, estado y cliente. Abre el detalle de una cita para revisar el anticipo y gestionar el turno. Todos los nombres de esta captura corresponden a datos ficticios.')
image('04-agenda',48,120,864,345)
text('Filtros por fecha, estado y cliente. Turnos identificados por estación.',49,467,860,16,'bold',accent)
end()

begin('Evidencia real · personal','Detalle e historial de la cita',
      'En el historial aparece quién confirmó la cita y cuándo. La reprogramación valida disponibilidad en la nueva hora. Si cancelas, el turno queda libre.')
image('06-historial',48,120,864,345)
text('La misma ficha permite reprogramar o cancelar y consultar los cambios.',49,467,860,16,'bold',accent)
end()

begin('Datos y seguridad','Qué protege cada capa',
      'Explica que los usuarios del negocio entran mediante la autenticación de la aplicación. IAM se reserva para permisos de recursos AWS. La encargada gestiona citas y anticipos. La administradora también puede editar el catálogo e importar CSV. Un código opaco autoriza al cliente a consultar su propia reserva.')
card(48,142,276,251,'USUARIOS','Sesión revocable del personal. Roles de administradora y encargada. Código privado de consulta del cliente.')
card(342,142,276,251,'DATOS Y ARCHIVOS','Sesiones y datos en PostgreSQL. Descarga autorizada. Restricción de exclusión para evitar cruces por estación.')
card(636,142,276,251,'AWS · DESPLEGADO' if D else 'AWS · CONFIGURADO','ALB solo desde CloudFront con cabecera secreta. Aurora privado. S3 sin acceso público.')
text('En AWS los comprobantes se guardan en S3; en local, S3Mock reproduce la misma API.',49,428,860,17,'body',muted)
end()

begin('Validación','Qué se comprobó',
      'Distingue tres grupos. Las pruebas locales cubren concurrencia, roles, importación, reinicio y pérdida de un acuse. GitHub Actions repite la verificación en cada push. '+('En AWS se comprobó la URL pública de CloudFront, los destinos sanos del balanceador y el flujo completo con datos ficticios, incluida la carga del comprobante a S3. ' if D else 'Terraform valida la infraestructura; el apply quedó pendiente del acceso a la cuenta AWS. ')+'Failover y restauración quedan para el perfil objetivo.')
card(48,143,276,270,'DOCKER · LOCAL','Concurrencia por estación\nRoles y CSV repetido\nPersistencia tras reinicio\nReintento de confirmación')
card(342,143,276,270,'GITHUB ACTIONS','Tipos y build\nPruebas de reglas\nE2E con Compose\nterraform validate')
if D:
    card(636,143,276,270,'AWS · DESPLEGADO','HTTPS en CloudFront\nDestinos sanos en el ALB\nReserva, PDF en S3 y aprobación')
    text('URL pública · '+APP_URL,49,447,857,15,'bold',accent)
else:
    card(636,143,276,270,'AWS · PENDIENTE','terraform validate correcto\nApply sujeto al acceso a la cuenta\nBalanceo y failover por medir')
    text('Demo en vivo · Docker Compose con los mismos contenedores que usará EC2.',49,447,857,15,'bold',accent)
end()

begin('Costos operativos','Resumen de costos en AWS',
      'El cálculo usa 720 horas en Norte de Virginia y 0,5 ACU media por instancia Aurora. El perfil objetivo tiene dos EC2 y réplica. El perfil demo tiene una EC2 y un escritor y cuesta unos 13 centavos por hora. CloudFront entra en la capa gratuita para este volumen. Aurora es el mayor costo. Las cifras son estimaciones según tarifas públicas, no facturas. Detalle y fuentes en docs/costos.md.',
      'Estimación mensual en USD · us-east-1 · 720 horas · tarifas públicas de AWS')
rows=[('EC2 / EBS','29,95 / 3,20','14,98 / 1,60'),('ALB + LCU','16,49','16,49'),
      ('Aurora escritor / lector','43,20 / 43,20','43,20 / 0,00'),('Aurora almacenamiento + I/O','1,20','1,20'),
      ('S3 / CloudFront','0,13 / 0,00','0,13 / 0,00'),('IPv4 públicas','14,40','10,80'),
      ('Logs / ECR / secretos','0,53 / 0,20 / 1,20','0,53 / 0,20 / 1,20'),
      ('Transferencia regional','0,10','0,10'),('TOTAL MENSUAL','153,80','90,43')]
for i,r in enumerate([('Componente','Objetivo','Demo desplegada' if D else 'Demo reducida')]+rows):
    y=137+i*28
    rect(48,y,864,27,pink if i in (0,9) else (paper if i%2 else cream))
    for x,w,v in zip([61,454,682],[380,200,210],r):
        text(v,x,y+5,w,13,'bold' if i in (0,9) else 'body')
text('Por día · US$5,13 objetivo · US$3,01 demo. Por año · US$1.845,60 objetivo · US$1.085,16 demo.',49,427,863,13,'body',muted)
text('Aurora concentra el 57 % del objetivo. Sin NAT gracias al endpoint gateway de S3.',49,456,863,14,'bold',accent)
end()

begin('Cierre','Limitaciones y recomendaciones',
      'Cierra con las limitaciones honestas del perfil demo y las recomendaciones para pasar a producción. Luego abre la aplicación y haz la demo con datos ficticios: reservar, adjuntar el PDF, aprobar desde el personal y consultar el estado confirmado.')
card(48,128,424,252,'LIMITACIONES','Demo con una EC2 y un escritor: sin alta disponibilidad. Sin dominio propio ni pasarela de pago. Failover y restauración no medidos.' if D else 'Despliegue en AWS pendiente del acceso a la cuenta. Sin dominio propio ni pasarela de pago. Failover y restauración no medidos.')
card(488,128,424,252,'RECOMENDACIONES','Perfil objetivo en producción. Dominio con ACM y WAF. Alarmas y AWS Budgets. Savings Plans cuando la carga sea estable.')
rect(48,398,864,82,pink)
text('Demo en vivo · '+(APP_URL if D else 'Docker Compose · http://localhost:8080'),70,412,818,19,'bold')
text('Reservar · adjuntar · aprobar · consultar',70,446,818,17,'serif')
end()

prs.save(HERE/f'{NAME}.pptx')
pdf.save()
print(f'{len(prs.slides)} diapositivas con notas en formato 16:9')
