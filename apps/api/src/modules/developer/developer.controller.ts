import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { resolvePagination, setPaginationHeaders } from '../../common/pagination/pagination';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { DeveloperService } from './developer.service';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { CreateWebhookEndpointDto, ListWebhookDeliveriesDto, UpdateWebhookEndpointDto } from './dto/webhook.dto';
import { developerApiMeta, developerOpenApiDocument } from './openapi';

type DeveloperRequest = Request & { workspacePermissions?: string[] };

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('developer')
export class DeveloperController {
  constructor(private readonly developer: DeveloperService) {}

  @Get('meta')
  @RequirePermissions(PERMISSIONS.DEVELOPER_READ)
  meta() {
    return developerApiMeta;
  }

  @Get('openapi')
  @RequirePermissions(PERMISSIONS.DEVELOPER_READ)
  openapi() {
    return developerOpenApiDocument;
  }

  @Get('api-keys')
  @RequirePermissions(PERMISSIONS.DEVELOPER_READ)
  listApiKeys(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.developer.listApiKeys(ws, user.userId);
  }

  @Post('api-keys')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  createApiKey(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Req() req: DeveloperRequest,
    @Body() dto: CreateApiKeyDto,
  ) {
    return this.developer.createApiKey(ws, dto, user.userId, req.workspacePermissions ?? []);
  }

  @Get('webhooks')
  @RequirePermissions(PERMISSIONS.DEVELOPER_READ)
  listWebhookEndpoints(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.developer.listWebhookEndpoints(ws, user.userId);
  }

  @Post('webhooks')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  createWebhookEndpoint(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateWebhookEndpointDto) {
    return this.developer.createWebhookEndpoint(ws, dto, user.userId);
  }

  @Patch('webhooks/:webhookId')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  updateWebhookEndpoint(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('webhookId', ParseUUIDPipe) webhookId: string,
    @Body() dto: UpdateWebhookEndpointDto,
  ) {
    return this.developer.updateWebhookEndpoint(ws, webhookId, dto, user.userId);
  }

  @Post('webhooks/:webhookId/test')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  queueTestWebhookDelivery(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('webhookId', ParseUUIDPipe) webhookId: string,
  ) {
    return this.developer.queueTestWebhookDelivery(ws, webhookId, user.userId);
  }

  @Get('webhook-deliveries')
  @RequirePermissions(PERMISSIONS.DEVELOPER_READ)
  async listWebhookDeliveries(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Query() dto: ListWebhookDeliveriesDto, @Res({ passthrough: true }) res: Response) {
    const pagination = resolvePagination(dto, {
      allowedSort: { createdAt: 'createdAt', status: 'status' },
      defaultSort: 'createdAt',
    });
    const [rows, total] = await this.developer.listWebhookDeliveries(ws, user.userId, dto, pagination);
    setPaginationHeaders(res, total, pagination);
    return rows;
  }

  @Post('webhook-deliveries/:deliveryId/redeliver')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  redeliverWebhookDelivery(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
  ) {
    return this.developer.redeliverWebhookDelivery(ws, deliveryId, user.userId);
  }

  @Post('api-keys/:apiKeyId/revoke')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  revokeApiKey(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('apiKeyId', ParseUUIDPipe) apiKeyId: string,
  ) {
    return this.developer.revokeApiKey(ws, apiKeyId, user.userId);
  }
}
