import type { DeviceState } from '../../cli-lab/engine/types';
import { getInterfaceIpv4List, isLinuxInterfaceOperUp, type LinuxHostState } from '../engines/linuxEngine';

const commandsByGoal: Readonly<Record<string, string>> = {
  // Трек 0 · Первые шаги (0.1–0.5)
  'intro-whoami': 'whoami',
  'intro-hostname': 'hostname',
  'intro-pwd': 'pwd',
  'intro-ls': 'ls',
  'cd-into-workspace': 'cd workspace',
  'ls-hidden-workspace': 'ls -la',
  'read-env-hint': 'cat .env.hint',
  'cd-parent-return': 'cd ..',
  'find-incident-log': 'find /var/log -name "*.log"',
  'read-incident-log': 'cat /var/log/netops/app-incident.log',
  'grep-error-lines': 'grep ERROR /var/log/netops/app-incident.log',
  'mkdir-shift-dir': 'mkdir shift',
  'touch-shift-log': 'touch shift/log.txt',
  'echo-first-line': 'echo "SHIFT=DAY" > shift/log.txt',
  'echo-append-line': 'echo "STATUS=READY" >> shift/log.txt',
  'node-passport-read': 'cat /home/learner/inbox/node-passport.txt',
  'asset-id-recorded': 'echo NETOPS-042 > /home/learner/handover/asset-id.txt',
  // Трек 1 · Права и владельцы (1.1–1.3)
  'inspect-key-perms': 'stat .ssh/id_netops',
  'key-mode-0600': 'chmod 0600 .ssh/id_netops',
  'deploy-env-readable': 'chmod u+r deploy.env',
  'deploy-env-read': 'cat deploy.env',
  'inspect-collector-owner': 'ls -la /etc/netops',
  'chown-collector-conf': 'chown netops:netops /etc/netops/collector.conf',
  'chown-metrics-db': 'chown netops:netops /var/lib/netops/metrics.db',
  'owner-search-only': 'chmod 0740 /lab/reports',
  'report-read-after-fix': 'cat /lab/reports/daily.txt',
  // Трек 2 · Процессы, логи и сервисы (2.1–2.3)
  'svc-check-ps': 'ps aux',
  'svc-check-status': 'systemctl status node-exporter',
  'svc-exporter-active': 'systemctl start node-exporter',
  'svc-check-ss': 'ss -tulpn',
  'log-worker-read': 'tail -n 5 /var/log/netops/worker.log',
  'log-error-found': 'grep ERROR /var/log/netops/worker.log',
  'worker-dir-created': 'mkdir /var/lib/netops-worker',
  'worker-service-active': 'systemctl restart netops-worker',
  'api-conf-mode-0640': 'chmod 0640 /etc/netops/api.conf',
  'netops-api-active': 'systemctl start netops-api',
  // Трек 3 · Сеть в Linux (3.1–3.3)
  'net-inspect-addr': 'ip a',
  'net-inspect-route': 'ip r',
  'net-ping-gw-ok': 'ping 10.20.0.1',
  'link32-eth0-up': 'ip link set eth0 up',
  'link32-cidr-24': 'ip addr replace 10.20.0.25/24 dev eth0',
  'link32-ping-gw': 'ping 10.20.0.1',
  'eth0-up': 'ip link set eth0 up',
  'eth0-cidr-24': 'ip addr replace 10.10.20.25/24 dev eth0',
  'default-route': 'ip route replace default via 10.10.20.1 dev eth0',
  'ping-monitoring': 'ping 10.99.0.5',
  // Трек 4 · Кросс-топология, VLSM и VLAN (4.1, 4.4, 4.5)
  'app01-eth0-up': 'ip link set eth0 up',
  'cross-vlan-ping-ok': 'ping 10.10.10.20',
  'vlsm-inspect-net': 'ip a',
  'vlsm-mask-25-clean': 'ip addr add 10.20.4.10/25 dev eth0',
  'vlsm-default-gw-preserved': 'ip route replace default via 10.20.4.1 dev eth0',
  'vlsm-ping-dept70': 'ping -c 3 10.20.4.70',
  'vlan-subifs-created': 'ip link add link eth0 name eth0.10 type vlan id 10',
  'vlan-ips-assigned': 'ip addr add 192.168.10.2/24 dev eth0.10',
  'vlan-subifs-up': 'ip link set eth0.10 up',
  'vlan-ping-gateways': 'ping -c 2 192.168.10.1',
  'dns-diagnose-cause': 'cat /etc/hosts',
  'dns-clean-etc-hosts': "sed -i '/api.corp.local/d' /etc/hosts",
  'dns-fix-resolv-conf': 'echo "nameserver 10.20.4.2" > /etc/resolv.conf',
  'dns-verify-resolution': 'dig +short api.corp.local',
  // Трек 5 · Безопасность, Firewall и NAT (5.1, 5.2, 5.3)
  'ssh-inspect-baseline': 'cat /etc/ssh/sshd_config',
  'ssh-fix-key-perms': 'chmod 700 /home/netops/.ssh',
  'ssh-hardened-config': "sudo sed -i 's/^Port 22/Port 2222/; s/^PermitRootLogin yes/PermitRootLogin no/; s/^PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config",
  'ssh-validated-reloaded-2222': 'sudo sshd -t',
  'ufw-default-policies': 'ufw default deny incoming',
  'ufw-ssh-admin-only': 'ufw allow from 10.10.50.0/26 to any port 22 proto tcp',
  'ufw-https-and-no-8080': 'ufw allow 443/tcp',
  'ufw-active-and-verified': 'ufw enable',
  'nat-inspect-baseline': 'ip a',
  'nat-ip-forward-enabled': 'echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf',
  'nat-masquerade-wan': 'iptables -t nat -A POSTROUTING -s 10.30.0.0/24 -o eth0 -j MASQUERADE',
  'nat-verify-lan-egress': 'ping -c 2 -I eth1 8.8.8.8',
};

