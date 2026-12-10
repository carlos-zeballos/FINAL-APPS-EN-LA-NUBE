# Arquitectura física

```mermaid
flowchart TB
  Browser["Cliente y personal · navegador HTTPS"] --> CF["CloudFront · HTTPS *.cloudfront.net"]
  CF -->|"HTTP 80 + cabecera secreta"| ALB
  Actions["GitHub Actions · OIDC"] --> ECR["ECR · dos repositorios"]
  Actions --> SSM["Systems Manager · migración y entrega"]
  subgraph Region["AWS us-east-1"]
    subgraph VPC["VPC · dos zonas de disponibilidad"]
      ALB["ALB público · solo desde CloudFront · subred pública por AZ"]
      ASG["Auto Scaling Group · 2 a 4 EC2 en objetivo"]
      subgraph AZ1["AZ 1"]
        EC1["EC2 · subred pública<br/>Docker reservas :8080 y anticipos :8081"]
        DB1["Aurora escritor · subred privada"]
      end
      subgraph AZ2["AZ 2"]
        EC2["EC2 · subred pública<br/>Docker reservas :8080 y anticipos :8081"]
        DB2["Aurora lector de failover · subred privada"]
      end
      ALB -->|"Ruta de cada servicio y health checks"| EC1
      ALB -->|"Ruta de cada servicio y health checks"| EC2
      ASG -. administra .-> EC1
      ASG -. administra .-> EC2
      EC1 -->|"PostgreSQL TLS · endpoint escritor"| DB1
      EC2 -->|"PostgreSQL TLS · endpoint escritor"| DB1
      DB1 ---|"Clúster Aurora"| DB2
      EC1 --> VPCE["Endpoint gateway de S3"]
      EC2 --> VPCE
    end
    VPCE --> S3["S3 privado · comprobantes versionados"]
    SM["Secrets Manager · runtime, personal y Aurora"]
    CW["CloudWatch Logs · Docker y PostgreSQL"]
  end
  SSM --> ASG
  ECR --> ASG
  SM --> ASG
  ASG --> CW
  DB1 --> CW
```

- **Objetivo.** Dos EC2 base, una en cada AZ en condiciones normales, con escalamiento hasta cuatro. Aurora tiene un escritor y una réplica en distintas zonas. Ambos servicios usan el endpoint escritor para garantizar lecturas consistentes en el flujo de reserva y revisión. La réplica permite promoción ante una falla. Falta medir tiempos de recuperación en AWS.
- **Demostración.** El mismo ALB y dos zonas de red, un host y un escritor sin réplica. La pérdida de cualquiera de esas instancias interrumpe la aplicación. Retención de copias de un día, frente a siete en objetivo.
- Cada EC2 ejecuta los **dos contenedores funcionalmente distintos**. El ALB dirige `/api/anticipos/*` a anticipos y el resto al frontend y reservas. Los endpoints internos se bloquean en el borde y requieren una clave compartida. En el host, anticipos llama a reservas por loopback. En Compose, usa la red interna.
- CloudFront termina HTTPS con su certificado administrado, de modo que no se necesita dominio propio, y cachea `/assets/*`. Entrega al ALB por HTTP con una cabecera secreta; el grupo de seguridad del ALB solo admite la lista de prefijos de origen de CloudFront. Con un dominio y certificado ACM, la variable `certificate_arn` activa además HTTPS en el ALB. Los grupos de seguridad permiten tráfico de aplicación únicamente desde el ALB, y PostgreSQL únicamente desde el grupo EC2. Los hosts no reciben SSH. EC2 usa IPv4 pública para HTTPS saliente a AWS y repositorios del sistema. El gateway S3 evita NAT. Los comprobantes se descargan a través de anticipos solo durante una sesión autorizada.
- El rol de instancia es compartido en el host y se limita a los recursos del proyecto. Reservas usa red Docker con IMDSv2 limitado a un salto. Anticipos usa red del host para obtener el rol S3. El host y anticipos pertenecen a la misma frontera de confianza de IAM. Los usuarios del estudio se autentican en la aplicación.
- **Local.** Navegador → Nginx en `127.0.0.1:8080` → contenedores Node. PostgreSQL y S3Mock usan volúmenes separados. El servicio de migraciones se ejecuta una vez antes de levantar la aplicación. S3Mock reproduce la API y la persistencia local. El control de acceso del bucket, el cifrado y el versionamiento se configuran para S3 real en Terraform.
