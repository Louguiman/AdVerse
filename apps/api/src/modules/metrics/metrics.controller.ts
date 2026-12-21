import { Controller, Get, Header } from '@nestjs/common';
import { metricsRegistry } from '../../common/metrics/metrics.registry';

@Controller()
export class MetricsController {
  @Get('metrics')
  @Header('content-type', 'text/plain; version=0.0.4; charset=utf-8')
  get() {
    return metricsRegistry.render();
  }
}
