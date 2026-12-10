# Despliegue en AWS

## Requisitos

- Cuenta AWS autorizada, AWS CLI v2 y Terraform. Operador con permisos para VPC, EC2/ASG, ALB, RDS, S3, ECR, Secrets Manager, SSM, CloudWatch e IAM. Configura un backend de estado protegido y con bloqueo si comparten el despliegue. El estado contiene metadatos de la infraestructura.
- Dominio controlado por el operador y certificado público ACM emitido en `us-east-1`. El certificado debe cubrir el nombre que se dirija al ALB por DNS.
- Repositorio GitHub y un entorno protegido llamado `aws`, limitado a la rama de entrega y a revisores autorizados. Para OIDC usa el proveedor de identidad GitHub de la cuenta y pasa su ARN al módulo. Si aún no existe, regístralo con audiencia `sts.amazonaws.com`. Terraform puede crear el rol restringido a ese repositorio y entorno. [Guía oficial de GitHub OIDC en AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws).

## Usar una cuenta nueva

Autentícate con credenciales temporales en un perfil dedicado. Con IAM Identity Center configurado, ejecuta `aws configure sso --profile nao-nueva` y `aws sso login --profile nao-nueva`. Verifica la identidad con `aws sts get-caller-identity --profile nao-nueva` y compara los 12 dígitos de `Account` con la cuenta nueva en la consola. Usa un estado Terraform propio para esa cuenta. [Autenticación de AWS CLI con IAM Identity Center](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html).

## Crear la infraestructura

Ejecuta el plan con el perfil elegido y las variables requeridas. Define `NAO_AWS_ACCOUNT_ID` con los 12 dígitos verificados en la consola. Terraform rechazará credenciales de otra cuenta. Usa nombres distintos y estados distintos si necesitas mantener los dos perfiles al mismo tiempo.

```sh
terraform -chdir=infra init
terraform -chdir=infra validate
AWS_PROFILE=nao-nueva terraform -chdir=infra plan -var-file=demo.tfvars \
  -var "expected_account_id=$NAO_AWS_ACCOUNT_ID" \
  -var "certificate_arn=$ACM_CERTIFICATE_ARN" \
  -var "github_repository=$GITHUB_REPOSITORY" \
  -var "github_oidc_provider_arn=$GITHUB_OIDC_PROVIDER_ARN" -out=nao.tfplan
```

Después de revisar costos y obtener autorización para crear recursos, aplica el plan con `AWS_PROFILE=nao-nueva terraform -chdir=infra apply nao.tfplan`. Para el diseño base del parcial usa `objetivo.tfvars`. Si AWS requiere una versión explícita de Aurora PostgreSQL 16, consulta las versiones de Aurora Serverless disponibles en la región y fija `engine_version` en el plan. [Compatibilidad regional de Aurora Serverless](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.Aurora_Fea_Regions_DB-eng.Feature.ServerlessV2.html). Crea el registro DNS hacia la salida `alb_dns`.

## Configurar y publicar

1. Carga los valores mediante Secrets Manager. Usa la consola o un archivo local protegido y fuera de Git. Rellena las claves del marcador siguiente con valores propios.
   
   | Secreto de Terraform | Claves JSON |
   |---|---|
   | `runtime_secret` | `RESERVAS_DB_PASSWORD`, `ANTICIPOS_DB_PASSWORD` (alfanuméricas, guion o guion bajo, mínimo 12 caracteres), `INTERNAL_KEY` (mismo conjunto, 32 o más) y `HOLD_MINUTES` (número opcional) |
   | `staff_bootstrap_secret` | `ADMIN_PASSWORD`, `ENCARGADA_PASSWORD` (mínimo 12 caracteres), y `SEED_DEMO` (booleano, por defecto falso) |
   
   Aurora genera y administra el secreto del usuario migrador. El script de bootstrap nunca escribe los valores en logs. Las cuentas se insertan una sola vez. Para rotar una contraseña de personal se requiere sustituir su hash y revocar sus sesiones mediante un procedimiento administrativo.
2. En GitHub, configura las variables de entorno `AWS_DEPLOY_ROLE_ARN` y `DEPLOYMENT_NAME` con las salidas `github_deploy_role_arn` y `deployment_name`. El flujo usa un token de identidad de corta duración. No requiere claves AWS en GitHub.
3. Tras el bootstrap de EC2 y el registro de las instancias en SSM, ejecuta **Publicar y desplegar** desde GitHub Actions. Verifica y publica las dos imágenes con SHA inmutable. SSM lanza un único contenedor de migración con un bloqueo en PostgreSQL. Luego registra el SHA activo y despliega un host a la vez, comprobando ambos grupos de destino. Un host nuevo lee el SHA de SSM y arranca las mismas imágenes. El perfil de una instancia tiene interrupción durante el reemplazo de contenedores.
4. Comprueba la URL HTTPS, los dos grupos de destino, CloudWatch y el flujo con datos ficticios. Para volver a un SHA publicado, ejecuta `infra/deploy.sh NOMBRE SHA` con permisos de entrega tras verificar compatibilidad hacia atrás del esquema. Antes de ampliar el esquema usa migraciones aditivas, luego publica código compatible y elimina columnas solo en una entrega posterior.

## Operación

- CloudWatch conserva logs de aplicación y PostgreSQL durante 30 días. Los health checks confirman el acceso a las tablas respectivas. En AWS la disponibilidad de S3 se verifica con un flujo de carga y descarga.
- Verifica recuperación de un punto en el tiempo en un clúster restaurado y promoción de la réplica antes de hacer afirmaciones operativas sobre el perfil objetivo. Esas pruebas requieren una cuenta y autorización de costos.
- Para apagar una demostración temporal, revisa primero el ASG para evitar que reponga instancias. Conserva los datos que necesites y planifica la eliminación de ALB, Aurora, volúmenes, registros y demás componentes. Los buckets versionados y repositorios ECR con contenido requieren vaciado intencional antes de eliminarse. El perfil objetivo incluye protección de eliminación y una instantánea final.
