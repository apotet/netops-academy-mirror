import { DeviceState, InterfaceConfig, InterfaceState, NetworkState, SavedDeviceConfig } from './types';

function configInterfaces(interfaces: Record<string, InterfaceState>): Record<string, InterfaceConfig> {
  return Object.fromEntries(Object.entries(interfaces).map(([name, { operUp: _legacy, ...config }]) => [name, config]));
}

/** Lab-only configuration snapshot; runtime, mode/privilege and links are not saved. */
export function snapshotConfig(
  device: Pick<
    DeviceState,
    | 'hostname'
    | 'interfaces'
    | 'vlans'
    | 'routes'
    | 'stp'
    | 'bannerMotd'
    | 'enableSecret'
    | 'servicePasswordEncryption'
    | 'domainName'
    | 'sshVersion'
    | 'sshRsaKeyBits'
    | 'defaultGateway'
    | 'ipRouting'
    | 'users'
    | 'lines'
    | 'ospf'
    | 'acls'
    | 'dhcpExcluded'
    | 'dhcpPools'
    | 'aaa'
    | 'dot1xSystemAuth'
    | 'eemApplets'
    | 'vrfs'
    | 'bgp'
    | 'multicast'
    | 'qos'
    | 'ot'
    | 'dcFabric'
    | 'sdAccess'
    | 'sdWan'
    | 'netDevOps'
    | 'haCore'
    | 'spCore'
    | 'ipv6Policy'
    | 'natVpn'
    | 'secEdge'
    | 'observability'
    | 'oobm'
    | 'opsTshoot'
    | 'firewall'
    | 'wireless'
    | 'loggingBufferedSize'
  >
): SavedDeviceConfig {
  return structuredClone({
    ...(device.stp !== undefined ? { stp: device.stp } : {}),
    hostname: device.hostname,
    interfaces: configInterfaces(device.interfaces),
    vlans: device.vlans,
    routes: device.routes,
    ...(device.bannerMotd !== undefined ? { bannerMotd: device.bannerMotd } : {}),
    ...(device.enableSecret !== undefined ? { enableSecret: device.enableSecret } : {}),
    ...(device.servicePasswordEncryption !== undefined
      ? { servicePasswordEncryption: device.servicePasswordEncryption }
      : {}),
    ...(device.domainName !== undefined ? { domainName: device.domainName } : {}),
    ...(device.sshVersion !== undefined ? { sshVersion: device.sshVersion } : {}),
    ...(device.sshRsaKeyBits !== undefined ? { sshRsaKeyBits: device.sshRsaKeyBits } : {}),
    ...(device.defaultGateway !== undefined ? { defaultGateway: device.defaultGateway } : {}),
    ...(device.ipRouting !== undefined ? { ipRouting: device.ipRouting } : {}),
    ...(device.users !== undefined ? { users: device.users } : {}),
    ...(device.lines !== undefined ? { lines: device.lines } : {}),
    ...(device.ospf !== undefined ? { ospf: device.ospf } : {}),
    ...(device.acls !== undefined ? { acls: device.acls } : {}),
    ...(device.dhcpExcluded !== undefined ? { dhcpExcluded: device.dhcpExcluded } : {}),
    ...(device.dhcpPools !== undefined ? { dhcpPools: device.dhcpPools } : {}),
    ...(device.aaa !== undefined ? { aaa: device.aaa } : {}),
    ...(device.dot1xSystemAuth !== undefined ? { dot1xSystemAuth: device.dot1xSystemAuth } : {}),
    ...(device.eemApplets !== undefined ? { eemApplets: device.eemApplets } : {}),
    ...(device.vrfs !== undefined ? { vrfs: device.vrfs } : {}),
    ...(device.bgp !== undefined ? { bgp: device.bgp } : {}),
    ...(device.multicast !== undefined ? { multicast: device.multicast } : {}),
    ...(device.qos !== undefined ? { qos: device.qos } : {}),
    ...(device.ot !== undefined ? { ot: device.ot } : {}),
    ...(device.dcFabric !== undefined ? { dcFabric: device.dcFabric } : {}),
    ...(device.sdAccess !== undefined ? { sdAccess: device.sdAccess } : {}),
    ...(device.sdWan !== undefined ? { sdWan: device.sdWan } : {}),
    ...(device.netDevOps !== undefined ? { netDevOps: device.netDevOps } : {}),
    ...(device.haCore !== undefined ? { haCore: device.haCore } : {}),
    ...(device.spCore !== undefined ? { spCore: device.spCore } : {}),
    ...(device.ipv6Policy !== undefined ? { ipv6Policy: device.ipv6Policy } : {}),
    ...(device.natVpn !== undefined ? { natVpn: device.natVpn } : {}),
    ...(device.secEdge !== undefined ? { secEdge: device.secEdge } : {}),
    ...(device.observability !== undefined ? { observability: device.observability } : {}),
    ...(device.oobm !== undefined ? { oobm: device.oobm } : {}),
    ...(device.opsTshoot !== undefined ? { opsTshoot: device.opsTshoot } : {}),
    ...(device.firewall !== undefined ? { firewall: device.firewall } : {}),
    ...(device.wireless !== undefined ? { wireless: device.wireless } : {}),
    ...(device.loggingBufferedSize !== undefined ? { loggingBufferedSize: device.loggingBufferedSize } : {}),
  });
}

