import { Controller, Get, Header, Query } from '@nestjs/common';
import { PublicSiteService } from './public-site.service';

@Controller('public')
export class PublicSiteController {
  constructor(private readonly publicSite: PublicSiteService) {}

  @Get('site/resolve')
  @Header('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
  resolve(@Query('host') host: string) {
    return this.publicSite.resolveByHost(host);
  }
}
