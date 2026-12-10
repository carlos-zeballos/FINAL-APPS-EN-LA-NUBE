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
    slide.notes_slide.notes_text_frame.text = note
    notes.append((title, note))
    rect(0,0,960,540,cream)
    text(section.upper(), 48, 27, 800, 11, 'bold', accent)
    text(title, 48, 50, 860, 35, 'serif')
    if subtitle:
        text(subtitle, 49, 102, 860, 14, 'body', muted)
    rule(48, 500, 912, 500)
    text('NAO LASH STUDIO   /   IDAT', 48, 511, 320, 10, 'bold', muted)
    text(f'{len(prs.slides):02d} / 18', 865, 511, 48, 10, 'bold', muted)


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


def exhibit(label, file, x, y, w, h):
    text(label,x+4,y,w-8,12,'bold',accent)
    image(file,x+4,y+21,w-8,h-21)


def node(x,y,w,h,label,caption,fill=paper):
    rect(x,y,w,h,fill,line)
    text(label,x+12,y+9,w-24,15,'bold')
    text(caption,x+12,y+31,w-24,12,'body',muted)


begin('Proyecto final · 2026','Nao Lash Studio',
      'Presenta el caso de Nao Lash Studio, un estudio de belleza de Lima. Indica que la demostración funciona en Docker y que la infraestructura AWS se preparó con Terraform para una fase posterior.')
rect(48,130,529,329,pink)
text('Reservas y control\nde anticipos',73,153,462,45,'serif')
text('Desarrollo de Aplicaciones en la Nube',75,285,470,20,'bold')
text('Docente · Ing. Alberto Velásquez',75,322,460,17)
text('IDAT · Examen final',75,398,450,15,'bold',accent)
card(605,130,307,329,'EQUIPO','Kenny Tejada\nDulexi Rivera\nCarlos Zeballos\nCarlos Avalos\nKepler Perez')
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

begin('Arquitectura física · operativa','Dónde corre la demostración',
      'La aplicación corre en la Mac con Docker Compose. Cloudflare Quick Tunnel da una URL HTTPS temporal. Nginx dirige las rutas al servicio correspondiente. PostgreSQL y el emulador S3 conservan datos con volúmenes separados.',
      'Verificado localmente y accesible por un túnel HTTPS temporal')
node(48,144,234,74,'Navegador','Cliente y personal')
node(363,144,234,74,'Cloudflare Quick Tunnel','HTTPS público y temporal',pink)
node(678,144,234,74,'Nginx en la Mac','Entrada a Docker Compose')
rule(282,181,363,181,accent)
rule(597,181,678,181,accent)
rect(48,249,864,201,paper,line)
text('DOCKER COMPOSE · MAC',64,260,450,11,'bold',accent)
rule(795,218,795,283,accent)
rule(252,283,795,283,accent)
rule(252,283,252,291,accent)
rule(702,283,702,291,accent)
node(72,291,360,59,'Reservas + frontend React','API de catálogo, turnos y sesiones')
node(522,291,360,59,'Anticipos','API de comprobantes y revisión')
rule(432,320,522,320,accent)
node(72,371,360,59,'PostgreSQL','Datos y sesiones · volumen local')
node(522,371,360,59,'S3Mock','Comprobantes · volumen local')
rule(252,350,252,371)
rule(702,350,702,371)
rule(560,350,409,371,accent)
end()

begin('Implementación','Dos servicios, dos responsabilidades',
      'Aclara que reservas y anticipos son servicios diferentes. En el objetivo AWS, cada EC2 ejecutaría una copia de cada servicio. Una respuesta perdida se reintenta a partir de un evento persistido. Reservas reconoce el identificador y evita confirmar dos veces.')
card(48,144,424,204,'RESERVAS','Estaciones, turnos y catálogo\nSesiones, agenda e historial\nEsquema PostgreSQL propio')
card(488,144,424,204,'ANTICIPOS','Archivos y decisiones de revisión\nEventos persistentes y reintentos\nEsquema PostgreSQL propio')
rect(48,374,864,72,pink)
text('Si se pierde la respuesta, se reintenta el mismo evento y se conserva una sola confirmación.',66,391,830,19)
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
card(636,142,276,251,'AWS · CONFIGURADO','Roles IAM, grupos de seguridad, Aurora privado y bucket S3 con acceso público bloqueado.')
text('En la demo, S3Mock reproduce la API de almacenamiento de objetos.',49,428,860,17,'body',muted)
end()

begin('Arquitectura física · AWS','Infraestructura objetivo en AWS',
      'La cuenta AWS se conectó y Terraform pasó la validación local. Los recursos todavía están pendientes de provisión. El ALB requiere un certificado ACM y un dominio validado. En condiciones normales el ASG mantiene dos EC2 y puede escalar a cuatro. La réplica de Aurora se preparó para promoción y falta probarla.',
      'us-east-1 · Terraform validado · despliegue y pruebas AWS pendientes')
