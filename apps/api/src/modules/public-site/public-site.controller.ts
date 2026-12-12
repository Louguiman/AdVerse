import { Controller, Get, Query } from '@nestjs/common';
import { PublicSiteService } from './public-site.service';

@Controller('public')
export class PublicSiteController {
  constructor(private readonly publicSite: PublicSiteService) {}

  @Get('site/resolve')
  resolve(@Query('host') host: string) {
    return this.publicSite.resolveByHost(host);
  }
}
