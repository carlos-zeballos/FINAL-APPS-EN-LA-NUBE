#!/usr/bin/env bash
set -euo pipefail
name="${1:?Nombre del despliegue}"
tag="${2:?SHA del commit}"
[[ "$name" =~ ^[a-z][a-z0-9-]{2,21}$ && "$tag" =~ ^[a-f0-9]{40}$ ]]
export AWS_PAGER="" AWS_DEFAULT_REGION=us-east-1

instances() {
  aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$name" \
    --query 'AutoScalingGroups[0].Instances[?LifecycleState==`InService`].InstanceId' --output text
}
run() {
  local instance="$1" command="$2" invocation status
  invocation="$(aws ssm send-command --instance-ids "$instance" --document-name AWS-RunShellScript \
    --parameters "$(jq -nc --arg value "$command" '{commands:[$value]}')" --query Command.CommandId --output text)"
  for ((attempt=0;attempt<100;attempt++)); do
    status="$(aws ssm get-command-invocation --command-id "$invocation" --instance-id "$instance" --query Status --output text 2>/dev/null)" || status=Pending
    case "$status" in
      Success) return 0 ;;
      Pending|InProgress|Delayed|None) sleep 6 ;;
      *) echo "Falló SSM: $status ($invocation, $instance)" >&2; return 1 ;;
    esac
  done
  echo "Tiempo de espera agotado en SSM: $invocation ($instance)" >&2
  return 1
}
targets=()
while read -r id; do [[ -z "$id" ]] || targets+=("$id"); done < <(instances | tr '\t' '\n')
if [[ ${#targets[@]} -eq 0 || "${targets[0]}" == None ]]; then echo 'Sin instancias en servicio' >&2; exit 1; fi
run "${targets[0]}" "test -x /usr/local/sbin/nao-release && /usr/local/sbin/nao-release migrate $tag"
aws ssm put-parameter --name "/$name/release" --type String --value "$tag" --overwrite >/dev/null
for instance in "${targets[@]}"; do
  run "$instance" "/usr/local/sbin/nao-release run $tag"
  for service in reservas anticipos; do
    group="$(aws elbv2 describe-target-groups --names "$name-$service" --query 'TargetGroups[0].TargetGroupArn' --output text)"
    aws elbv2 wait target-in-service --target-group-arn "$group" --targets "Id=$instance"
  done
done
