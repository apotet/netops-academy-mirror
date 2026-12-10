#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
state="$(pwd -P)/.lab"
for bin in docker ssh ssh-keygen; do command -v "$bin" >/dev/null || { echo "Нужен $bin" >&2; exit 1; }; done
case "${1:-}" in
  down)
    [[ -d "$state" && ! -L "$state" && -f "$state/session" ]] || { echo 'Стенд не запущен.'; exit 0; }
    tag=$(<"$state/session")
    [[ "$tag" =~ ^[a-f0-9]{24}$ ]] || { echo 'Некорректное состояние стенда.' >&2; exit 1; }
    ids=$(docker ps -aq --filter "label=netops.ansible01=$tag")
    if [[ -n "$ids" ]]; then
      while IFS= read -r id; do [[ "$id" =~ ^[a-f0-9]{12,64}$ ]] || exit 1; docker rm -f "$id" >/dev/null; done <<<"$ids"
    fi
    rm -f -- "$state"/{session,id_ed25519,id_ed25519.pub,known_hosts,inventory.ini,app01.id,app02.id}
    rmdir -- "$state"
    echo 'Учебные узлы удалены.'
    ;;
  up)
    umask 077
    mkdir -- "$state" || { echo 'Учебный стенд уже запущен. Сначала bash lab.sh down.' >&2; exit 1; }
    tag="$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
    printf '%s\n' "$tag" > "$state/session"
    trap 'echo "Сбой запуска. Для удаления только учебных контейнеров: bash lab.sh down." >&2' ERR
    ssh-keygen -q -t ed25519 -N '' -f "$state/id_ed25519"
    docker build -t netops-ansible-lab01:local .
    echo '[app_nodes]' > "$state/inventory.ini"
    for node in app01 app02; do
      id=$(docker run -d --hostname "$node" --label "netops.ansible01=$tag" \
        -p 127.0.0.1::22 --mount "type=bind,source=$state/id_ed25519.pub,target=/run/lab-key.pub,readonly" \
        netops-ansible-lab01:local)
      printf '%s\n' "$id" > "$state/$node.id"
      port=$(docker port "$id" 22/tcp | sed -n 's/^127\.0\.0\.1:\([0-9]*\)$/\1/p')
      [[ "$port" =~ ^[0-9]+$ ]]
      hostkey=''
      for _ in {1..30}; do
        if hostkey=$(docker exec "$id" cat /etc/ssh/ssh_host_ed25519_key.pub 2>/dev/null); then break; fi
        sleep .2
      done
      [[ "$hostkey" == ssh-ed25519\ * ]]
      read -r keytype keymaterial _ <<<"$hostkey"
      printf '[127.0.0.1]:%s %s %s\n' "$port" "$keytype" "$keymaterial" >> "$state/known_hosts"
      ready=false
      for _ in {1..25}; do
        if ssh -p "$port" -i "$state/id_ed25519" -o "UserKnownHostsFile=$state/known_hosts" \
          -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 -o IdentitiesOnly=yes \
          -o BatchMode=yes -o ConnectTimeout=2 netops@127.0.0.1 true 2>/dev/null; then ready=true; break; fi
        sleep .2
      done
      [[ "$ready" == true ]]
      printf '%s ansible_host=127.0.0.1 ansible_port=%s\n' "$node" "$port" >> "$state/inventory.ini"
    done
    cat >> "$state/inventory.ini" <<'CFG'

[app_nodes:vars]
ansible_user=netops
ansible_python_interpreter=/usr/local/bin/python3
ansible_private_key_file=.lab/id_ed25519
ansible_ssh_common_args='-o UserKnownHostsFile=.lab/known_hosts -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 -o IdentitiesOnly=yes'
CFG
    echo 'Стенд готов: .lab/inventory.ini. Команды Ansible запускайте из этой папки.'
    ;;
  *) echo 'Использование: bash lab.sh up | down'; exit 2;;
esac
