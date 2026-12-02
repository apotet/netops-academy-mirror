import type { DeviceState } from '../../cli-lab/engine/types';

const commandsByGoal: Readonly<Record<string, string>> = {
  'node-passport-read': 'cat /home/learner/inbox/node-passport.txt',
  'asset-id-recorded': 'echo NETOPS-042 > /home/learner/handover/asset-id.txt',
  'owner-search-only': 'chmod 0740 /lab/reports',
  'report-read-after-fix': 'cat /lab/reports/daily.txt',
  'eth0-up': 'ip link set eth0 up',
  'eth0-cidr-24': 'ip addr replace 10.10.20.15/24 dev eth0',
  'default-route': 'ip route replace default via 10.10.20.1 dev eth0',
  'ping-monitoring': 'ping 10.99.0.5',
  'api-conf-mode-0640': 'chmod 0640 /etc/netops/api.conf',
  'netops-api-active': 'systemctl start netops-api',
  'app01-eth0-up': 'ip link set eth0 up',
  'cross-vlan-ping-ok': 'ping 10.10.10.20',
};

interface LinuxTaskStep {
  id: string;
  instruction: string;
  completed: boolean;
  command?: string;
  console: 'linux' | 'switch';
}

export function buildLinuxTaskSteps(
  goals: readonly { id: string; label: string; passed: boolean }[],
  switchDevice?: DeviceState,
): LinuxTaskStep[] {
  return goals.flatMap((goal): LinuxTaskStep[] => {
    const step: LinuxTaskStep = {
      id: goal.id,
      instruction: goal.label,
      completed: goal.passed,
      command: commandsByGoal[goal.id],
      console: 'linux',
    };
    if (goal.id !== 'cross-vlan-ping-ok' || !switchDevice) return [step];

    const port = switchDevice.interfaces['FastEthernet0/1'];
    const completed = Boolean(port?.adminUp && port.switchport?.mode === 'access' && port.switchport.accessVlan === 10);
    const { mode, ifName } = switchDevice.modeCtx;
    let command;
    if (mode === 'exec') command = 'enable';
    else if (mode === 'privileged') command = 'configure terminal';
    else if (mode === 'config') command = 'interface FastEthernet0/1';
    else if (mode !== 'config-if' || ifName !== 'FastEthernet0/1') command = 'exit';
    else if (port?.switchport?.mode !== 'access') command = 'switchport mode access';
    else if (port.switchport.accessVlan !== 10) command = 'switchport access vlan 10';
    else command = 'no shutdown';

    return [{
      id: 'configure-sw1-access',
      instruction: 'Включите Fa0/1 на SW1 и назначьте порту access VLAN 10.',
      completed,
      command,
      console: 'switch',
    }, step];
  });
}