rect(48,130,864,292,paper,line)
text('VPC · DOS ZONAS DE DISPONIBILIDAD',63,143,815,11,'bold',accent)
node(345,164,270,58,'ALB + ACM','HTTPS y rutas por microservicio',pink)
node(68,250,373,61,'AZ 1 · EC2 Docker','Auto Scaling Group · reservas + anticipos')
node(520,250,373,61,'AZ 2 · EC2 Docker','Auto Scaling Group · reservas + anticipos')
rule(405,222,255,250,accent)
rule(555,222,704,250,accent)
node(68,340,373,61,'Aurora · escritor','Subred privada · PostgreSQL TLS')
node(520,340,373,61,'Aurora · réplica lectora','Subred privada · promoción por verificar')
rule(255,311,255,340)
rule(704,311,385,340)
rule(441,369,520,369,accent)
text('S3 privado versionado · ECR · SSM · CloudWatch · Secrets Manager',49,432,862,16,'bold',accent)
text('GitHub Actions preparado para construir, publicar y desplegar imágenes por SHA.',49,463,863,14,'body',muted)
end()

begin('Validación','Qué se comprobó',
      'Distingue tres grupos. Las pruebas locales cubren concurrencia, roles, importación, reinicio y pérdida de un acuse. Por el enlace público se subió y descargó un PDF, se compararon sus bytes y se comprobó la denegación sin sesión. La cuenta y Terraform se validaron, mientras que balanceo, failover y restauración siguen pendientes en AWS.')
card(48,143,276,270,'DOCKER · LOCAL','Concurrencia por estación\nRoles y CSV repetido\nPersistencia tras reinicio\nReintento de confirmación')
card(342,143,276,270,'HTTPS · DEMO','Catálogo disponible\nPDF subido y recuperado intacto\nDescarga anónima rechazada')
card(636,143,276,270,'AWS · PENDIENTE','Despliegue efectivo\nPrueba de balanceo\nPromoción y restauración')
text('Las pantallas de reserva, revisión e historial se capturaron del flujo real en Chrome.',49,447,857,16,'bold',accent)
end()

begin('Costos operativos','Cuánto costaría en AWS',
      'El cálculo usa 720 horas en Norte de Virginia y 0,5 ACU media por instancia Aurora. El perfil objetivo tiene dos EC2 y réplica. El reducido tiene una sola EC2 y un escritor. Los 120,69 dólares del parcial omitían ALB, IPv4 y cargos operativos. Las cifras son estimaciones según tarifas públicas y supuestos, no facturas. AWS consultado el 30 de noviembre de 2026. Fuentes: https://aws.amazon.com/ec2/pricing/on-demand/ · https://aws.amazon.com/ebs/pricing/ · https://aws.amazon.com/elasticloadbalancing/pricing/ · https://aws.amazon.com/rds/aurora/pricing/ · https://aws.amazon.com/vpc/pricing/ · https://aws.amazon.com/s3/pricing/ · https://aws.amazon.com/cloudwatch/pricing/ · https://aws.amazon.com/ecr/pricing/ · https://aws.amazon.com/secrets-manager/pricing/',
      'Estimación mensual en USD · us-east-1 · 720 horas · tarifas consultadas el 30/11/2026')
rows=[('EC2 / EBS','29,95 / 3,20','14,98 / 1,60'),('ALB + LCU','16,49','16,49'),
      ('Aurora escritor / lector','43,20 / 43,20','43,20 / 0,00'),('Aurora almacenamiento + I/O','1,20','1,20'),
      ('S3 + solicitudes','0,13','0,13'),('IPv4 públicas','14,40','10,80'),
      ('Logs / ECR / secretos','0,53 / 0,20 / 1,20','0,53 / 0,20 / 1,20'),
      ('Transferencia regional','0,10','0,10'),('TOTAL ESTIMADO','153,80','90,43')]
for i,r in enumerate([('Componente','Objetivo','Reducido')]+rows):
    y=137+i*28
    rect(48,y,864,27,pink if i in (0,9) else (paper if i%2 else cream))
    for x,w,v in zip([61,454,682],[380,200,210],r):
        text(v,x,y+5,w,13,'bold' if i in (0,9) else 'body')
text('Respaldos dentro de cuota y salida a Internet dentro del tramo incluido · US$0 estimados.',49,427,863,13,'body',muted)
text('Parcial · US$120,69 históricos. Demo actual en la Mac · sin recursos AWS aprovisionados.',49,456,863,14,'bold',accent)
end()

begin('Cierre · demostración','Pasemos al sistema',
      'Presenta la demostración con datos ficticios. Abre la URL temporal, escoge un horario, crea una reserva, sube el PDF y muestra su estado pendiente. Entra en una ventana del personal, aprueba y vuelve a consultar. Cierra explicando que el túnel depende de la Mac y que el despliegue AWS requiere DNS, aprobación de costos y pruebas posteriores.')
rect(48,135,864,110,pink)
text('Reservar · adjuntar · aprobar · consultar',70,164,818,33,'serif')
card(48,277,424,157,'LIMITACIONES','La URL temporal depende de la Mac, Docker y el túnel. La infraestructura AWS sigue pendiente de despliegue.')
card(488,277,424,157,'PRÓXIMA ETAPA','Validar DNS y costos. Probar balanceo, promoción y restauración en AWS antes de usar datos reales.')
end()

prs.save(HERE/f'{NAME}.pptx')
pdf.save()
print(f'{len(prs.slides)} diapositivas con notas en formato 16:9')
