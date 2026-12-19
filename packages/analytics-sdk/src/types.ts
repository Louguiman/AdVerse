export type AnalyticsConsent = Record<string, boolean>;

export type AnalyticsPayload = Record<string, unknown>;

export type AnalyticsEventInput = {
  eventId: string;
  sourceKey: string;
  streamKey: string;
  schemaVersion: number;
  payload: AnalyticsPayload;
  dedupeKey?: string;
  occurredAt?: string;
  assetId?: string;
  consentCategory?: string;
};

export type AnalyticsCollectorEvent = AnalyticsEventInput & {
  consent: AnalyticsConsent;
};

export type AnalyticsFetchInit = {
  method: string;
  headers: Record<string, string>;
  body: string;
};

export type AnalyticsFetchResponse = {
  status: number;
  text(): Promise<string>;
};

export type AnalyticsFetch = (url: string, init: AnalyticsFetchInit) => Promise<AnalyticsFetchResponse>;

export type AnalyticsClientOptions = {
  baseUrl: string;
  workspaceId: string;
  getAuthorization?: () => string | undefined | Promise<string | undefined>;
  fetch?: AnalyticsFetch;
  consent?: AnalyticsConsent;
  allowedKeys?: string[];
  maxBatchSize?: number;
};

export type AnalyticsFlushResult = {
  sent: number;
  status: number;
};
