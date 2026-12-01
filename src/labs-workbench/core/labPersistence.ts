/**
 * Local persistence for Network CLI and Linux Lab sessions across browser reloads (F5).
 *
 * Preserves full NetworkState (including running-config AND startup-config) and
 * LinuxHostState per scenario in localStorage.
 * Cleared explicitly on Reset or when entering Exam/Drill modes so graded checks
 * always start from a clean initial state.
 */

import type { NetworkState, Scenario } from '../../cli-lab/engine/types';
import type { LinuxHostState } from '../engines/linuxEngine';

const CLI_STATE_PREFIX = 'netops-cli-state-v2:';
const CLI_ACTIVE_SCENARIO_KEY = 'netops-cli-active-scenario-v1';
const LINUX_STATE_PREFIX = 'netops-linux-state-v2:';
const LINUX_ACTIVE_SCENARIO_KEY = 'netops-linux-active-scenario-v1';

export interface PersistedCliSession {
  readonly version: 2;
  readonly scenarioId: string;
  readonly netState: NetworkState;
  readonly selectedNodeId: string;
  readonly hostShells: Record<string, LinuxHostState>;
  readonly savedAt: number;
}

export interface PersistedLinuxSession {
  readonly version: 2;
  readonly scenarioId: string;
  readonly hostState: LinuxHostState;
  readonly switchState: NetworkState;
  readonly activeConsole: 'linux' | 'switch';
  readonly savedAt: number;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadActiveCliScenarioId(): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(CLI_ACTIVE_SCENARIO_KEY);
  } catch {
    return null;
  }
}

export function saveActiveCliScenarioId(scenarioId: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(CLI_ACTIVE_SCENARIO_KEY, scenarioId);
  } catch {
    // ignore quota / iframe privacy errors
  }
}

export function loadCliSession(scenario: Scenario): PersistedCliSession | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${CLI_STATE_PREFIX}${scenario.id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedCliSession;
    if (
      !parsed ||
      parsed.version !== 2 ||
      parsed.scenarioId !== scenario.id ||
      !parsed.netState ||
      !parsed.netState.devices ||
      !Array.isArray(parsed.netState.links)
    ) {
      return null;
    }
    // Validate that all baseline scenario devices still exist in persisted state
    for (const devId of Object.keys(scenario.initialState.devices)) {
      if (!parsed.netState.devices[devId]) return null;
    }
    if (!parsed.netState.devices[parsed.netState.activeDeviceId]) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCliSession(
  scenarioId: string,
  netState: NetworkState,
  selectedNodeId: string,
  hostShells: Record<string, LinuxHostState>
): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const payload: PersistedCliSession = {
      version: 2,
      scenarioId,
      netState,
      selectedNodeId,
      hostShells,
      savedAt: Date.now(),
    };
    storage.setItem(`${CLI_STATE_PREFIX}${scenarioId}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCliSession(scenarioId: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(`${CLI_STATE_PREFIX}${scenarioId}`);
  } catch {
    // ignore
  }
}

export function loadActiveLinuxScenarioId(): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(LINUX_ACTIVE_SCENARIO_KEY);
  } catch {
    return null;
  }
}

export function saveActiveLinuxScenarioId(scenarioId: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(LINUX_ACTIVE_SCENARIO_KEY, scenarioId);
  } catch {
    // ignore
  }
}

export function loadLinuxSession(scenarioId: string): PersistedLinuxSession | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${LINUX_STATE_PREFIX}${scenarioId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedLinuxSession;
    if (
      !parsed ||
      parsed.version !== 2 ||
      parsed.scenarioId !== scenarioId ||
      !parsed.hostState ||
      !Array.isArray(parsed.hostState.interfaces) ||
      !parsed.switchState ||
      !parsed.switchState.devices
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveLinuxSession(
  scenarioId: string,
  hostState: LinuxHostState,
  switchState: NetworkState,
  activeConsole: 'linux' | 'switch'
): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const payload: PersistedLinuxSession = {
      version: 2,
      scenarioId,
      hostState,
      switchState,
      activeConsole,
      savedAt: Date.now(),
    };
    storage.setItem(`${LINUX_STATE_PREFIX}${scenarioId}`, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function clearLinuxSession(scenarioId: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(`${LINUX_STATE_PREFIX}${scenarioId}`);
  } catch {
    // ignore
  }
}
