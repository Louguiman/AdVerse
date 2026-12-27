import { BadRequestException } from '@nestjs/common';
import { AssetFactoryStatus, AssetStatus } from '@adverse/database';

const TRANSITIONS: Record<AssetFactoryStatus, AssetFactoryStatus[]> = {
  [AssetFactoryStatus.DRAFT]: [AssetFactoryStatus.CONFIGURING, AssetFactoryStatus.QUALITY_CHECKED, AssetFactoryStatus.READY_TO_PUBLISH, AssetFactoryStatus.PUBLISHED, AssetFactoryStatus.PAUSED, AssetFactoryStatus.ARCHIVED],
  [AssetFactoryStatus.CONFIGURING]: [AssetFactoryStatus.CONFIGURING, AssetFactoryStatus.QUALITY_CHECKED, AssetFactoryStatus.READY_TO_PUBLISH, AssetFactoryStatus.PUBLISHED, AssetFactoryStatus.ARCHIVED],
  [AssetFactoryStatus.QUALITY_CHECKED]: [AssetFactoryStatus.CONFIGURING, AssetFactoryStatus.QUALITY_CHECKED, AssetFactoryStatus.READY_TO_PUBLISH, AssetFactoryStatus.PUBLISHED, AssetFactoryStatus.ARCHIVED],
  [AssetFactoryStatus.READY_TO_PUBLISH]: [AssetFactoryStatus.CONFIGURING, AssetFactoryStatus.QUALITY_CHECKED, AssetFactoryStatus.PUBLISHED, AssetFactoryStatus.ARCHIVED],
  [AssetFactoryStatus.PUBLISHED]: [AssetFactoryStatus.CONFIGURING, AssetFactoryStatus.QUALITY_CHECKED, AssetFactoryStatus.PUBLISHED, AssetFactoryStatus.PAUSED, AssetFactoryStatus.ARCHIVED],
  [AssetFactoryStatus.PAUSED]: [AssetFactoryStatus.CONFIGURING, AssetFactoryStatus.QUALITY_CHECKED, AssetFactoryStatus.PUBLISHED, AssetFactoryStatus.PAUSED, AssetFactoryStatus.ARCHIVED],
  [AssetFactoryStatus.ARCHIVED]: [AssetFactoryStatus.CONFIGURING, AssetFactoryStatus.QUALITY_CHECKED, AssetFactoryStatus.ARCHIVED],
};

const ASSET_STATUS_MAP: Record<AssetFactoryStatus, AssetStatus> = {
  [AssetFactoryStatus.DRAFT]: AssetStatus.DRAFT,
  [AssetFactoryStatus.CONFIGURING]: AssetStatus.CONFIGURING,
  [AssetFactoryStatus.QUALITY_CHECKED]: AssetStatus.CONFIGURING,
  [AssetFactoryStatus.READY_TO_PUBLISH]: AssetStatus.CONFIGURING,
  [AssetFactoryStatus.PUBLISHED]: AssetStatus.ACTIVE,
  [AssetFactoryStatus.PAUSED]: AssetStatus.PAUSED,
  [AssetFactoryStatus.ARCHIVED]: AssetStatus.ARCHIVED,
};

export function assertFactoryTransition(current: string, next: AssetFactoryStatus): void {
  const allowed = TRANSITIONS[current as AssetFactoryStatus] ?? [];
  if (!allowed.includes(next)) {
    throw new BadRequestException(`Invalid asset factory transition from ${current} to ${next}`);
  }
}

export function assetStatusForFactoryStatus(status: AssetFactoryStatus): AssetStatus {
  return ASSET_STATUS_MAP[status];
}

export function factoryStatusFromAsset(status: string): AssetFactoryStatus {
  switch (status) {
    case AssetStatus.ACTIVE:
      return AssetFactoryStatus.PUBLISHED;
    case AssetStatus.PAUSED:
      return AssetFactoryStatus.PAUSED;
    case AssetStatus.ARCHIVED:
      return AssetFactoryStatus.ARCHIVED;
    case AssetStatus.CONFIGURING:
      return AssetFactoryStatus.CONFIGURING;
    default:
      return AssetFactoryStatus.DRAFT;
  }
}
