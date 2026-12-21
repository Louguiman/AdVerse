# Kubernetes baseline

These manifests are a deployment baseline for P8.1. They assume images built from `infrastructure/docker/Dockerfile.node-service` and external managed Postgres/Redis/object storage.

Before apply:
- replace `REPLACE_*` values and image tags
- provide secrets through a secret manager/ExternalSecret in real environments
- set `DATABASE_URL` to a non-superuser role without `BYPASSRLS`
- run migrations as a controlled release step before rolling workloads

Files:
- `namespace.yaml` namespace
- `configmap.yaml` non-secret config
- `secret.example.yaml` secret shape (do not commit real values)
- `migrate-job.yaml` controlled migration gate job
- `api.yaml` API deployment/service + HPA
- `worker.yaml` worker deployment + HPA

Publisher runtime/control center deploy manifests are deferred until each app has a production HTTP entrypoint/container contract.
