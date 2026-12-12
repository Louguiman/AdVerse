import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class PublicSiteService {
  constructor(private readonly dataSource: DataSource) {}

  async resolveByHost(host: string) {
    const hostname = (host ?? '').trim().toLowerCase().replace(/\.$/, '');
    if (!hostname) throw new BadRequestException('host is required');
    const rows = await this.dataSource.query('SELECT resolve_published_asset($1) as site', [hostname]);
    const site = rows?.[0]?.site ?? null;
    if (!site) throw new NotFoundException('Site not found');
    return site;
  }
}
