terraform {
  required_version = ">= 1.9"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}
provider "aws" {
  region              = "us-east-1"
  allowed_account_ids = var.expected_account_id == null ? null : [var.expected_account_id]
  default_tags {
    tags = { Project = var.name }
  }
}
variable "expected_account_id" {
  type        = string
  default     = null
  description = "ID de la cuenta AWS autorizada para este despliegue."
  validation {
    condition     = var.expected_account_id == null || can(regex("^[0-9]{12}$", var.expected_account_id))
    error_message = "El ID de cuenta debe tener 12 dígitos."
  }
}
variable "name" {
  type    = string
  default = "nao-lash"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,21}$", var.name))
    error_message = "Usa de 3 a 22 caracteres en minúsculas, con números o guiones."
  }
}
variable "profile" {
  type    = string
  default = "demo"
  validation {
    condition     = contains(["demo", "objetivo"], var.profile)
    error_message = "Elige demo u objetivo."
  }
}
variable "certificate_arn" {
  type        = string
  default     = null
  description = "ARN de un certificado ACM en us-east-1. Sin dominio propio, CloudFront entrega HTTPS con su certificado *.cloudfront.net."
}
variable "enable_cloudfront" {
  type        = bool
  default     = true
  description = "Falso publica el ALB por HTTP directamente (cuentas nuevas sin CloudFront habilitado)."
}
variable "database" {
  type        = string
  default     = "aurora"
  description = "aurora (Serverless v2) o rds (PostgreSQL db.t4g.micro de la capa gratuita)."
  validation {
    condition     = contains(["aurora", "rds"], var.database)
    error_message = "Elige aurora o rds."
  }
}
variable "engine_version" {
  type    = string
  default = "16"
}
data "aws_availability_zones" "available" {
  state = "available"
}
data "aws_caller_identity" "current" {}
data "aws_ssm_parameter" "ami" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}
locals {
  zones    = slice(data.aws_availability_zones.available.names, 0, 2)
  count    = var.profile == "objetivo" ? 2 : 1
  max      = var.profile == "objetivo" ? 4 : 1
  registry = "${data.aws_caller_identity.current.account_id}.dkr.ecr.us-east-1.amazonaws.com"
  services = { reservas = 8080, anticipos = 8081 }
}
resource "aws_vpc" "main" {
  cidr_block           = "10.40.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true
}
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
}
resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.main.id
  cidr_block              = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index)
  availability_zone       = local.zones[count.index]
  map_public_ip_on_launch = true
}
resource "aws_subnet" "private" {
  count             = 2
  vpc_id            = aws_vpc.main.id
  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index + 10)
  availability_zone = local.zones[count.index]
}
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
}
resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}
resource "aws_vpc_endpoint" "s3" {
  vpc_id          = aws_vpc.main.id
  service_name    = "com.amazonaws.us-east-1.s3"
  route_table_ids = [aws_route_table.public.id]
}
resource "aws_security_group" "alb" {
  name   = "${var.name}-alb"
  vpc_id = aws_vpc.main.id
}
resource "aws_security_group" "app" {
  name   = "${var.name}-app"
  vpc_id = aws_vpc.main.id
}
resource "aws_security_group" "db" {
  name   = "${var.name}-db"
  vpc_id = aws_vpc.main.id
}
data "aws_ec2_managed_prefix_list" "cloudfront" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}
# Sin certificado, el ALB solo acepta HTTP desde la red de origen de CloudFront.
resource "aws_vpc_security_group_ingress_rule" "from_cloudfront" {
  count             = var.enable_cloudfront ? 1 : 0
  security_group_id = aws_security_group.alb.id
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  prefix_list_id    = data.aws_ec2_managed_prefix_list.cloudfront.id
}
resource "aws_vpc_security_group_ingress_rule" "http_public" {
  count             = var.enable_cloudfront ? 0 : 1
  security_group_id = aws_security_group.alb.id
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  cidr_ipv4         = "0.0.0.0/0"
}
resource "aws_vpc_security_group_ingress_rule" "https" {
  count             = var.certificate_arn == null ? 0 : 1
  security_group_id = aws_security_group.alb.id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}
