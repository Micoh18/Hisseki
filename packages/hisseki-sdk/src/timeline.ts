import { formatWorkExplorerUrl } from './crypto.js';
import type {
  ExplorerLink,
  HissekiNetwork,
  MilestoneInterval,
  MilestoneRecord,
  SealRecord,
  VerificationTimeline,
  WorkRecord,
} from './types.js';

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const secs = seconds % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days} day${days === 1 ? '' : 's'}`);
  if (hours) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  if (minutes) parts.push(`${minutes} minute${minutes === 1 ? '' : 's'}`);
  if (secs || parts.length === 0) parts.push(`${secs} second${secs === 1 ? '' : 's'}`);
  return parts.join(' ');
}

export function milestoneIntervals(milestones: MilestoneRecord[]): MilestoneInterval[] {
  const intervals: MilestoneInterval[] = [];
  for (let i = 1; i < milestones.length; i += 1) {
    const previous = milestones[i - 1]!;
    const current = milestones[i]!;
    const seconds = Math.max(0, current.timestamp - previous.timestamp);
    intervals.push({
      fromIndex: previous.index,
      toIndex: current.index,
      fromLabel: previous.label,
      toLabel: current.label,
      seconds,
      human: formatDuration(seconds),
    });
  }
  return intervals;
}

export function verificationSummary(work: WorkRecord, spanSeconds: number): string {
  const milestones = `${work.milestoneCount} milestone${work.milestoneCount === 1 ? '' : 's'}`;
  if (work.status === 'sealed') {
    return `Sealed ${work.medium} work ${work.workId} by ${work.artist}: ${milestones} spanning ${formatDuration(spanSeconds)}.`;
  }
  if (work.milestoneCount === 0) {
    return `In-process ${work.medium} work ${work.workId} by ${work.artist}: no milestones recorded yet.`;
  }
  return `In-process ${work.medium} work ${work.workId} by ${work.artist}: ${milestones} spanning ${formatDuration(spanSeconds)}.`;
}

export function spanSecondsOf(work: WorkRecord, milestones: MilestoneRecord[], seal?: SealRecord): number {
  if (seal) return seal.spanSeconds;
  if (work.spanSeconds !== undefined && work.status === 'sealed') return work.spanSeconds;
  if (milestones.length === 0) return 0;
  const first = milestones[0]!.timestamp;
  const last = milestones[milestones.length - 1]!.timestamp;
  return Math.max(0, last - first);
}

export function assembleTimeline(input: {
  network: HissekiNetwork;
  contractId: string;
  work: WorkRecord;
  milestones: MilestoneRecord[];
  seal?: SealRecord;
  transactions?: ExplorerLink[];
}): VerificationTimeline {
  const spanSeconds = spanSecondsOf(input.work, input.milestones, input.seal);
  const transactions = (input.transactions ?? []).map((link) => ({
    ...link,
    url: link.url || formatWorkExplorerUrl(input.network, link.hash),
  }));
  return {
    workId: input.work.workId,
    network: input.network,
    contractId: input.contractId,
    work: input.work,
    milestones: input.milestones,
    seal: input.seal,
    spanSeconds,
    milestoneCount: input.work.milestoneCount,
    status: input.work.status,
    summary: verificationSummary(input.work, spanSeconds),
    intervals: milestoneIntervals(input.milestones),
    explorer: {
      contractUrl: formatWorkExplorerUrl(input.network, input.contractId),
      transactions,
    },
  };
}
