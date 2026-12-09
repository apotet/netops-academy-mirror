import { useEffect, useState } from 'react';
import { DRILL_PILOT_HINTS } from './drillPilotHints';

export function useDrillGuidance(active: boolean, scenarioId: string, resetIndex: number, passed: boolean) {
  const key = scenarioId + ':' + resetIndex;
  const [finishedKey, setFinishedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!active) setFinishedKey(null);
    else if (passed) setFinishedKey(key);
    else setFinishedKey((finished) => finished === key ? finished : null);
  }, [active, key, passed]);
  return {
    finished: active && (passed || finishedKey === key),
    finish: () => { if (active) setFinishedKey(key); },
  };
}

const commandName = /\b(?:show|configure|conf t|mkdir|touch|echo|chmod|chown|systemctl|journalctl|grep|find|cat|tail|head|whoami|hostname|pwd|ls|cd|start|restart|ping|ufw|sudo|dig|nslookup|getent|tcpdump|sshd|sysctl|iptables|sed|tee|ip (?:addr|a|route|r|link|l|dhcp|arp|access-group)|ps|ss|switchport|shutdown|copy running-config|write memory|wr|terminal monitor|security-level|packet-tracer|vrf definition|flow monitor|power inline|wireless fabric enable|failover lan|router ospf|spanning-tree portfast)\b/i;

function withoutRecipeAsides(text: string): string {
  let out = '', start = -1, depth = 0, emitted = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') {
      if (depth++ === 0) start = i;
    } else if (text[i] === ')' && depth > 0 && --depth === 0) {
      out += text.slice(emitted, start);
      const aside = text.slice(start, i + 1);
      if (!commandName.test(aside) && !aside.includes('>>')) out += aside;
      emitted = i + 1;
    }
  }
  return out + text.slice(emitted);
}

