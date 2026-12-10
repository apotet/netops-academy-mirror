#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 1 ]]; then
  echo 'Использование: bash check-client.sh http://АДРЕС:ПОРТ/health' >&2; exit 2
fi
url="$1"
if [[ ! "$url" =~ ^http://([0-9]{1,3}\.){3}[0-9]{1,3}:[0-9]{1,5}/health$ ]]; then
  echo 'Укажите HTTP-адрес учебной VM с IPv4, портом и путём /health.' >&2; exit 2
fi
command -v curl >/dev/null || { echo 'На клиенте нужен curl.' >&2; exit 2; }
result=""
if ! result="$(curl --noproxy '*' --proto '=http' --silent --show-error --connect-timeout 2 --max-time 5 --write-out $'\n%{http_code}' -- "$url")"; then
  printf '\nFAIL: клиент не получил ответ от %s\n' "$url" >&2; exit 1
fi
body="${result%$'\n'*}"; status="${result##*$'\n'}"
body="${body%$'\n'}"
if [[ "$status" != 200 || "$body" != '{"status":"ok","service":"netops-vm01"}' ]]; then
  printf 'FAIL: ожидался HTTP 200 и ответ VM 01; получен HTTP %s.\n' "$status" >&2; exit 1
fi
printf 'PASS: %s → HTTP %s\n%s\n' "$url" "$status" "$body"
