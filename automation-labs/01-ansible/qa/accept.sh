#!/usr/bin/env bash
set -Eeuo pipefail
export ANSIBLE_NOCOLOR=1 ANSIBLE_HOST_KEY_CHECKING=True
sha256sum -c <<<"$1  $2"
mkdir run && cd run
unzip -q "$2"
cd netops-ansible01
trap 'bash lab.sh down || true' EXIT
bash lab.sh up
ansible -i .lab/inventory.ini app_nodes -m ansible.builtin.ping
file=/home/netops/app/config.ini
read_config() { docker exec "$(<".lab/$1.id")" cat "$file"; }
expect_workers() { read_config "$1" | grep -qx "workers = $2"; }
play() { ansible-playbook -i .lab/inventory.ini playbook.yml "$@"; }
expect_workers app01 1; expect_workers app02 1
sed -i 's/^    workers: 1$/    workers: 4/' playbook.yml
dry="$(play --check --diff --limit app01)"
printf '%s\n' "$dry"
grep -Eq '^app01 +:.*changed=1.*unreachable=0.*failed=0' <<<"$dry"
if grep -Eq '^app02 +:' <<<"$dry"; then echo 'app02 unexpectedly selected' >&2; exit 1; fi
expect_workers app01 1; expect_workers app02 1
echo 'PASS: check forecast touches only app01 and writes neither config'
bad_rc=0; play --limit app01 -e '{"workers":0}' || bad_rc=$?
test "$bad_rc" -ne 0
expect_workers app01 1; expect_workers app02 1
echo 'PASS: invalid configuration is rejected before writes'
play --limit app01
expect_workers app01 4; expect_workers app02 1
echo 'PASS: only app01 changed'
play --limit app02
expect_workers app01 4; expect_workers app02 4
check="$(play)"
printf '%s\n' "$check"
for node in app01 app02; do
  grep -Eq "^$node +:.*changed=0.*unreachable=0.*failed=0" <<<"$check"
  expect_workers "$node" 4
done
echo 'PASS: both nodes correct and changed=0 on repeat'
