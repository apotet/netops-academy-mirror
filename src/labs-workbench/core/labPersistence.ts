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

const BUILDER_GRAPH_KEY = 'netops-builder-graph-v1';
const BUILDER_SCENARIO_KEY = 'netops-builder-scenario-v1';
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
  readonly cableUp?: boolean;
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

type TopologyPositions = Record<string, { x: number; y: number }>;
const positionsKey = (id: string) => `netops-topology-positions-v1:${id}`;

export function loadTopologyPositions(id?: string): TopologyPositions {
  if (!id) return {};
  try {
    const saved = JSON.parse(getStorage()?.getItem(positionsKey(id)) ?? 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, TopologyPositions[string]] => {
      const point = entry[1] as TopologyPositions[string] | null;
      return Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y));
    }));
  } catch {
    return {};
  }
}

export function saveTopologyPositions(id: string | undefined, positions: TopologyPositions) {
  if (!id) return;
  try {
    const storage = getStorage();
    if (Object.keys(positions).length) storage?.setItem(positionsKey(id), JSON.stringify(positions));
    else storage?.removeItem(positionsKey(id));
  } catch {
    // The canvas still works when storage is disabled.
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

function isNetworkState(value: unknown): value is NetworkState {
  if (!value || typeof value !== 'object') return false;
  const state = value as NetworkState;
  return Boolean(state.devices?.[state.activeDeviceId] && Array.isArray(state.links));
}

export function loadBuilderGraph(): { state: NetworkState; revision: number } | null {
  try {
    const saved = JSON.parse(getStorage()?.getItem(BUILDER_GRAPH_KEY) ?? 'null');
    return isNetworkState(saved?.state) && Number.isSafeInteger(saved.revision) ? saved : null;
  } catch {
    return null;
  }
}

export function saveBuilderGraph(state: NetworkState, revision: number) {
  try {
    getStorage()?.setItem(BUILDER_GRAPH_KEY, JSON.stringify({ state, revision }));
  } catch {
    // Workbench state remains available in memory.
  }
}

export function loadBuilderScenario(): Scenario | null {
  try {
    const saved = JSON.parse(getStorage()?.getItem(BUILDER_SCENARIO_KEY) ?? 'null');
    return typeof saved?.id === 'string' && saved.id.startsWith('builder-custom-') &&
      isNetworkState(saved.initialState) && Array.isArray(saved.goals) && Array.isArray(saved.steps) ? saved : null;
  } catch {
    return null;
  }
}

export function saveBuilderScenario(scenario: Scenario) {
  try {
    getStorage()?.setItem(BUILDER_SCENARIO_KEY, JSON.stringify(scenario));
  } catch {
    // Workbench state remains available in memory.
  }
}

export function loadCliSession(scenario: Scenario, editable = false): PersistedCliSession | null {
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
    if (scenario.id === 'arch-sdaccess-lisp-sgt') {
      const edge = parsed.netState.devices.edge1;
      const sgacls = scenario.initialState.devices.edge1?.sdAccess?.sgacls;
      if (edge && sgacls) {
        edge.sdAccess ??= { sgtMaps: [], sgtPolicies: [] };
        edge.sdAccess.sgacls ??= structuredClone(sgacls);
        if (edge.startupConfig) {
          edge.startupConfig.sdAccess ??= { sgtMaps: [], sgtPolicies: [] };
          edge.startupConfig.sdAccess.sgacls ??= structuredClone(sgacls);
        }
      }
    }
    if (scenario.id === 'ccie-ipv6-dualstack-ospfv3-bgp' && !parsed.netState.devices.corev6) {
      // Preserve the learner's configuration while adding the preconfigured OSPFv3 neighbor.
      const core = scenario.initialState.devices.corev6;
      const link = scenario.initialState.links.find(({ a, b }) => a === 'corev6' || b === 'corev6');
      if (core && link) {
        parsed.netState.devices.corev6 = structuredClone(core);
        parsed.netState.links.push({ ...link });
        const edge = parsed.netState.devices.edge1;
        for (const config of [edge, edge?.startupConfig]) {
          const address = config?.interfaces['GigabitEthernet0/0']?.ipv4;
          if (address?.address === '10.10.0.1' && address.prefix === 30) address.address = '10.20.0.1';
        }
      }
    }
    if (scenario.id === 'sec-nat-pat-ipsec-ikev2') {
      const hq = parsed.netState.devices.hqgw;
      for (const config of [hq, hq?.startupConfig]) {
        const address = config?.interfaces['GigabitEthernet0/0']?.ipv4;
        if (address?.address === '198.51.100.2' && address.prefix === 30) address.address = '203.0.113.2';
      }
    }
    if (!editable && scenario.vendor === 'eltex-mes' && parsed.netState.links.length === 0 &&
      !Object.values(parsed.netState.devices).some((device) => device.vendor === 'linux-host')) {
      // Older Eltex pilot sessions had only the MES device. Restore the authored
      // host wiring without losing the learner's running or startup configuration.
      for (const host of Object.values(scenario.initialState.devices)) {
        if (host.vendor === 'linux-host') parsed.netState.devices[host.id] = structuredClone(host);
      }
      parsed.netState.links = structuredClone(scenario.initialState.links);
    }
    // Validate that all baseline scenario devices still exist in persisted state
    if (!editable && Object.keys(scenario.initialState.devices).some((id) => !parsed.netState.devices[id])) {
      return null;
    }
    if (!parsed.netState.devices[parsed.netState.activeDeviceId]) {
      return null;
    }
    if (scenario.id === 'capstone-dc-wan-sre-blackout') {
      // Keep the existing NetFlow configuration in attempts using the former monitor name.
      const border = parsed.netState.devices['cap-bgp1'];
      for (const config of [border, border?.startupConfig]) {
        const monitors = config?.observability?.flowMonitors;
        const oldMonitor = monitors?.['SOC-MON'];
        if (!config || !monitors || !oldMonitor || monitors.SOC_MON) continue;
        monitors.SOC_MON = { ...oldMonitor, name: 'SOC_MON' };
        delete monitors['SOC-MON'];
        for (const iface of Object.values(config.interfaces)) {
          if (iface.flowMonitorIn === 'SOC-MON') iface.flowMonitorIn = 'SOC_MON';
        }
      }
      if (border?.modeCtx.flowMonitorName === 'SOC-MON' && !border.observability?.flowMonitors['SOC-MON']) {
        border.modeCtx.flowMonitorName = 'SOC_MON';
      }
    }
    if (scenario.id === 'l3-router-on-a-stick') {
      // Older attempts have the same clients, but their default gateways were not modeled.
      for (const id of ['pc1', 'pc2']) {
        const host = parsed.netState.devices[id];
        const gateway = scenario.initialState.devices[id]?.routes[0];
        const isDefault = (route: { prefix: string; prefixLen: number }) =>
          route.prefix === '0.0.0.0' && route.prefixLen === 0;
        if (!host || !gateway || host.startupConfig?.routes.some(isDefault)) continue;
        const shell = parsed.hostShells?.[id];
        const shellGateway = shell?.routes.find(route => route.destination === 'default' && route.gateway)?.gateway;
        if (!host.routes.some(isDefault)) host.routes.push({ ...gateway, nextHop: shellGateway ?? gateway.nextHop });
        if (host.startupConfig) host.startupConfig.routes.push(gateway);
        if (shell && !shellGateway) shell.routes.push({ destination: 'default', gateway: gateway.nextHop, dev: 'eth0' });
      }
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
  activeConsole: 'linux' | 'switch',
  cableUp = true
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
      cableUp,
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
