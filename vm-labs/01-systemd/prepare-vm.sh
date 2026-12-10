#!/usr/bin/env bash
# This file is for the instructor or self-setup. The student brief is README.md.
set -Eeuo pipefail
abort() { printf 'Не установлено: %s\n' "$*" >&2; exit 1; }
[[ $# -eq 1 && "$1" == '--isolated-vm' ]] || abort 'используйте --isolated-vm только внутри отдельной VM со снимком.'
[[ $EUID -eq 0 ]] || abort 'запустите с sudo внутри VM.'
[[ -d /run/systemd/system ]] || abort 'systemd должен управлять системой.'
if systemd-detect-virt --container --quiet; then abort 'контейнер или WSL не подходит; нужна отдельная VM.'; fi
systemd-detect-virt --vm --quiet || abort 'не удалось подтвердить запуск внутри VM.'
[[ -x /usr/bin/python3 ]] || abort 'требуется /usr/bin/python3.'
here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$here/app.py" && -f "$here/netops-vm01.service" ]] || abort 'распакуйте архив целиком.'
unit=netops-vm01.service
app=/opt/netops-vm01
conf=/etc/netops-vm01
unit_file="/etc/systemd/system/$unit"
for file in "$app" "$conf" "$unit_file"; do
  [[ ! -e "$file" && ! -L "$file" ]] || abort "$file уже существует; верните чистый снимок VM."
done
existing_unit="$(systemctl show "$unit" --property=LoadState --value || true)"
[[ "$existing_unit" == not-found ]] || abort 'unit с таким именем уже существует.'
/usr/bin/python3 -c 'import socket; s=socket.socket(); s.bind(("0.0.0.0", 8080))' ||
  abort 'порт 8080 занят; стенд не трогает чужие службы.'
# Только собственные каталоги и unit. Никаких сетевых настроек, пакетов и firewall.
install -d -m 0755 "$app" "$conf"
install -m 0644 "$here/app.py" "$app/app.py"
printf '%s\n' '# NetOps Academy · VM 01' 'listen_port=unset' > "$conf/app.conf"
chmod 0644 "$conf/app.conf"
install -m 0644 "$here/netops-vm01.service" "$unit_file"
systemctl daemon-reload
systemctl start "$unit" || true
for _ in {1..25}; do
  if systemctl is-failed --quiet "$unit" &&
    [[ "$(systemctl show "$unit" --property=ExecMainStatus --value)" == 78 ]]; then
    printf '%s\n' 'Стенд поднят, учебный сбой подтверждён. Откройте карточку инцидента в README.md.'
    exit 0
  fi
  sleep 0.2
done
printf '%s\n' 'Не удалось подтвердить ожидаемый учебный сбой. Не начинайте лабу; проверьте стенд или верните чистый снимок.' >&2
exit 1
