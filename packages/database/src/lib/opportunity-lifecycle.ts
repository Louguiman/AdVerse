import { OpportunityStatus } from '../enums/database.enums';

export const OPPORTUNITY_TRANSITIONS: Record<OpportunityStatus, OpportunityStatus[]> = {
  [OpportunityStatus.DISCOVERED]: [OpportunityStatus.ENRICHING, OpportunityStatus.ENRICHED, OpportunityStatus.EVALUATED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.ENRICHING]: [OpportunityStatus.ENRICHED, OpportunityStatus.DISCOVERED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.ENRICHED]: [OpportunityStatus.EVALUATED, OpportunityStatus.ENRICHING, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.EVALUATED]: [OpportunityStatus.UNDER_REVIEW, OpportunityStatus.APPROVED, OpportunityStatus.REJECTED, OpportunityStatus.ENRICHED, OpportunityStatus.LAUNCH_PROPOSED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.UNDER_REVIEW]: [OpportunityStatus.APPROVED, OpportunityStatus.REJECTED, OpportunityStatus.ENRICHED, OpportunityStatus.EVALUATED, OpportunityStatus.LAUNCH_PROPOSED],
  [OpportunityStatus.APPROVED]: [OpportunityStatus.LAUNCH_PROPOSED, OpportunityStatus.PLANNED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.REJECTED]: [OpportunityStatus.ENRICHED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.LAUNCH_PROPOSED]: [OpportunityStatus.PLANNED, OpportunityStatus.LAUNCHED, OpportunityStatus.APPROVED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.PLANNED]: [OpportunityStatus.LAUNCH_PROPOSED, OpportunityStatus.LAUNCHED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.LAUNCHED]: [OpportunityStatus.MONITORING, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.DEPLOYED]: [OpportunityStatus.MONITORING, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.MONITORING]: [OpportunityStatus.MONITORED, OpportunityStatus.ARCHIVED],
  [OpportunityStatus.MONITORED]: [OpportunityStatus.ARCHIVED],
  [OpportunityStatus.ARCHIVED]: [],
};

export const SCORING_EVALUATABLE_STATUSES: readonly OpportunityStatus[] = [
  OpportunityStatus.DISCOVERED,
  OpportunityStatus.ENRICHING,
  OpportunityStatus.ENRICHED,
];

export const LAUNCHABLE_OPPORTUNITY_STATUSES: readonly OpportunityStatus[] = [
  OpportunityStatus.LAUNCH_PROPOSED,
  OpportunityStatus.PLANNED,
];

export function canTransitionOpportunity(from: OpportunityStatus, to: OpportunityStatus): boolean {
  return from !== to && (OPPORTUNITY_TRANSITIONS[from] ?? []).includes(to);
}

export function statusAfterScoring(current: OpportunityStatus): OpportunityStatus {
  return SCORING_EVALUATABLE_STATUSES.includes(current) ? OpportunityStatus.EVALUATED : current;
}

export function validateManualTransition(from: OpportunityStatus, to: OpportunityStatus): { ok: true } | { ok: false; reason: string } {
  if (from === to) {
    return { ok: false, reason: `Self-transition to '${to}' is not allowed` };
  }
  if (to === OpportunityStatus.APPROVED) {
    return { ok: false, reason: 'Manual transition to approved is forbidden; submit an approved review instead' };
  }
  if (to === OpportunityStatus.LAUNCH_PROPOSED) {
    return { ok: false, reason: 'Manual transition to launch_proposed is forbidden; create or approve a launch proposal instead' };
  }
  if (to === OpportunityStatus.LAUNCHED) {
    return { ok: false, reason: 'Manual transition to launched is forbidden; use the launch endpoint with an approved proposal' };
  }
  if (!canTransitionOpportunity(from, to)) {
    return { ok: false, reason: `Invalid opportunity transition: ${from} -> ${to}` };
  }
  return { ok: true };
}
