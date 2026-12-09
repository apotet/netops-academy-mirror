import type { DeviceState } from '../../cli-lab/engine/types';
import { evaluateSchedulerConfig, evaluateSudoersPolicy, getInterfaceIpv4List, isBridgeL3Ready, isLinuxInterfaceOperUp, type LinuxHostState } from '../engines/linuxEngine';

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
  // Трек 1 · 1.4 sudoers
  'sudoers-inspect-baseline': 'sudo cat /etc/sudoers',
  'sudoers-dropin-policy-safe': 'echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx" | sudo tee /etc/sudoers.d/deploy',
  'sudoers-visudo-validated': 'sudo visudo -cf /etc/sudoers.d/deploy',
  'sudoers-verify-allow-deny': 'sudo -u deploy sudo /usr/bin/systemctl restart nginx',
  // Трек 2 · 2.4 cron & systemd timers
  'sched-diagnose-failure': 'journalctl -u netops-health.service',
  'sched-fix-paths-and-env': "sudo sed -i 's|ExecStart=scripts/netops-health.sh|ExecStart=/usr/local/bin/netops-health.sh|' /etc/systemd/system/netops-health.service",
  'sched-reload-enable-timer': 'sudo systemctl daemon-reload',
  'sched-verify-run-logs-artifact': 'systemctl list-timers',
  // Трек 9 · 9.2 Linux + Cisco SW-EDGE
  'bridge-diagnose-both-sides': 'ip a',
  'bridge-cisco-trunk-up': 'enable',
  'bridge-linux-l3-fixed': 'ip addr add 10.20.20.10/24 dev eth0.20',
  'lvm-diagnose-storage': 'df -h && lsblk && pvs && vgs && lvs',
  'lvm-pv-vg-extended': 'pvcreate /dev/sdb && vgextend vg_data /dev/sdb',
  'lvm-lv-and-fs-extended': 'lvextend -r -L +10G /dev/vg_data/lv_pg',
  'lvm-verify-capacity': 'lvs && df -h /var/lib/postgresql',
  'ro-inspect-ifaces': 'ip a',
  'ro-inspect-routes-neigh': 'ip r && ip neigh',
  'ro-inspect-sockets': 'ss -tulpn',
  'ro-ping-gw-intact': 'ping -c 2 10.10.4.1',
  'net42-inspect-down': 'ip a',
  'net42-assign-ip-24': 'ip addr add 10.10.20.15/24 dev eth0',
  'net42-link-up': 'ip link set eth0 up',
  'net42-verify-config-ping': 'ip a && ping -c 2 10.10.20.1',
  'net43-diagnose': 'ip a && ip r && ip neigh',
  'net43-fix-mask-clean': 'ip addr add 10.10.30.12/24 dev eth0 && ip addr del 10.10.30.12/28 dev eth0',
  'net43-fix-default-gw': 'ip route replace default via 10.10.30.1 dev eth0',
  'net43-verify-gw-neigh-remote': 'ping -c 2 10.10.30.1 && ip neigh && ping -c 2 10.99.30.10',
  'web61-diagnose': 'ss -tulpn && cat /etc/nginx/sites-available/api.conf && curl -i -H "Host: api.corp.local" http://127.0.0.1/',
  'web61-config-proxy': "printf 'server {\n    listen 80;\n    server_name api.corp.local;\n    location / {\n        proxy_pass http://127.0.0.1:8080;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n    }\n}\n' | sudo tee /etc/nginx/sites-available/api.conf",
  'web61-test-and-reload': 'sudo nginx -t && sudo systemctl reload nginx',
  'web61-verify-curl': 'curl -i -H "Host: api.corp.local" http://127.0.0.1/',
  'web62-diagnose-chain': 'curl -i http://127.0.0.1/api/orders && cat /var/log/nginx/error.log && ss -tulpn && journalctl -u app-backend',
  'web62-fix-nginx-upstream-timeout': "printf 'server {\n    listen 80;\n    server_name _;\n    location / {\n        proxy_pass http://127.0.0.1:9000;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_read_timeout 30s;\n    }\n}\n' | sudo tee /etc/nginx/sites-available/prod.conf",
  'web62-start-postgresql': 'sudo systemctl start postgresql',
  'web62-verify-both-endpoints': 'curl -i http://127.0.0.1/api/orders && curl -i http://127.0.0.1/api/reports',
  'web63-diagnose-tls': 'openssl x509 -in /etc/ssl/certs/portal-expired.crt -noout -dates -subject && curl -I http://portal.corp.local',
  'web63-attach-new-pair': "printf 'server {\n    listen 80;\n    server_name portal.corp.local;\n    return 301 https://$host$request_uri;\n}\nserver {\n    listen 443 ssl;\n    server_name portal.corp.local;\n    ssl_certificate /etc/ssl/certs/portal-new.crt;\n    ssl_certificate_key /etc/ssl/private/portal-new.key;\n    location / {\n        return 200 Portal_OK;\n    }\n}\n' | sudo tee /etc/nginx/sites-available/portal.conf",
  'web63-http-301-redirect': "printf 'server {\n    listen 80;\n    server_name portal.corp.local;\n    return 301 https://$host$request_uri;\n}\nserver {\n    listen 443 ssl;\n    server_name portal.corp.local;\n    ssl_certificate /etc/ssl/certs/portal-new.crt;\n    ssl_certificate_key /etc/ssl/private/portal-new.key;\n    location / {\n        return 200 Portal_OK;\n    }\n}\n' | sudo tee /etc/nginx/sites-available/portal.conf",
  'web63-verify-reload-and-tls': 'sudo nginx -t && sudo systemctl reload nginx',
  'web64-diagnose-squid': 'cat /etc/squid/squid.conf && ss -tulpn && cat /var/log/squid/access.log && curl -x http://127.0.0.1:3128 http://example.org',
  'web64-configure-acl-order': "printf 'http_port 3128\nacl SSL_ports port 443\nacl Safe_ports port 80 443\nacl CONNECT method CONNECT\nacl corp_net src 10.50.0.0/24\nacl metadata dst 169.254.169.254/32\nhttp_access deny !Safe_ports\nhttp_access deny CONNECT !SSL_ports\nhttp_access deny metadata\nhttp_access allow corp_net\nhttp_access deny all\n' | sudo tee /etc/squid/squid.conf",
  'web64-parse-and-reload': 'sudo squid -k parse && sudo systemctl reload squid',
  'web64-verify-proxy-outcomes': 'curl -x http://127.0.0.1:3128 http://example.org',
  'bridge-verify-l2-l3-ssh': 'ping -c 2 10.20.20.20',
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
  // 1.4 · sudoers
  if (goalId === 'sudoers-inspect-baseline') {
    if (!hostState.flags.readFiles.includes('/etc/sudoers')) return 'sudo cat /etc/sudoers';
    return 'sudo ls -la /etc/sudoers.d';
  }
  if (goalId === 'sudoers-dropin-policy-safe') {
    const pol = evaluateSudoersPolicy(hostState);
    const target = pol.dropinPath ?? '/etc/sudoers.d/deploy';
    if (!pol.dropinPath || !pol.syntaxOk || pol.excessiveAll || pol.dangerousShellBin || pol.wildcardSystemctl || !pol.allowsTargetCmd) {
      return 'echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx" | sudo tee /etc/sudoers.d/deploy';
    }
    if (!pol.modeOk) return `sudo chmod 0440 ${target}`;
  }
  if (goalId === 'sudoers-visudo-validated') {
    const pol = evaluateSudoersPolicy(hostState);
    return `sudo visudo -cf ${pol.dropinPath ?? '/etc/sudoers.d/deploy'}`;
  }
  if (goalId === 'sudoers-verify-allow-deny') {
    if (!hostState.sudoers?.testedAllowedOk) return 'sudo -u deploy sudo /usr/bin/systemctl restart nginx';
    return 'sudo -u deploy sudo /usr/bin/cat /etc/shadow';
  }
  // 2.4 · cron & systemd timers
  if (goalId === 'sched-diagnose-failure') {
    if (!ran.includes('journalctl')) return 'journalctl -u netops-health.service';
    if (!hostState.flags.readFiles.includes('/etc/systemd/system/netops-health.service')) {
      return 'cat /etc/systemd/system/netops-health.service';
    }
    return 'cat /usr/local/bin/netops-health.sh';
  }
  if (goalId === 'sched-fix-paths-and-env') {
    const ev = evaluateSchedulerConfig(hostState);
    if (!ev.execStartAbsolute) {
      return "sudo sed -i 's|ExecStart=scripts/netops-health.sh|ExecStart=/usr/local/bin/netops-health.sh|' /etc/systemd/system/netops-health.service";
    }
    if (!ev.pathSafe || !ev.artifactAbsolute) {
      return "sudo sed -i 's|netops-probe --status > health.stamp|/usr/local/bin/netops-probe --status > /var/lib/netops/health.stamp|' /usr/local/bin/netops-health.sh";
    }
  }
  if (goalId === 'sched-reload-enable-timer') {
    const ev = evaluateSchedulerConfig(hostState);
    if (ev.needsDaemonReload) return 'sudo systemctl daemon-reload';
    return 'sudo systemctl enable --now netops-health.timer';
  }
  if (goalId === 'sched-verify-run-logs-artifact') {
    const sc = hostState.scheduler;
    if (!sc?.lastRunOk) return 'sudo systemctl start netops-health.service';
    if (!sc?.timersListed) return 'systemctl list-timers';
    if (!sc?.journalCheckedAfterSuccess) return 'journalctl -u netops-health.service -n 5';
    return 'cat /var/lib/netops/health.stamp';
  }
  // 9.2 · Linux + Cisco SW-EDGE
  if (goalId === 'bridge-diagnose-both-sides') {
    if (!ran.includes('ip-addr') && !ran.includes('ip-link')) return 'ip a';
    if (!ran.includes('ip-route')) return 'ip r';
    if (!ran.includes('ip-neigh')) return 'ip neigh';
    return 'show interfaces status';
  }
  if (goalId === 'bridge-linux-l3-fixed') {
    const l3 = isBridgeL3Ready(hostState);
    if (!l3.hasSlash24) return 'ip addr add 10.20.20.10/24 dev eth0.20';
    if (l3.hasStaleSlash28) return 'ip addr del 10.20.20.10/28 dev eth0.20';
    const eth020 = hostState.interfaces.find((i) => i.name === 'eth0.20');
    const conflict = eth020
      ? getInterfaceIpv4List(eth020).find((a) => a.address === '10.20.20.1' || a.address === '10.20.20.20')
      : undefined;
    if (conflict) return `ip addr del ${conflict.address}/${conflict.prefix} dev eth0.20`;
    if (!l3.gwOk) return 'ip route replace default via 10.20.20.1 dev eth0.20';
  }
  if (goalId === 'lvm-diagnose-storage') {
    if (!ran.includes('df')) return 'df -h';
    if (!ran.includes('lsblk')) return 'lsblk';
    if (!ran.includes('pvs')) return 'pvs';
    if (!ran.includes('vgs')) return 'vgs';
    return 'lvs';
  }
  if (goalId === 'lvm-pv-vg-extended') {
    const sdb = hostState.lvm?.disks.find((d) => d.path === '/dev/sdb');
    if (!sdb?.pv) return 'pvcreate /dev/sdb';
    return 'vgextend vg_data /dev/sdb';
  }
  if (goalId === 'lvm-lv-and-fs-extended') {
    const lv = hostState.lvm?.lvs['lv_pg'];
    if (!lv || lv.lvSizeGb < 15) return 'lvextend -r -L +10G /dev/vg_data/lv_pg';
    if (lv.fsSizeGb < 15) return 'resize2fs /dev/vg_data/lv_pg';
    return 'lvs';
  }
  if (goalId === 'lvm-verify-capacity') {
    if (!hostState.lvm?.verifiedLvsAfterExtend) return 'lvs';
    return 'df -h /var/lib/postgresql';
  }
  if (goalId === 'ro-inspect-routes-neigh') {
    if (!ran.includes('ip-route')) return 'ip r';
    return 'ip neigh';
  }
  if (goalId === 'net42-assign-ip-24') {
    const eth0 = hostState.interfaces.find((i) => i.name === 'eth0');
    const addrs = eth0 ? getInterfaceIpv4List(eth0) : [];
    const bad = addrs.find((a) => a.address !== '10.10.20.15' || a.prefix !== 24);
    if (bad) return `ip addr del ${bad.address}/${bad.prefix} dev eth0`;
    return 'ip addr add 10.10.20.15/24 dev eth0';
  }
  if (goalId === 'net42-verify-config-ping') {
    if (!ran.includes('ip-addr-verified:eth0:10.10.20.15/24')) return 'ip a';
    return 'ping -c 2 10.10.20.1';
  }
  if (goalId === 'net43-diagnose') {
    if (!ran.includes('ip-addr') && !ran.includes('ip-link')) return 'ip a';
    if (!ran.includes('ip-route')) return 'ip r';
    return 'ip neigh';
  }
  if (goalId === 'net43-fix-mask-clean') {
    const eth0 = hostState.interfaces.find((i) => i.name === 'eth0');
    const addrs = eth0 ? getInterfaceIpv4List(eth0) : [];
    const hasTarget = addrs.some((a) => a.address === '10.10.30.12' && a.prefix === 24);
    if (!hasTarget) return 'ip addr add 10.10.30.12/24 dev eth0';
    const extra = addrs.find((a) => !(a.address === '10.10.30.12' && a.prefix === 24));
    if (extra) return `ip addr del ${extra.address}/${extra.prefix} dev eth0`;
    return 'ip a';
  }
  if (goalId === 'net43-verify-gw-neigh-remote') {
    if (!hostState.flags.successfulPings.includes('10.10.30.1')) return 'ping -c 2 10.10.30.1';
    if (!ran.includes('ip-neigh-reachable:10.10.30.1')) return 'ip neigh';
    return 'ping -c 2 10.99.30.10';
  }
  if (goalId === 'web61-diagnose') {
    if (!ran.includes('ss')) return 'ss -tulpn';
    if (!hostState.flags.readFiles.includes('/etc/nginx/sites-available/api.conf')) return 'cat /etc/nginx/sites-available/api.conf';
    return 'curl -i -H "Host: api.corp.local" http://127.0.0.1/';
  }
  if (goalId === 'web61-test-and-reload') {
    const wp = hostState.webProxy;
    const disk = wp ? (hostState.vfs[wp.nginxConfPath]?.content ?? '') : '';
    if (wp && wp.testedNginxConf !== disk) return 'sudo nginx -t';
    return 'sudo systemctl reload nginx';
  }
  if (goalId === 'web62-diagnose-chain') {
    if (!hostState.webProxy?.curlReproducedStart) return 'curl -i http://127.0.0.1/api/orders';
    if (!hostState.flags.readFiles.includes('/var/log/nginx/error.log')) return 'cat /var/log/nginx/error.log';
    if (!ran.includes('ss')) return 'ss -tulpn';
    return 'journalctl -u app-backend';
  }
  if (goalId === 'web62-fix-nginx-upstream-timeout') {
    const wp = hostState.webProxy;
    const disk = wp ? (hostState.vfs[wp.nginxConfPath]?.content ?? '') : '';
    if (!disk.includes('127.0.0.1:9000') || !/proxy_read_timeout\s+(?:1[5-9]|[2-9]\d|\d{3,})s/.test(disk)) {
      return commandsByGoal['web62-fix-nginx-upstream-timeout'];
    }
    if (wp && wp.testedNginxConf !== disk) return 'sudo nginx -t';
    return 'sudo systemctl reload nginx';
  }
  if (goalId === 'web62-verify-both-endpoints') {
    if (!hostState.webProxy?.curlVerifiedOrdersOk) return 'curl -i http://127.0.0.1/api/orders';
    return 'curl -i http://127.0.0.1/api/reports';
  }
  if (goalId === 'web63-diagnose-tls') {
    if (!hostState.webProxy?.inspectedExpiredCert) return 'openssl x509 -in /etc/ssl/certs/portal-expired.crt -noout -dates -subject';
    return 'curl -I http://portal.corp.local';
  }
  if (goalId === 'web63-verify-reload-and-tls') {
    const wp = hostState.webProxy;
    const disk = wp ? (hostState.vfs[wp.nginxConfPath]?.content ?? '') : '';
    if (wp && wp.testedNginxConf !== disk) return 'sudo nginx -t';
    if (wp && (!wp.nginxReloadedFresh || wp.loadedNginxConf !== disk)) return 'sudo systemctl reload nginx';
    if (!wp?.curlVerifiedHttp301) return 'curl -I http://portal.corp.local';
    if (!wp?.curlVerifiedHttps200) return 'curl -k -I https://portal.corp.local';
    return 'openssl x509 -in /etc/ssl/certs/portal-new.crt -noout -dates';
  }
  if (goalId === 'web64-diagnose-squid') {
    if (!hostState.flags.readFiles.includes('/etc/squid/squid.conf')) return 'cat /etc/squid/squid.conf';
    if (!ran.includes('ss')) return 'ss -tulpn';
    if (!hostState.flags.readFiles.includes('/var/log/squid/access.log')) return 'cat /var/log/squid/access.log';
    return 'curl -x http://127.0.0.1:3128 http://example.org';
  }
  if (goalId === 'web64-parse-and-reload') {
    const sq = hostState.squid;
    const disk = sq ? (hostState.vfs[sq.confPath]?.content ?? '') : '';
    if (sq && sq.testedConf !== disk) return 'sudo squid -k parse';
    return 'sudo systemctl reload squid';
  }
  if (goalId === 'web64-verify-proxy-outcomes') {
    if (!hostState.squid?.curlVerifiedAllowedOk) return 'curl -x http://127.0.0.1:3128 http://example.org';
    return 'curl -x http://127.0.0.1:3128 http://169.254.169.254/latest/meta-data';
  }
  if (goalId === 'wg71-inspect-keys') {
    if (!hostState.flags.readFiles.includes('/etc/wireguard/hq.key')) return 'cat /etc/wireguard/hq.key';
    if (!hostState.flags.readFiles.includes('/etc/wireguard/branch.pub')) return 'cat /etc/wireguard/branch.pub';
    return 'ip r';
  }
  if (goalId === 'wg71-config-vlsm') {
    return 'printf "[Interface]\nAddress = 10.255.0.1/30\nListenPort = 51820\nPrivateKey = qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=\n\n[Peer]\nPublicKey = B4rT8nM2qX6cV9fH1jL5pS7wY3zA0dG4kN8mP2vU9E4=\nEndpoint = 198.51.100.10:51820\nAllowedIPs = 10.255.0.2/32, 10.10.0.128/26\nPersistentKeepalive = 25\n" > /etc/wireguard/wg0.conf';
  }
  if (goalId === 'wg71-bring-up-handshake') {
    if (!hostState.wireguard?.interfaceUp) return 'wg-quick up wg0';
    if (!ran.includes('wg-show-handshake-ok')) return 'wg show';
    return 'ip r';
  }
  if (goalId === 'wg71-verify-tunnel-and-lan') {
    if (!hostState.flags.successfulPings.includes('10.255.0.2')) return 'ping -c 2 10.255.0.2';
    return 'ping -c 2 10.10.0.140';
  }
  if (goalId === 'wg72-diagnose') {
    if (!ran.includes('wg-show')) return 'wg show';
    if (!ran.includes('iptables-filter-list')) return 'iptables -L -nv';
    return 'ip a';
  }
  if (goalId === 'wg72-forward-rules') {
    if (hostState.filterForwardPolicy !== 'DROP') return 'iptables -P FORWARD DROP';
    const hasOut = (hostState.filterRules ?? []).some((r) => r.chain === 'FORWARD' && r.inInterface === 'eth1' && r.outInterface === 'wg0' && r.target === 'ACCEPT');
    if (!hasOut) return 'iptables -A FORWARD -i eth1 -o wg0 -j ACCEPT';
    return 'iptables -A FORWARD -i wg0 -o eth1 -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT';
  }
  if (goalId === 'wg72-fix-mtu-mss') {
    return 'ip link set wg0 mtu 1420';
  }
  if (goalId === 'wg72-verify-forward-and-https') {
    if (!hostState.flags.successfulPings.includes('10.40.2.20')) return 'ping -c 2 -M do -s 1360 10.40.2.20';
    return 'curl -i https://10.40.2.20';
  }
  if (goalId === 'ipsec93-diagnose-both') {
    if (!hostState.ipsec?.inspectedLinuxSide) return 'ipsec statusall';
    if (!hostState.flags.readFiles.includes('/etc/ipsec.conf')) return 'cat /etc/ipsec.conf';
    return 'ipsec statusall';
  }
  if (goalId === 'ipsec93-fix-linux-phase2') {
    const conf = hostState.vfs['/etc/ipsec.conf']?.content ?? '';
    if (!conf.includes('rightsubnet=10.60.2.0/24')) {
      return "sed -i 's|10.60.20.0/24|10.60.2.0/24|' /etc/ipsec.conf";
    }
    return 'ipsec reload';
  }
  if (goalId === 'ipsec93-verify-both-sides') {
    if (!hostState.flags.successfulPings.includes('10.60.2.10')) return 'ping -c 2 -I 10.60.1.1 10.60.2.10';
    if (!hostState.ipsec?.verifiedLinuxSa) return 'ipsec statusall';
    return 'ip xfrm state';
  }
  if (goalId === 'bridge-verify-l2-l3-ssh') {
    if (!hostState.flags.successfulPings.includes('10.20.20.20')) return 'ping -c 2 10.20.20.20';
    if (!ran.includes('ip-neigh-reachable')) return 'ip neigh';
    if (!hostState.flags.successfulPings.includes('10.99.20.5')) return 'ping -c 2 10.99.20.5';
    return 'ssh netops@10.20.20.20';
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
    if (goal.id === 'ipsec93-diagnose-both' && switchDevice && hostState) {
      const linuxDiag = Boolean(hostState.ipsec?.inspectedLinuxSide) || hostState.flags.readFiles.includes('/etc/ipsec.conf');
      const ciscoDiag = Boolean(hostState.ipsec?.inspectedCiscoSide) || (hostState.flags.ranCommands ?? []).includes('cisco-ipsec-diag');
      if (linuxDiag && !ciscoDiag) {
        return [{
          ...step,
          command: 'show crypto isakmp sa',
          console: 'switch',
        }];
      }
      return [step];
    }
    if (goal.id === 'ipsec93-fix-cisco-phase1' && switchDevice) {
      const pol10 = switchDevice.natVpn?.isakmpPolicies?.[10];
      const polOk =
        (pol10?.encryption === 'aes 256' || pol10?.encryption === 'aes-256') &&
        pol10?.group === 14;
      const gi00 = switchDevice.interfaces['GigabitEthernet0/0'];
      const mapOk = gi00?.cryptoMap === 'VPN-MAP';
      const { mode, ifName } = switchDevice.modeCtx;
      let command;
      if (mode === 'exec') command = 'enable';
      else if (mode === 'privileged') command = 'configure terminal';
      else if (!polOk) {
        if (mode === 'config') command = 'crypto isakmp policy 10';
        else if (mode !== 'config-isakmp') command = 'exit';
        else if (pol10?.encryption !== 'aes 256' && pol10?.encryption !== 'aes-256') command = 'encryption aes 256';
        else command = 'group 14';
      } else if (!mapOk) {
        if (mode === 'config') command = 'interface GigabitEthernet0/0';
        else if (mode !== 'config-if' || ifName !== 'GigabitEthernet0/0') command = 'exit';
        else command = 'crypto map VPN-MAP';
      } else {
        command = 'end';
      }
      return [{
        ...step,
        command,
        console: 'switch',
      }];
    }
    if (goal.id === 'ipsec93-verify-both-sides' && switchDevice && hostState) {
      const pingOk = hostState.flags.successfulPings.includes('10.60.2.10');
      const linuxOk = Boolean(hostState.ipsec?.verifiedLinuxSa);
      const ciscoOk = Boolean(hostState.ipsec?.verifiedCiscoEncaps) || (hostState.flags.ranCommands ?? []).includes('cisco-ipsec-encaps-verified');
      if (pingOk && linuxOk && !ciscoOk) {
        const cmd = switchDevice.modeCtx.mode === 'exec' || switchDevice.modeCtx.mode === 'privileged'
          ? 'show crypto ipsec sa'
          : 'do show crypto ipsec sa';
        return [{
          ...step,
          command: cmd,
          console: 'switch',
        }];
      }
      return [step];
    }
    if (goal.id === 'bridge-diagnose-both-sides' && switchDevice && hostState) {
      const ran = hostState.flags.ranCommands ?? [];
      const linuxDiag = (ran.includes('ip-addr') || ran.includes('ip-link')) && ran.includes('ip-route') && ran.includes('ip-neigh');
      if (linuxDiag && !ran.includes('cisco-diag')) {
        return [{
          ...step,
          command: 'show interfaces status',
          console: 'switch',
        }];
      }
      return [step];
    }
    if (goal.id === 'bridge-cisco-trunk-up' && switchDevice) {
      const port = switchDevice.interfaces['FastEthernet0/1'];
      const trunkAllowed = port?.switchport?.trunkAllowed;
      const vlan20Permitted = trunkAllowed === undefined || trunkAllowed.includes(20);
      const { mode, ifName } = switchDevice.modeCtx;
      let command;
      if (mode === 'exec') command = 'enable';
      else if (mode === 'privileged') command = 'configure terminal';
      else if (mode === 'config') command = 'interface FastEthernet0/1';
      else if (mode !== 'config-if' || ifName !== 'FastEthernet0/1') command = 'exit';
      else if (port?.switchport?.mode !== 'trunk') command = 'switchport mode trunk';
      else if (!vlan20Permitted) command = 'switchport trunk allowed vlan 20';
      else command = 'no shutdown';
      return [{
        ...step,
        command,
        console: 'switch',
      }];
    }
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
