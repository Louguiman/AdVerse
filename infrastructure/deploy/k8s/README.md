# Kubernetes baseline

These manifests are a deployment baseline for P8.1. They assume images built from `infrastructure/docker/Dockerfile.node-service` and external managed Postgres/Redis/object storage.

Before apply:
- replace `REPLACE_*` values and image tags
- provide secrets through a secret manager/ExternalSecret in real environments (CI deploy expects `KUBE_CONFIG_B64` and a pre-created `adverse-secrets`)
- set `DATABASE_URL` to a non-superuser role without `BYPASSRLS`
- run migrations as a controlled release step before rolling workloads

Deploy workflow: `.github/workflows/deploy.yml` builds/pushes `api`/`worker` images to GHCR, applies namespace/config, runs the `adverse-migrate` migration gate before workloads, then rolls out API/worker with `maxUnavailable=0` and verifies rollout and in-cluster `/health/ready`.

Files:
- `namespace.yaml` namespace
- `configmap.yaml` non-secret config
- `secret.example.yaml` secret shape (do not commit real values)
- `migrate-job.yaml` controlled migration gate job
- `api.yaml` API deployment/service + HPA
- `worker.yaml` worker deployment + HPA
- `pdb.yaml` PodDisruptionBudgets for API/worker

Publisher runtime/control center deploy manifests are deferred until each app has a production HTTP entrypoint/container contract.
