import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { runReadinessChecks } from './readiness';

@Controller()
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('health')
  get() {
    return { status: 'ok', service: 'adverse-api' };
  }

  @Get('health/live')
  live() {
    return { status: 'ok', service: 'adverse-api' };
  }

  @Get('health/slo')
  slo() {
    return {
      service: 'adverse-api',
      objectives: [
        { key: 'api_availability', target: 0.999, window: '30d', indicator: 'non-5xx responses / all API responses' },
        { key: 'api_latency_p95_ms', target: 500, window: '30d', indicator: 'p95 API response latency' },
        { key: 'worker_outbox_lag_seconds', target: 300, window: '30d', indicator: 'oldest unprocessed outbox event age' },
        { key: 'webhook_delivery_success_rate', target: 0.99, window: '30d', indicator: 'succeeded webhook deliveries / attempts' },
      ],
      onCallRunbook: 'docs/runbooks/on-call.md',
      drRunbook: 'docs/runbooks/disaster-recovery.md',
      restoreDrill: 'infrastructure/scripts/dr-restore-drill.sh',
    };
  }

  @Get('health/ready')
  async ready() {
    try {
      await this.dataSource.query('SELECT 1');
      await runReadinessChecks();
    } catch {
      throw new ServiceUnavailableException('dependency not ready');
    }
    return { status: 'ready', service: 'adverse-api' };
  }
}
