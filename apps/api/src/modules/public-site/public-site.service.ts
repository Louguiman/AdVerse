import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AffiliateClick, OutboxEvent, withWorkspaceContext } from '@adverse/database';

export interface AffiliateLinkResolution {
  workspaceId: string;
  linkId: string;
  campaignId: string;
  programId: string;
  assetId: string | null;
  providerKey: string;
  token: string;
  destinationUrl: string;
  disclosureText: string;
  requiresDisclosure: boolean;
  rel: string;
  status: string;
}

export interface AffiliateClickContext {
  ip?: string | null;
  userAgent?: string | null;
  referrer?: string | null;
}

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

  async resolveAffiliateLink(token: string): Promise<AffiliateLinkResolution> {
    const normalizedToken = (token ?? '').trim();
    if (!normalizedToken) throw new BadRequestException('token is required');
    const rows = await this.dataSource.query('SELECT resolve_affiliate_link($1) as link', [normalizedToken]);
    const link = rows?.[0]?.link as AffiliateLinkResolution | null;
    if (!link) throw new NotFoundException('Affiliate link not found');
    return link;
  }

  async captureAffiliateClick(token: string, context: AffiliateClickContext) {
    const link = await this.resolveAffiliateLink(token);
    const ipHash = this.hash(context.ip);
    const userAgentHash = this.hash(context.userAgent);
    const minuteBucket = new Date().toISOString().slice(0, 16);
    const dedupeKey = `${link.linkId}:${minuteBucket}:${ipHash.slice(0, 16)}:${userAgentHash.slice(0, 16)}`;
    return withWorkspaceContext(this.dataSource, { workspaceId: link.workspaceId }, async (m) => {
      const repo = m.getRepository(AffiliateClick);
      const existing = await repo.findOne({ where: { workspaceId: link.workspaceId, dedupeKey } as any });
      if (existing) return { deduped: true, click: existing, link };
      const click = await repo.save({
        workspaceId: link.workspaceId, linkId: link.linkId, dedupeKey, providerClickId: null,
        occurredAt: new Date(), referrer: context.referrer ?? null, userAgentHash, ipHash, metadata: { token: link.token },
      } as any);
      await m.getRepository(OutboxEvent).save({
        workspaceId: link.workspaceId, eventType: 'monetization.affiliate.click_captured', aggregateType: 'affiliate_link', aggregateId: link.linkId,
        payload: { workspaceId: link.workspaceId, clickId: click.id, linkId: link.linkId, campaignId: link.campaignId, programId: link.programId, providerKey: link.providerKey },
      } as any);
      return { deduped: false, click, link };
    });
  }

  private hash(value: string | null | undefined) {
    return createHash('sha256').update(value ?? '').digest('hex');
  }
}
