import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createStructuredLogger, redactString, type StructuredLogger } from '../logging/structured-logger';
import { metricsRegistry } from '../metrics/metrics.registry';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger: StructuredLogger;

  constructor(logger?: StructuredLogger) {
    this.logger = logger ?? createStructuredLogger({ component: 'error-report' }, {}, (line) => console.error(line));
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string; traceId?: string }>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const responseBody = isHttp ? exception.getResponse() : null;
    const rawMessage = typeof responseBody === 'string'
      ? responseBody
      : (responseBody as any)?.message ?? (exception instanceof Error ? exception.message : 'Internal server error');
    const error = typeof responseBody === 'object' && responseBody && (responseBody as any).error
      ? (responseBody as any).error
      : HttpStatus[status] ?? 'Error';

    if (status >= 500) {
      metricsRegistry.recordUnhandledError(req.originalUrl ?? 'unknown');
      this.logger.error('unhandled_error', {
        requestId: req.requestId ?? null,
        traceId: req.traceId ?? null,
        method: req.method,
        path: (req.originalUrl ?? '').split('?')[0],
        status,
        message: exception instanceof Error ? exception.message : String(exception),
        stack: exception instanceof Error ? exception.stack : null,
      });
    }

    const safeMessage = status >= 500 && !isHttp
      ? 'Internal server error'
      : redactString(Array.isArray(rawMessage) ? rawMessage.join('; ') : String(rawMessage));

    res.status(status).json({
      statusCode: status,
      error,
      message: safeMessage,
      path: req.originalUrl,
      requestId: req.requestId ?? null,
    });
  }
}
