import { Controller, Get } from '@nestjs/common';
import { DataSource } from 'typeorm';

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

  @Get('health/ready')
  async ready() {
    await this.dataSource.query('SELECT 1');
    return { status: 'ready', service: 'adverse-api' };
  }
}
