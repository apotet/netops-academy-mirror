#!/usr/bin/env bash
set -euo pipefail
install -d -m 0755 /run/sshd
install -m 0600 -o netops -g netops /run/lab-key.pub /home/netops/.ssh/authorized_keys
ssh-keygen -A
exec /usr/sbin/sshd -D -e -o PermitRootLogin=no -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no -o AllowUsers=netops -o AllowTcpForwarding=no -o X11Forwarding=no -o PermitTunnel=no
