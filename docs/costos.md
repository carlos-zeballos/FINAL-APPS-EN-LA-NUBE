# Resumen de costos (USD)

| Concepto | Perfil objetivo (producción) | Perfil demo (desplegado) |
|---|---:|---:|
| Costo operativo mensual estimado | **US$153,80** | **US$90,43** |
| Costo por hora (720 h) | US$0,21 | US$0,13 |
| Costo por día | US$5,13 | US$3,01 |
| Costo anual estimado | US$1.845,60 | US$1.085,16 |

El costo operativo es el gasto recurrente cuando la aplicación entra en operación. Los componentes de mayor peso son Aurora (57 % del objetivo), EC2 con EBS (22 %) y el balanceador junto con las IPv4 públicas (20 %). CloudFront, IAM, el endpoint de S3 y el proveedor OIDC no generan cargo en este volumen.

# Estimación mensual en USD

**Región** us-east-1, Norte de Virginia. **Fecha de consulta** 30 de noviembre de 2026, revisada el 10 de diciembre de 2026 al incorporar CloudFront. Modelo de 720 horas (30 días), EC2 Linux On-Demand, capacidad base con escalamiento fuera de la estimación. Aurora Standard a 0,5 ACU media por instancia como escenario de baja carga. Se asumen 10 GB de volumen de base, 1 millón de I/O, 5 GB de S3 incluyendo versiones, 2.000 PUT, 20.000 GET, 2 GB de imágenes de contenedor y 1 GB de logs ingeridos y retenidos. Los importes son referencias de páginas públicas, sujetos al consumo y las tarifas de la cuenta.

| Componente | Base de cálculo | Objetivo | Demo |
|---|---|---:|---:|
| EC2 t3.small | US$0,0208/h por host × 720 × 2 o 1. [Ejemplo AWS para Norte de Virginia](https://aws.amazon.com/disaster-recovery/pricing/) | 29,95 | 14,98 |
| EBS gp3 | 20 GB × US$0,08 × 2 o 1. [AWS EBS](https://aws.amazon.com/ebs/pricing/) | 3,20 | 1,60 |
| ALB fijo | 720 × US$0,0225. [AWS ELB](https://aws.amazon.com/elasticloadbalancing/pricing/) | 16,20 | 16,20 |
| ALB capacidad | 0,05 LCU medias × 720 × US$0,008. [AWS ELB](https://aws.amazon.com/elasticloadbalancing/pricing/) | 0,29 | 0,29 |
| Aurora escritor | 0,5 ACU × 720 × US$0,12. [AWS Aurora](https://aws.amazon.com/rds/aurora/pricing/) | 43,20 | 43,20 |
| Aurora lector | 0,5 ACU × 720 × US$0,12 en objetivo. [AWS Aurora](https://aws.amazon.com/rds/aurora/pricing/) | 43,20 | 0,00 |
| Aurora almacenamiento e I/O | 10 GB × US$0,10 + 1 millón × US$0,20. [AWS Aurora](https://aws.amazon.com/rds/aurora/pricing/) | 1,20 | 1,20 |
| Aurora respaldos | Supuesto dentro de la capacidad incluida. Copias excedentes o instantáneas retenidas se cobran. [AWS Aurora](https://aws.amazon.com/rds/aurora/pricing/) | 0,00 | 0,00 |
| S3 | 5 GB × US$0,023 + PUT US$0,010 + GET US$0,008. [AWS S3](https://aws.amazon.com/s3/pricing/) | 0,13 | 0,13 |
| IPv4 públicas | 2 del ALB y 2 o 1 de EC2 × 720 × US$0,005. [AWS VPC](https://aws.amazon.com/vpc/pricing/) | 14,40 | 10,80 |
| Transferencia regional | Reserva USD 0,10 para 10 GB facturables a US$0,01/GB; depende del cruce real entre AZ y la dirección. [AWS EC2](https://aws.amazon.com/ec2/pricing/on-demand/#Data_Transfer) | 0,10 | 0,10 |
| Salida a Internet | 5 GB, suponiendo disponibilidad del tramo de 100 GB compartido por la cuenta. [AWS Aurora](https://aws.amazon.com/rds/aurora/pricing/) | 0,00 | 0,00 |
| CloudWatch Logs | 1 GB ingerido × US$0,50 + 1 GB retenido × US$0,03. [AWS CloudWatch](https://aws.amazon.com/cloudwatch/pricing/) | 0,53 | 0,53 |
| Registro ECR | 2 GB × US$0,10. [AWS ECR](https://aws.amazon.com/ecr/pricing/) | 0,20 | 0,20 |
| Secrets Manager | 3 secretos × US$0,40 + 20 llamadas × US$0,05/10.000. [AWS Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) | 1,20 | 1,20 |
| CloudFront | Entrada HTTPS pública. 5 GB de salida y menos de 1 millón de solicitudes, dentro de la capa siempre gratuita de 1 TB y 10 millones de solicitudes mensuales. [AWS CloudFront](https://aws.amazon.com/cloudfront/pricing/) | 0,00 | 0,00 |
| GitHub OIDC e IAM | Proveedor de identidad y roles sin cargo. [AWS IAM](https://aws.amazon.com/iam/) | 0,00 | 0,00 |
| NAT / endpoint gateway S3 | Sin NAT; gateway sin cargo horario ni por procesamiento. [AWS VPC](https://aws.amazon.com/vpc/pricing/) | 0,00 | 0,00 |
| **Total base estimado** | Suma de filas redondeadas | **153,80** | **90,43** |

La estimación del parcial, **US$120,69**, presupuestó EC2, EBS, cómputo y almacenamiento Aurora y S3. El modelo objetivo incrementa la estimación base en **US$33,11**, principalmente por el ALB y sus IPv4, las IPv4 de EC2 y los componentes de operación. El saldo real varía con ACU, LCU, I/O, transferencia, uso en otras regiones y consumo de versiones. Considera dominio y cargos del registrador, impuestos, tiempo de GitHub Actions y almacenamiento de estado Terraform aparte, según el proveedor y plan.

Los créditos promocionales, si la cuenta es elegible, se aplican después al consumo admitido. Los totales muestran costo normal sin descontarlos. Al detener EC2 pueden seguir cobrando EBS, Aurora, ALB, IPv4 del ALB o direcciones reservadas, copias, archivos, versiones, ECR, logs y secretos. Un ASG activo puede reemplazar automáticamente una EC2 detenida. [AWS Free Tier](https://aws.amazon.com/free/)
