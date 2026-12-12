import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string }>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const responseBody = isHttp ? exception.getResponse() : null;
    const message = typeof responseBody === 'string'
      ? responseBody
      : (responseBody as any)?.message ?? (exception instanceof Error ? exception.message : 'Internal server error');
    const error = typeof responseBody === 'object' && responseBody && (responseBody as any).error
      ? (responseBody as any).error
      : HttpStatus[status] ?? 'Error';

    if (!isHttp) {
      // eslint-disable-next-line no-console
      console.error(JSON.stringify({ level: 'error', requestId: req.requestId, path: req.originalUrl, message: (exception as any)?.message, stack: (exception as any)?.stack }));
    }

    res.status(status).json({
      statusCode: status,
      error,
      message,
      path: req.originalUrl,
      requestId: req.requestId ?? null,
    });
  }
}
