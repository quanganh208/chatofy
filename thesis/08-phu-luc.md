# PHỤ LỤC

<!--
Ghi chú biên soạn: hai phụ lục trích từ kho mã tại commit f1ac542f (.github/workflows/deploy-k8s.yml và
deploy/helm/chatofy-infra/secrets.example.yaml), đã lược chú thích. Chỉ ghi tên khoá, không bao giờ ghi giá trị.
-->

## Phụ lục 1. Workflow triển khai tự động lên cụm K3s

Đoạn dưới đây trích từ `.github/workflows/deploy-k8s.yml`, phần mô tả ở mục 5.2.2. Dấu `# ...` đánh dấu chỗ lược bớt.

```
on:
  workflow_run:
    workflows: [CI, Images]
    types: [completed]
    branches: [main]
jobs:
  guard:
    # ...
  deploy:
    needs: guard
    if: needs.guard.outputs.enabled == 'true'
    runs-on: [self-hosted, linux, chatofy-k8s]
    steps:
      # ...
      - name: Roll out
        if: steps.select.outputs.services != ''
        run: |
          set -euo pipefail
          # ...
          for svc in "${services[@]}"; do
            # ...
            deploy/k8s/roll-out-release.sh "$svc" "$tag" "$origin"
          done
```

## Phụ lục 2. Mẫu tệp Secret cho cụm Kubernetes

Tệp `deploy/helm/chatofy-infra/secrets.example.yaml` liệt kê tên các Secret mà phần hạ tầng cần: `postgres-superuser`,
`redis-auth`, `cloudflared-tunnel` và `pg-backup-r2`. Kho mã chỉ chứa tên khoá; giá trị thật được tạo trực tiếp trên cụm từ
tệp nằm ngoài kho mã. Một Secret có dạng:

```
apiVersion: v1
kind: Secret
metadata:
  name: pg-backup-r2
  namespace: chatofy
type: Opaque
stringData:
  R2_ACCOUNT_ID: ''
  R2_ACCESS_KEY_ID: ''
  R2_SECRET_ACCESS_KEY: ''
```