export function initializeStartupConfigs(state: NetworkState): NetworkState {
  const next = structuredClone(state);
  for (const device of Object.values(next.devices)) {
    // Accept old scenarios and startup snapshots, but discard their cached runtime.
    device.interfaces = configInterfaces(device.interfaces);
    device.startupConfig = snapshotConfig(device.startupConfig ?? device);
  }
  return next;
}

export function hasUnsavedChanges(device: DeviceState): boolean {
  return !device.startupConfig ||
    JSON.stringify(snapshotConfig(device)) !== JSON.stringify(snapshotConfig(device.startupConfig));
}

export function saveStartup(device: DeviceState): void {
  device.startupConfig = snapshotConfig(device);
  device.startupSavedCount = (device.startupSavedCount ?? 0) + 1;
}

export function reloadFromStartup(device: DeviceState): void {
  if (!device.startupConfig) throw new Error('Startup configuration not initialized');
  const saved = snapshotConfig(device.startupConfig);
  device.startupConfig = saved;
  if (saved.stp === undefined) delete device.stp;
  else device.stp = structuredClone(saved.stp);
  device.hostname = saved.hostname;
  device.interfaces = structuredClone(saved.interfaces);
  device.vlans = structuredClone(saved.vlans);
  device.routes = structuredClone(saved.routes);

  const optKeys = [
    'bannerMotd',
    'enableSecret',
    'servicePasswordEncryption',
    'domainName',
    'sshVersion',
    'sshRsaKeyBits',
    'defaultGateway',
    'ipRouting',
    'users',
    'lines',
    'ospf',
    'acls',
    'dhcpExcluded',
    'dhcpPools',
    'aaa',
    'dot1xSystemAuth',
    'eemApplets',
    'vrfs',
    'bgp',
    'multicast',
    'qos',
    'ot',
    'dcFabric',
    'sdAccess',
    'sdWan',
    'netDevOps',
    'haCore',
    'spCore',
    'ipv6Policy',
    'natVpn',
    'secEdge',
    'observability',
    'oobm',
    'opsTshoot',
    'firewall',
    'wireless',
    'loggingBufferedSize',
  ] as const;
  for (const key of optKeys) {
    if (saved[key] === undefined) {
      delete device[key];
    } else {
      (device as unknown as Record<string, unknown>)[key] = structuredClone(saved[key]);
    }
  }

  if (device.syslogRuntime) {
    device.syslogRuntime = {
      ...device.syslogRuntime,
      activeDebugs: [],
      loggingBufferedSize: saved.loggingBufferedSize ?? 65536,
    };
  }
  delete device.lastFirewallProbe;
  device.modeCtx = { mode: 'exec' };
  device.privilege = 0;
}
