import { Controller, Get, Header, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PublicSiteService } from './public-site.service';

@Controller('public')
export class PublicSiteController {
  constructor(private readonly publicSite: PublicSiteService) {}

  @Get('site/resolve')
  @Header('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
  resolve(@Query('host') host: string) {
    return this.publicSite.resolveByHost(host);
  }

  @Get('go/:token')
  @Header('Cache-Control', 'no-store')
  async redirectAffiliateLink(@Param('token') token: string, @Req() req: Request, @Res() res: Response) {
    const captured = await this.publicSite.captureAffiliateClick(token, {
      ip: req.ip ?? req.socket.remoteAddress ?? null,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
      referrer: typeof req.headers.referer === 'string' ? req.headers.referer : null,
    });
    const destination = new URL(captured.link.destinationUrl);
    destination.searchParams.set('adverse_click_id', captured.click.id);
    destination.searchParams.set('adverse_affiliate_token', captured.link.token);
    res.redirect(302, destination.toString());
  }
}
