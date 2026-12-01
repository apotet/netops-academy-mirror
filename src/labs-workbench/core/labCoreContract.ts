/**
 * NetOps Academy Lab Core v1 Compatibility Layer + v2 Projection Extensions.
 *
 * Design decision:
 * - Lab Core stays strictly a lifecycle, versioning, capability, snapshot, and
 *   practice-receipt envelope — NEVER a monolithic universal simulator.
 * - Canonical engine state stays compact (well inside Lab Core's 4096-node JSON
 *   validation budget), while ephemeral terminal scrollback, command history, and
 *   packet animation frames live strictly outside LabSnapshot.state.
 * - Practice receipts write exclusively to the append-only side namespace
 *   `netops-academy-practice-receipts-v1:` with `credit: 'none'`, preserving 100%
 *   backward compatibility with Academy R1 progress & recovery journals.
 */

export interface ContractRef {
  readonly id: string;
  readonly revision: number;
}

export type LabKind =
  | 'network-cli'
  | 'linux-lab'
  | 'packet-lab'
  | 'network-builder'
  | 'code-lab'
  | 'cloud-lab';

export type LabCapability =
  | 'typed-actions'
  | 'check-goals'
  | 'snapshot'
  | 'console'
  | 'packet-trace'
  | 'build-topology'
  | 'code-observation'
  | 'cloud-model';

export interface LabTopologyNode {
  readonly id: string;
  readonly kind: 'device' | 'host' | 'service' | 'segment' | 'workspace';
  readonly label: string;
  readonly ports: readonly string[];
}

export interface LabTopologyLink {
  readonly id: string;
  readonly a: { readonly nodeId: string; readonly port: string };
  readonly b: { readonly nodeId: string; readonly port: string };
  readonly up: boolean;
}

export interface LabTopology {
  readonly id: string;
  readonly revision: number;
  readonly nodes: readonly LabTopologyNode[];
  readonly links: readonly LabTopologyLink[];
}

export interface LabGoalSpec {
  readonly id: string;
  readonly label: string;
}

export interface LabSnapshot<S = Record<string, unknown>> {
  readonly schema: 1;
  readonly attemptId: string;
  readonly resetIndex: number;
  readonly scenarioRef: ContractRef;
  readonly adapterRef: ContractRef;
  readonly topologyRef: ContractRef;
  readonly state: S;
}

export interface LabObservation {
  readonly kind: 'lab-observation';
  readonly execution: 'simulation';
  readonly credit: 'none';
  readonly attemptId: string;
  readonly resetIndex: number;
  readonly scenarioRef: ContractRef;
  readonly adapterRef: ContractRef;
  readonly topologyRef: ContractRef;
  readonly practiceRef: ContractRef;
  readonly passed: boolean;
  readonly goalIds: readonly string[];
}

export interface PracticeReceiptRecord {
  readonly schema: 1;
  readonly kind: 'practice-receipt';
  readonly execution: 'simulation';
  readonly outcome: 'passed';
  readonly credit: 'none';
  readonly attemptId: string;
  readonly resetIndex: number;
  readonly scenario: ContractRef;
  readonly practice: ContractRef;
  readonly adapter: ContractRef;
  readonly topology: ContractRef;
  readonly goalIds: readonly string[];
}

export const STUDIO_PRACTICE_RECEIPT_SCOPE = 'netops-academy-practice-receipts-v1:';

const refKey = (ref: ContractRef) => `${ref.id}.${ref.revision}`;

function receiptStorageKey(rec: PracticeReceiptRecord): string {
  const attemptPart = [rec.scenario, rec.practice, rec.adapter, rec.topology]
    .map(refKey)
    .join(':');
  return `${STUDIO_PRACTICE_RECEIPT_SCOPE}r:${attemptPart}:${rec.attemptId}:${rec.resetIndex}`;
}

export const LAB_CORE_MAX_STRING_LENGTH = 1024;

export function isJsonState(
  value: unknown,
  maxNodes = 4096,
  maxDepthLimit = 12,
  maxStringLength = LAB_CORE_MAX_STRING_LENGTH
): boolean {
  let nodes = 0;
  function check(item: unknown, depth: number): boolean {
    nodes += 1;
    if (nodes > maxNodes || depth > maxDepthLimit) return false;
    if (item === null || typeof item === 'boolean') return true;
    if (typeof item === 'string') return item.length <= maxStringLength;
    if (typeof item === 'number') return Number.isFinite(item);
    if (Array.isArray(item)) {
      for (const child of item) {
        if (!check(child, depth + 1)) return false;
      }
      return true;
    }
    if (typeof item === 'object') {
      const proto = Object.getPrototypeOf(item);
      if (proto !== Object.prototype && proto !== null) return false;
      for (const [key, child] of Object.entries(item as Record<string, unknown>)) {
        if (key.length > maxStringLength) return false;
        if (child === undefined) return false;
        if (!check(child, depth + 1)) return false;
      }
      return true;
    }
    return false;
  }
  return check(value, 0);
}

export function measureJsonStateBudget(value: unknown): {
  nodes: number;
  maxDepth: number;
  maxStringLength: number;
  validJson: boolean;
  withinCoreLimit: boolean;
} {
  let nodes = 0;
  let maxDepth = 0;
  let maxStringLength = 0;
  function visit(item: unknown, depth: number) {
    nodes += 1;
    if (depth > maxDepth) maxDepth = depth;
    if (nodes > 8192 || depth > 20) return;
    if (typeof item === 'string') {
      if (item.length > maxStringLength) maxStringLength = item.length;
      return;
    }
    if (Array.isArray(item)) {
      for (const child of item) visit(child, depth + 1);
    } else if (item && typeof item === 'object') {
      for (const [key, child] of Object.entries(item as Record<string, unknown>)) {
        if (key.length > maxStringLength) maxStringLength = key.length;
        visit(child, depth + 1);
      }
    }
  }
  visit(value, 0);
  const validJson = isJsonState(value, 4096, 12, LAB_CORE_MAX_STRING_LENGTH);
  return {
    nodes,
    maxDepth,
    maxStringLength,
    validJson,
    withinCoreLimit:
      validJson && nodes <= 4096 && maxDepth <= 12 && maxStringLength <= LAB_CORE_MAX_STRING_LENGTH,
  };
}

export function savePracticeReceipt(obs: LabObservation): { ok: boolean; key?: string } {
  if (!obs.passed || obs.goalIds.length === 0) return { ok: false };
  const record: PracticeReceiptRecord = {
    schema: 1,
    kind: 'practice-receipt',
    execution: 'simulation',
    outcome: 'passed',
    credit: 'none',
    attemptId: obs.attemptId,
    resetIndex: obs.resetIndex,
    scenario: obs.scenarioRef,
    practice: obs.practiceRef,
    adapter: obs.adapterRef,
    topology: obs.topologyRef,
    goalIds: [...obs.goalIds],
  };
  try {
    const key = receiptStorageKey(record);
    window.localStorage.setItem(key, JSON.stringify(record));
    return { ok: true, key };
  } catch {
    return { ok: false };
  }
}

export function listPracticeReceipts(): PracticeReceiptRecord[] {
  const results: PracticeReceiptRecord[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(`${STUDIO_PRACTICE_RECEIPT_SCOPE}r:`)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as PracticeReceiptRecord;
      if (parsed?.schema === 1 && parsed?.kind === 'practice-receipt' && parsed?.credit === 'none') {
        results.push(parsed);
      }
    }
  } catch {
    return [];
  }
  return results;
}

export function createAttemptId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