resource "aws_vpc_security_group_egress_rule" "targets" {
  for_each                     = local.services
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.app.id
  ip_protocol                  = "tcp"
  from_port                    = each.value
  to_port                      = each.value
}
resource "aws_vpc_security_group_ingress_rule" "app" {
  for_each                     = local.services
  security_group_id            = aws_security_group.app.id
  referenced_security_group_id = aws_security_group.alb.id
  ip_protocol                  = "tcp"
  from_port                    = each.value
  to_port                      = each.value
}
resource "aws_vpc_security_group_egress_rule" "app_https" {
  security_group_id = aws_security_group.app.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}
resource "aws_vpc_security_group_egress_rule" "app_db" {
  security_group_id            = aws_security_group.app.id
  referenced_security_group_id = aws_security_group.db.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
resource "aws_vpc_security_group_ingress_rule" "db" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.app.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
resource "aws_lb" "main" {
  name                       = var.name
  load_balancer_type         = "application"
  subnets                    = aws_subnet.public[*].id
  security_groups            = [aws_security_group.alb.id]
  drop_invalid_header_fields = true
}
resource "aws_lb_target_group" "app" {
  for_each             = local.services
  name                 = "${var.name}-${each.key}"
  port                 = each.value
  protocol             = "HTTP"
  vpc_id               = aws_vpc.main.id
  deregistration_delay = 15
  health_check {
    path     = "/health"
    interval = 15
  }
}
resource "random_password" "origin" {
  length  = 40
  special = false
}
locals {
  origin_header = "X-Nao-Origin"
}
# Con certificado propio el ALB publica HTTPS; sin él, CloudFront termina TLS
# y entrega al ALB por HTTP con una cabecera secreta.
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"
  default_action {
    type = "fixed-response"
    fixed_response {
      content_type = "text/plain"
      status_code  = "403"
    }
  }
}
resource "aws_lb_listener" "https" {
  count             = var.certificate_arn == null ? 0 : 1
  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.certificate_arn
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app["reservas"].arn
  }
}
locals {
  listener_arn = var.certificate_arn == null ? aws_lb_listener.http.arn : aws_lb_listener.https[0].arn
}
resource "aws_lb_listener_rule" "internal" {
  listener_arn = local.listener_arn
  priority     = 10
  action {
    type = "fixed-response"
    fixed_response {
      content_type = "text/plain"
      status_code  = "404"
    }
  }
  condition {
    path_pattern {
      values = ["/internal", "/internal/*"]
    }
  }
}
resource "aws_lb_listener_rule" "anticipos" {
  listener_arn = local.listener_arn
  priority     = 20
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app["anticipos"].arn
  }
  condition {
    path_pattern {
      values = ["/api/anticipos/*"]
    }
  }
  dynamic "condition" {
    for_each = var.certificate_arn == null && var.enable_cloudfront ? [1] : []
    content {
      http_header {
        http_header_name = local.origin_header
        values           = [random_password.origin.result]
      }
    }
  }
}
resource "aws_lb_listener_rule" "reservas" {
  count        = var.certificate_arn == null ? 1 : 0
  listener_arn = aws_lb_listener.http.arn
  priority     = 30
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app["reservas"].arn
  }
  condition {
    path_pattern {
      values = ["/*"]
    }
  }
  dynamic "condition" {
    for_each = var.enable_cloudfront ? [1] : []
    content {
      http_header {
        http_header_name = local.origin_header
        values           = [random_password.origin.result]
      }
    }
  }
}
resource "aws_db_subnet_group" "private" {
  name       = var.name
  subnet_ids = aws_subnet.private[*].id
}
resource "aws_rds_cluster" "main" {
  count                           = var.database == "aurora" ? 1 : 0
  cluster_identifier              = var.name
  engine                          = "aurora-postgresql"
  engine_mode                     = "provisioned"
  engine_version                  = var.engine_version
  database_name                   = "nao"
  master_username                 = "nao_migrator"
  manage_master_user_password     = true
  storage_encrypted               = true
  storage_type                    = "aurora"
  db_subnet_group_name            = aws_db_subnet_group.private.name
  vpc_security_group_ids          = [aws_security_group.db.id]
  backup_retention_period         = var.profile == "objetivo" ? 7 : 1
  copy_tags_to_snapshot           = true
  deletion_protection             = var.profile == "objetivo"
  skip_final_snapshot             = var.profile == "demo"
  final_snapshot_identifier       = var.profile == "objetivo" ? "${var.name}-final" : null
  enabled_cloudwatch_logs_exports = ["postgresql"]
  serverlessv2_scaling_configuration {
    min_capacity = 0.5
    max_capacity = 2
  }
}
resource "aws_rds_cluster_instance" "db" {
  count               = var.database == "aurora" ? local.count : 0
  identifier          = "${var.name}-db-${count.index + 1}"
  cluster_identifier  = aws_rds_cluster.main[0].id
  engine              = aws_rds_cluster.main[0].engine
  engine_version      = aws_rds_cluster.main[0].engine_version
  instance_class      = "db.serverless"
  availability_zone   = local.zones[count.index]
  publicly_accessible = false
  promotion_tier      = count.index
}
# Perfil de capa gratuita: una instancia RDS PostgreSQL en subred privada.
resource "aws_db_instance" "free" {
  count                           = var.database == "rds" ? 1 : 0
  identifier                      = var.name
  engine                          = "postgres"
  engine_version                  = var.engine_version
  instance_class                  = "db.t4g.micro"
  allocated_storage               = 20
  storage_type                    = "gp2"
  storage_encrypted               = true
  db_name                         = "nao"
  username                        = "nao_migrator"
  manage_master_user_password     = true
  db_subnet_group_name            = aws_db_subnet_group.private.name
  vpc_security_group_ids          = [aws_security_group.db.id]
  publicly_accessible             = false
  multi_az                        = false
  backup_retention_period         = 1
  skip_final_snapshot             = true
  enabled_cloudwatch_logs_exports = ["postgresql"]
  depends_on                      = [aws_cloudwatch_log_group.db]
}
locals {
  db_endpoint      = var.database == "aurora" ? aws_rds_cluster.main[0].endpoint : aws_db_instance.free[0].address
  db_master_secret = var.database == "aurora" ? aws_rds_cluster.main[0].master_user_secret[0].secret_arn : aws_db_instance.free[0].master_user_secret[0].secret_arn
}
resource "aws_s3_bucket" "proofs" {
  bucket = "${var.name}-proofs-${data.aws_caller_identity.current.account_id}"
}
resource "aws_s3_bucket_public_access_block" "proofs" {
  bucket                  = aws_s3_bucket.proofs.id
  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "proofs" {
  bucket = aws_s3_bucket.proofs.id
  versioning_configuration {
    status = "Enabled"
  }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "proofs" {
  bucket = aws_s3_bucket.proofs.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}
resource "aws_s3_bucket_policy" "proofs" {
  bucket = aws_s3_bucket.proofs.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Deny", Principal = "*", Action = "s3:*",
      Resource  = [aws_s3_bucket.proofs.arn, "${aws_s3_bucket.proofs.arn}/*"],
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}
resource "aws_ecr_repository" "app" {
  for_each             = local.services
  name                 = "${var.name}/${each.key}"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration {
    scan_on_push = true
  }
}
resource "aws_cloudwatch_log_group" "app" {
  name              = "/${var.name}/app"
  retention_in_days = 30
}
resource "aws_cloudwatch_log_group" "db" {
  name              = var.database == "aurora" ? "/aws/rds/cluster/${var.name}/postgresql" : "/aws/rds/instance/${var.name}/postgresql"
  retention_in_days = 30
}
resource "aws_secretsmanager_secret" "runtime" {
  name                    = "${var.name}/runtime"
  recovery_window_in_days = 7
}
resource "aws_secretsmanager_secret" "staff" {
  name                    = "${var.name}/staff-bootstrap"
  recovery_window_in_days = 7
}
resource "aws_iam_role" "ec2" {
  name = "${var.name}-ec2"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "ec2.amazonaws.com" } }]
  })
}
resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.ec2.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}
resource "aws_iam_role_policy" "ec2" {
  role = aws_iam_role.ec2.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
      { Effect = "Allow", Action = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"], Resource = [for repo in aws_ecr_repository.app : repo.arn] },
      { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = "${aws_s3_bucket.proofs.arn}/*" },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.app.arn}:*" },
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = [aws_secretsmanager_secret.runtime.arn, aws_secretsmanager_secret.staff.arn, local.db_master_secret] },
      { Effect = "Allow", Action = ["ssm:GetParameter"], Resource = "arn:aws:ssm:us-east-1:${data.aws_caller_identity.current.account_id}:parameter/${var.name}/release" }
    ]
  })
}
resource "aws_iam_instance_profile" "app" {
  name = var.name
  role = aws_iam_role.ec2.name
}
resource "aws_launch_template" "app" {
  name                   = var.name
  image_id               = data.aws_ssm_parameter.ami.value
  instance_type          = "t3.small"
  update_default_version = true
  vpc_security_group_ids = [aws_security_group.app.id]
  iam_instance_profile {
    name = aws_iam_instance_profile.app.name
  }
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  credit_specification {
    cpu_credits = "standard"
  }
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size           = 20
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }
  user_data = base64encode(templatefile("${path.module}/bootstrap.sh.tftpl", {
    name     = var.name
    registry = local.registry
    endpoint = local.db_endpoint
    bucket   = aws_s3_bucket.proofs.id
    runtime  = aws_secretsmanager_secret.runtime.arn
    staff    = aws_secretsmanager_secret.staff.arn
    master   = local.db_master_secret
    logs     = aws_cloudwatch_log_group.app.name
    # CloudFront y ALB agregan dos saltos de proxy delante de los contenedores.
    trust_proxy = var.certificate_arn == null && var.enable_cloudfront ? 2 : 1
  }))
}
resource "aws_autoscaling_group" "app" {
  name                = var.name
  vpc_zone_identifier = aws_subnet.public[*].id
  min_size            = local.count
  desired_capacity    = local.count
  max_size            = local.max
  health_check_type   = "EC2"
  target_group_arns   = [for target in aws_lb_target_group.app : target.arn]
  launch_template {
    id      = aws_launch_template.app.id
    version = aws_launch_template.app.latest_version
  }
  tag {
    key                 = "Project"
    value               = var.name
    propagate_at_launch = true
  }
  lifecycle {
    ignore_changes = [desired_capacity]
  }
  depends_on = [aws_iam_role_policy.ec2, aws_iam_role_policy_attachment.ssm, aws_rds_cluster_instance.db, aws_db_instance.free]
}
resource "aws_autoscaling_policy" "cpu" {
  count                  = var.profile == "objetivo" ? 1 : 0
  autoscaling_group_name = aws_autoscaling_group.app.name
  name                   = "${var.name}-cpu"
  policy_type            = "TargetTrackingScaling"
  target_tracking_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ASGAverageCPUUtilization"
    }
    target_value = 55
  }
}
output "alb_dns" { value = aws_lb.main.dns_name }
output "app_url" { value = var.enable_cloudfront ? "https://${aws_cloudfront_distribution.app[0].domain_name}" : "http://${aws_lb.main.dns_name}" }
output "runtime_secret" { value = aws_secretsmanager_secret.runtime.name }
output "staff_bootstrap_secret" { value = aws_secretsmanager_secret.staff.name }
output "registry" { value = local.registry }
output "deployment_name" { value = var.name }
