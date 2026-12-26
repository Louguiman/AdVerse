export const DEVELOPER_API_VERSION = 'v1';

export const developerApiMeta = {
  apiVersion: DEVELOPER_API_VERSION,
  basePath: '/api/v1',
  openapi: '/api/v1/developer/openapi',
  auth: ['bearer', 'api-key'],
  sdk: '@adverse/integration-sdk',
  mcp: '@adverse/mcp-server',
  deprecationPolicy: 'Versioned under /api/v1; breaking changes require a new major API version.',
};

export const developerOpenApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'ADVERSE Developer API',
    version: '1.0.0',
    description: 'Workspace-scoped developer platform API for keys, webhooks, billing, and tenant administration. All GET list endpoints accept limit (1-100), offset (>=0), sort, and order (asc/desc) plus endpoint-specific filters, and expose x-total-count, x-limit, x-offset, x-has-more, and x-next-offset headers.',
  },
  servers: [{ url: '/api/v1' }],
  security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
  components: {
    parameters: {
      IdempotencyKey: {
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        description: 'Optional 1–128 character key for safe replay of successful workspace POST responses; payload mismatch returns 409.',
        schema: { type: 'string', pattern: '^[A-Za-z0-9._:-]{1,128}$' },
      },
      Limit: {
        name: 'limit',
        in: 'query',
        required: false,
        description: 'Page size (1–100, default 50).',
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
      },
      Offset: {
        name: 'offset',
        in: 'query',
        required: false,
        description: 'Zero-based offset (default 0).',
        schema: { type: 'integer', minimum: 0, default: 0 },
      },
      Sort: {
        name: 'sort',
        in: 'query',
        required: false,
        description: 'Endpoint-specific sort field identifier.',
        schema: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_]*$', maxLength: 64 },
      },
      Order: {
        name: 'order',
        in: 'query',
        required: false,
        schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
      },
    },
    headers: {
      'X-Total-Count': { description: 'Total matching rows before pagination.', schema: { type: 'integer', minimum: 0 } },
      'X-Limit': { description: 'Effective page size.', schema: { type: 'integer', minimum: 0 } },
      'X-Offset': { description: 'Zero-based offset of the returned page.', schema: { type: 'integer', minimum: 0 } },
      'X-Has-More': { description: 'Whether additional rows remain.', schema: { type: 'boolean' } },
      'X-Next-Offset': { description: 'Offset for the next page when x-has-more is true.', schema: { type: 'integer', minimum: 0 } },
    },
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      apiKeyAuth: { type: 'apiKey', in: 'header', name: 'x-api-key' },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['statusCode', 'message'],
        properties: {
          statusCode: { type: 'integer' },
          message: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          error: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/developer/meta': {
      get: { summary: 'Developer API metadata', security: [{ bearerAuth: [] }, { apiKeyAuth: [] }], responses: { '200': { description: 'API version and auth metadata' } } },
    },
    '/developer/openapi': {
      get: { summary: 'OpenAPI document', security: [{ bearerAuth: [] }, { apiKeyAuth: [] }], responses: { '200': { description: 'OpenAPI 3.1 document' } } },
    },
    '/developer/api-keys': {
      get: {
        summary: 'List API keys',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/Limit' },
          { $ref: '#/components/parameters/Offset' },
          { $ref: '#/components/parameters/Sort' },
          { $ref: '#/components/parameters/Order' },
        ],
        responses: { '200': { description: 'API keys without hashes or tokens; pagination headers included' } },
      },
      post: {
        summary: 'Create API key',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
        responses: { '201': { description: 'API key with one-time token' } },
      },
    },
    '/developer/api-keys/{apiKeyId}/revoke': {
      post: {
        summary: 'Revoke API key',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [
          { name: 'apiKeyId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { $ref: '#/components/parameters/IdempotencyKey' },
        ],
        responses: { '201': { description: 'Revoked API key' } },
      },
    },
    '/developer/webhooks': {
      get: {
        summary: 'List webhook endpoints',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/Limit' },
          { $ref: '#/components/parameters/Offset' },
          { $ref: '#/components/parameters/Sort' },
          { $ref: '#/components/parameters/Order' },
        ],
        responses: { '200': { description: 'Webhook endpoints; pagination headers included' } },
      },
      post: {
        summary: 'Create webhook endpoint',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
        responses: { '201': { description: 'Webhook endpoint' } },
      },
    },
    '/developer/webhooks/{webhookId}': {
      patch: {
        summary: 'Update webhook endpoint',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [{ name: 'webhookId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Updated webhook endpoint' } },
      },
    },
    '/developer/webhooks/{webhookId}/test': {
      post: {
        summary: 'Queue a test webhook delivery',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [
          { name: 'webhookId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { $ref: '#/components/parameters/IdempotencyKey' },
        ],
        responses: { '201': { description: 'Queued webhook delivery' } },
      },
    },
    '/developer/webhook-deliveries': {
      get: {
        summary: 'List webhook deliveries',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/Limit' },
          { $ref: '#/components/parameters/Offset' },
          { $ref: '#/components/parameters/Sort' },
          { $ref: '#/components/parameters/Order' },
        ],
        responses: { '200': { description: 'Webhook deliveries; pagination metadata in x-total-count, x-limit, x-offset, x-has-more, x-next-offset headers' } },
      },
    },
    '/developer/webhook-deliveries/{deliveryId}/redeliver': {
      post: {
        summary: 'Redeliver a webhook',
        security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
        parameters: [
          { name: 'deliveryId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { $ref: '#/components/parameters/IdempotencyKey' },
        ],
        responses: { '201': { description: 'New webhook delivery' } },
      },
    },
  },
};
