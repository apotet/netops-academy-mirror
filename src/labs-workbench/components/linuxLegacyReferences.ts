// Worked solutions for legacy scenarios that had no reference. These are manual inputs, not executable UI actions.
export const LINUX_LEGACY_REFERENCES: Readonly<Partial<Record<string, readonly string[]>>> = {
  "linux-intro-whoami-pwd": ["whoami", "hostname", "pwd", "ls"],
  "linux-intro-cd-hidden": ["cd workspace", "ls -la", "cat .env.hint", "cd .."],
  "linux-intro-find-grep": ["find /var/log -name \"*.log\"", "cat /var/log/netops/app-incident.log", "grep ERROR /var/log/netops/app-incident.log"],
  "linux-intro-mkdir-echo": ["mkdir shift", "touch shift/log.txt", "echo \"SHIFT=DAY\" > shift/log.txt", "echo \"STATUS=READY\" >> shift/log.txt"],
  "linux-foundations-inventory": ["cat /home/learner/inbox/node-passport.txt", "echo NETOPS-042 > /home/learner/handover/asset-id.txt"],
  "linux-perm-file-chmod": ["stat .ssh/id_netops", "chmod 0600 .ssh/id_netops", "chmod u+r deploy.env", "cat deploy.env"],
  "linux-perm-chown-owner": ["ls -la /etc/netops", "chown netops:netops /etc/netops/collector.conf", "chown netops:netops /var/lib/netops/metrics.db"],
  "linux-lab-report-console": ["chmod 0740 /lab/reports", "cat /lab/reports/daily.txt"],
  "linux-svc-ps-ss-start": ["ps aux", "systemctl status node-exporter", "systemctl start node-exporter", "ss -tulpn"],
  "linux-svc-log-diagnose": ["tail -n 5 /var/log/netops/worker.log", "grep ERROR /var/log/netops/worker.log", "mkdir /var/lib/netops-worker", "systemctl restart netops-worker"],
  "linux-systemd-service-incident": ["chmod 0640 /etc/netops/api.conf", "systemctl start netops-api"],
  "linux-net-readonly-inspect": ["ip a", "ip r", "ping 10.20.0.1"],
  "linux-net-link-ip-gw": ["ip link set eth0 up", "ip addr replace 10.20.0.25/24 dev eth0", "ping 10.20.0.1"],
  "linux-net-interface-routing": ["ip link set eth0 up", "ip addr replace 10.10.20.25/24 dev eth0", "ip route replace default via 10.10.20.1 dev eth0", "ping 10.99.0.5"],
  "linux-cross-topology-vlan": ["Linux: ip link set eth0 up", "SW1: enable", "SW1: configure terminal", "SW1: interface FastEthernet0/1", "SW1: switchport access vlan 10", "Linux: ping 10.10.10.20"],
};