function resolveDynamicCommand(goalId: string, hostState?: LinuxHostState): string | undefined {
  if (!hostState) return commandsByGoal[goalId];
  const ran = hostState.flags.ranCommands ?? [];

  if (goalId === 'vlsm-inspect-net') {
    if (!ran.includes('ip-addr')) return 'ip a';
    return 'ip r';
  }
  if (goalId === 'vlsm-mask-25-clean') {
    const eth0 = hostState.interfaces.find((i) => i.name === 'eth0');
    const addrs = eth0 ? getInterfaceIpv4List(eth0) : [];
    if (!eth0?.adminUp) return 'ip link set eth0 up';
    if (!addrs.some((a) => a.address === '10.20.4.10' && a.prefix === 25)) {
      return 'ip addr add 10.20.4.10/25 dev eth0';
    }
    const stale = addrs.find((a) => !(a.address === '10.20.4.10' && a.prefix === 25));
    if (stale) return `ip addr del ${stale.address}/${stale.prefix} dev eth0`;
  }
  if (goalId === 'vlan-subifs-created') {
    const v10 = hostState.interfaces.find((i) => i.name === 'eth0.10');
    const v20 = hostState.interfaces.find((i) => i.name === 'eth0.20');
    if (!v10) return 'ip link add link eth0 name eth0.10 type vlan id 10';
    if (v10.vlanId !== 10) return 'ip link del eth0.10';
    if (!v20) return 'ip link add link eth0 name eth0.20 type vlan id 20';
    if (v20.vlanId !== 20) return 'ip link del eth0.20';
  }
  if (goalId === 'vlan-ips-assigned') {
    const v10 = hostState.interfaces.find((i) => i.name === 'eth0.10');
    const v20 = hostState.interfaces.find((i) => i.name === 'eth0.20');
    const has10 = v10 && getInterfaceIpv4List(v10).some((a) => a.address === '192.168.10.2' && a.prefix === 24);
    if (!has10) return 'ip addr add 192.168.10.2/24 dev eth0.10';
    const has20 = v20 && getInterfaceIpv4List(v20).some((a) => a.address === '192.168.20.2' && a.prefix === 24);
    if (!has20) return 'ip addr add 192.168.20.2/24 dev eth0.20';
  }
  if (goalId === 'vlan-subifs-up') {
    const v10 = hostState.interfaces.find((i) => i.name === 'eth0.10');
    const v20 = hostState.interfaces.find((i) => i.name === 'eth0.20');
    if (v10 && !isLinuxInterfaceOperUp(v10, hostState.interfaces)) return 'ip link set eth0.10 up';
    if (v20 && !isLinuxInterfaceOperUp(v20, hostState.interfaces)) return 'ip link set eth0.20 up';
  }
  if (goalId === 'vlan-ping-gateways') {
    if (!hostState.flags.successfulPings.includes('192.168.10.1')) return 'ping -c 2 192.168.10.1';
    return 'ping -c 2 192.168.20.1';
  }
  if (goalId === 'ufw-default-policies') {
    const fw = hostState.firewall;
    if (fw?.defaultIncoming !== 'deny') return 'ufw default deny incoming';
    return 'ufw default allow outgoing';
  }
  if (goalId === 'dns-diagnose-cause') {
    if (!hostState.flags.readFiles.includes('/etc/hosts')) return 'cat /etc/hosts';
    if (!hostState.flags.readFiles.includes('/etc/resolv.conf')) return 'cat /etc/resolv.conf';
    if (!ran.includes('tcpdump-53')) return 'tcpdump -ni eth0 port 53';
    return 'getent hosts api.corp.local';
  }
  if (goalId === 'dns-verify-resolution') {
    if (!ran.includes('dns-verified:api.corp.local=10.20.4.50')) return 'dig +short api.corp.local';
    return 'dig +short db.corp.local';
  }
  if (goalId === 'ssh-inspect-baseline') {
    if (!hostState.flags.readFiles.includes('/etc/ssh/sshd_config')) return 'cat /etc/ssh/sshd_config';
    return 'ls -la /home/netops/.ssh';
  }
  if (goalId === 'ssh-fix-key-perms') {
    const sshDir = hostState.vfs['/home/netops/.ssh'];
    if (sshDir?.mode !== '0700') return 'chmod 700 /home/netops/.ssh';
    return 'chmod 600 /home/netops/.ssh/authorized_keys';
  }
  if (goalId === 'ssh-validated-reloaded-2222') {
    const cfg = hostState.vfs['/etc/ssh/sshd_config']?.content ?? '';
    const ssh = hostState.sshHardening;
    if (ssh?.validatedConfigContent !== cfg) return 'sudo sshd -t';
    if (ssh?.runningPort !== 2222 || ssh?.reloadedWithoutTest) return 'sudo systemctl reload sshd';
    return 'ss -tulpn';
  }
  if (goalId === 'ufw-active-and-verified') {
    const fw = hostState.firewall;
    if (!fw?.active) return 'ufw enable';
    return 'ufw status verbose';
  }
  if (goalId === 'nat-inspect-baseline') {
    if (!ran.includes('ip-addr') && !ran.includes('ip-link')) return 'ip a';
    if (!ran.includes('sysctl-read')) return 'sysctl net.ipv4.ip_forward';
    return 'iptables -t nat -L -n -v';
  }
  if (goalId === 'nat-ip-forward-enabled') {
    const sysctlConf = hostState.vfs['/etc/sysctl.conf']?.content ?? '';
    const persisted = /^\s*net\.ipv4\.ip_forward\s*=\s*1/m.test(sysctlConf);
    if (!persisted) return 'echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf';
    return 'sysctl -p';
  }
  if (goalId === 'nat-verify-lan-egress') {
    if (!hostState.nat?.lanNatVerified) return 'ping -c 2 -I eth1 8.8.8.8';
    return 'iptables -t nat -L POSTROUTING -n -v';
  }
  return commandsByGoal[goalId];
}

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
  hostState?: LinuxHostState,
): LinuxTaskStep[] {
  return goals.flatMap((goal): LinuxTaskStep[] => {
    const step: LinuxTaskStep = {
      id: goal.id,
      instruction: goal.label,
      completed: goal.passed,
      command: resolveDynamicCommand(goal.id, hostState),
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