export function drillBrief(text: string): string {
  return withoutRecipeAsides(text)
    .replace(/выполните wr/gi, 'сохраните конфигурацию')
    .replace(/\bwr(?=\s+на|\.)/gi, 'Сохраните конфигурацию')
    .replace(/\bterminal monitor\s*\+\s*show logging\b/gi, 'Включите просмотр событий и изучите журнал')
    .replace(/\bterminal monitor\b/gi, 'просмотр событий в консоли')
    .replace(/\bshow logging\b/gi, 'журнал событий')
    .replace(/\bshow wireless client summary\b/gi, 'проверьте сводку клиентов')
    .replace(/\bshow firepower policy\b/gi, 'состояние политики Firepower')
    .replace(/добавьте 20 через add и выполните no shutdown/gi, 'добавьте VLAN 20, не удаляя VLAN 10, и включите порт')
    .replace(/\bno shutdown\b/gi, 'порт включён')
    .replace(/\benable secret\b/gi, 'пароль привилегированного режима')
    .replace(/\bservice password-encryption\b/gi, 'шифрование паролей в конфигурации')
    .replace(/\bexec-timeout 5 0\b/gi, 'автоотключение через 5 минут бездействия')
    .replace(/\blogin local\b/gi, 'локальная аутентификация')
    .replace(/\bswitchport mode\b/gi, 'режим порта')
    .replace(/\bswitchport trunk native vlan\b/gi, 'native VLAN')
    .replace(/\bswitchport port-security\b/gi, 'Port Security')
    .replace(/\bspanning-tree portfast\b/gi, 'PortFast')
    .replace(/\bspanning-tree bpduguard enable\b/gi, 'BPDU Guard')
    .replace(/\brouter ospf\b/gi, 'процесс OSPF')
    .replace(/\bip multicast-routing\b/gi, 'маршрутизацию multicast')
    .replace(/\bip igmp snooping\b/gi, 'IGMP Snooping')
    .replace(/\bip pim sparse-mode\b/gi, 'PIM Sparse Mode')
    .replace(/\bundebug all\b/gi, 'выключите отладку')
    .replace(/\bclear line 1\b/gi, 'сбросьте линию 1')
    .replace(/\bpacket-tracer outside\b/gi, 'проверка HTTPS-трафика со стороны outside')
    .replace(/[\t ]+([,.!?;:])/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
}

const stateGoalLabels: Readonly<Record<string, string>> = {
  'ls-hidden-workspace': 'Скрытые файлы в рабочем каталоге показаны',
  'find-incident-log': 'Найден журнал инцидента в /var/log/netops',
  'worker-service-active': 'Сервис netops-worker активен и слушает TCP-порт 9200',
  'default-route': 'Маршрут по умолчанию ведёт через 10.10.20.1 по интерфейсу eth0',
  'ping-monitoring': 'Подтверждена связь с узлом мониторинга 10.99.0.5',
  'cross-vlan-ping-ok': 'Подтверждена сквозная связь app-01 → SW1 → db-01',
  'vlsm-inspect-net': 'Проверены текущие сетевые адреса и таблица маршрутизации',
  'vlsm-mask-25-clean': 'На eth0 оставлена ровно одна маска 10.20.4.10/25 без дубля /26',
  'vlsm-default-gw-preserved': 'Маршрут по умолчанию ведёт через шлюз 10.20.4.1 по интерфейсу eth0',
  'vlsm-ping-dept70': 'Подтверждена связность с узлом отдела 10.20.4.70',
  'vlan-subifs-created': 'Созданы 802.1Q-подынтерфейсы eth0.10 (VLAN 10) и eth0.20 (VLAN 20) поверх eth0',
  'vlan-ips-assigned': 'Назначены адреса 192.168.10.2/24 и 192.168.20.2/24 на VLAN-подынтерфейсы',
  'vlan-subifs-up': 'Оба VLAN-подынтерфейса переведены в активное состояние UP',
  'vlan-ping-gateways': 'Подтверждена связность со шлюзами 192.168.10.1 и 192.168.20.1',
  'ufw-default-policies': 'Политика по умолчанию: входящие запрещены, исходящие разрешены',
  'ufw-ssh-admin-only': 'Доступ по SSH (22/tcp) ограничен админской подсетью 10.10.50.0/26',
  'ufw-https-and-no-8080': 'Входящий HTTPS (443/tcp) разрешён, отладочный порт 8080 закрыт',
  'ufw-active-and-verified': 'Файрвол активен без потери SSH, итоговый статус проверен',
  'dns-diagnose-cause': 'Проведена диагностика имён, резолвера и трафика на 53-м порту',
  'dns-clean-etc-hosts': 'Старая запись api.corp.local удалена, 127.0.0.1 localhost сохранён',
  'dns-fix-resolv-conf': 'Настроен рабочий корпоративный DNS 10.20.4.2 без мёртвого 10.20.4.254',
  'dns-verify-resolution': 'Подтверждено разрешение api.corp.local (10.20.4.50) и db.corp.local (10.20.4.55)',
  'ssh-inspect-baseline': 'Проверены текущие настройки SSH и права на каталог и файл ключей',
  'ssh-fix-key-perms': 'Установлены строгие права 700 на каталог ключей и 600 на authorized_keys',
  'ssh-hardened-config': 'Заданы порт 2222, запрет root, запрет паролей и разрешение ключей',
  'ssh-validated-reloaded-2222': 'Конфиг проверен до перезагрузки, служба SSH активна на порту 2222',
  'nat-inspect-baseline': 'Осмотрены интерфейсы, состояние форвардинга и таблица NAT',
  'nat-ip-forward-enabled': 'Форвардинг IPv4 включён в ядре и закреплён после перезагрузки',
  'nat-masquerade-wan': 'Настроена подмена адресов (MASQUERADE) для 10.30.0.0/24 на WAN eth0',
  'nat-verify-lan-egress': 'Таблица NAT проверена, выход LAN к 8.8.8.8 подтверждён ростом счётчиков',
  'sudoers-inspect-baseline': 'Изучена базовая политика привилегий и каталог drop-in правил',
  'sudoers-dropin-policy-safe': 'Создан безопасный drop-in файл (0440) только на перезапуск nginx без правки основного файла и лишних прав',
  'sudoers-visudo-validated': 'Пройдена проверка синтаксиса актуального drop-in файла перед завершением',
  'sudoers-verify-allow-deny': 'Подтверждены права deploy: разрешённая операция выполняется, запрещённая отклоняется',
  'sched-diagnose-failure': 'Продиагностированы журнал службы, юнит сервиса и скрипт периодической задачи',
  'sched-fix-paths-and-env': 'Устранены относительные пути и зависимость от интерактивного окружения PATH',
  'sched-reload-enable-timer': 'Конфигурация демона перечитана, таймер с парным сервисом включён и активен',
  'sched-verify-run-logs-artifact': 'Подтверждено реальное срабатывание: проверены таймеры, свежий журнал и артефакт задачи',
  'bridge-diagnose-both-sides': 'Проведена двусторонняя диагностика на Linux (адреса, маршруты, ARP) и на Cisco SW-EDGE',
  'bridge-cisco-trunk-up': 'Порт Cisco SW-EDGE Fa0/1 поднят, переведён в режим trunk и пропускает VLAN 20',
  'bridge-linux-l3-fixed': 'На Linux eth0.20 задана чистая маска 10.20.20.10/24 без /28 и шлюз 10.20.20.1',
  'bridge-verify-l2-l3-ssh': 'Подтверждены ARP (REACHABLE), связность с 10.20.20.20 и 10.99.20.5 и доступ по SSH',
};

export function drillGoalLabel(id: string, label: string): string {
  return stateGoalLabels[id] ?? drillBrief(label).replace(/\s+\(>>\)/g, '');
}

interface DrillGuidanceProps {
  scenarioId: string;
  finished: boolean;
  onFinish?: () => void;
  onRestart: () => void;
  reference: readonly string[];
  vendorHints?: readonly [string, string];
}

const quiet = 'px-2 py-1 rounded text-left font-semibold hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300';

export function DrillGuidance({ scenarioId, finished, onFinish, onRestart, reference, vendorHints }: DrillGuidanceProps) {
  const [reveal, setReveal] = useState<0 | 1 | 2>(0);
  const hints = vendorHints ?? (Object.hasOwn(DRILL_PILOT_HINTS, scenarioId) ? DRILL_PILOT_HINTS[scenarioId] : undefined);
  const sample = reference.filter((line) => line.trim().length > 0);
  return (
    <section aria-label="Отработка" className="shrink-0 max-h-44 overflow-y-auto border-t border-slate-800 bg-[#10192b] px-2.5 py-1.5 text-xs text-slate-200">
      {finished ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <strong>Разбор после попытки</strong>
            <button type="button" className={quiet} onClick={onRestart}>Начать заново</button>
          </div>
          {sample.length > 0 ? (
            <ol aria-label="Пример решения" className="list-decimal space-y-1 pl-5">
              {sample.map((line, i) => <li key={i} className="whitespace-pre-wrap break-words font-mono">{line}</li>)}
            </ol>
          ) : <p>Эталон для этой лабораторной не задан.</p>}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-1">
            {hints && (
              <button type="button" aria-expanded={reveal > 0} className={quiet + ' text-sky-200'} onClick={() => setReveal(reveal ? 0 : 1)}>
                Застрял?
              </button>
            )}
            {onFinish && (
              <button type="button" className={quiet + ' ml-auto text-slate-300'} onClick={onFinish}>
                Завершить и посмотреть разбор
              </button>
            )}
          </div>
          {hints && reveal > 0 && (
            <div className="space-y-1 px-2 pb-1 break-words" aria-live="polite">
              <p><strong>Куда посмотреть:</strong> {hints[0]}</p>
              {reveal === 1 ? (
                <button type="button" className={quiet + ' text-sky-200'} onClick={() => setReveal(2)}>Что проверить?</button>
              ) : <p><strong>Что проверить:</strong> {hints[1]}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
