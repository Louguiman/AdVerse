# Rollback Runbook

## Scope

Application rollback for API and worker deployments after a failed release.

## Preconditions

- Previous image tag is known (Git commit SHA or environment tag).
- Database migrations are additive/rollback-safe for the release window.
- Do not roll back application code to a version incompatible with already-applied irreversible migrations.

## Kubernetes Rollback

```bash
# Inspect rollout history
kubectl -n adverse rollout history deployment/adverse-api
kubectl -n adverse rollout history deployment/adverse-worker

# Roll back to previous revision
kubectl -n adverse rollout undo deployment/adverse-api
kubectl -n adverse rollout undo deployment/adverse-worker

# Or roll back to a specific image tag
kubectl -n adverse set image deployment/adverse-api api=ghcr.io/<org>/adverse-api:<tag>
kubectl -n adverse set image deployment/adverse-worker worker=ghcr.io/<org>/adverse-worker:<tag>

kubectl -n adverse rollout status deployment/adverse-api --timeout=300s
kubectl -n adverse rollout status deployment/adverse-worker --timeout=300s
```

## Migration Gate

- Forward fix preferred.
- Reverting migrations requires a reviewed down-migration plan and data-loss review.
- If a migration has run and is incompatible with old code, deploy a hotfix forward instead of image rollback.

## Post-Rollback Checks

```bash
curl -fsS https://<api-host>/api/v1/health/ready
curl -fsS https://<api-host>/api/v1/health/slo
```

Check error rate, queue lag, dead-letter growth, and outbox backlog after rollback.
