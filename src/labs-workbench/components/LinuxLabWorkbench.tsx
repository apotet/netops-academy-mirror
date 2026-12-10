import { LinuxSandboxWorkbench } from './LinuxSandboxWorkbench';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Circle,
  Eraser,
  FolderTree,
  Layers,
  Maximize2,
  Network,
  Play,
  RotateCcw,
  Server,
  Terminal as TerminalIcon,
  Unplug,
  Wifi,
} from 'lucide-react';
import {
  buildLinuxObservation,
  buildLinuxSnapshot,
  completeLinuxInput,
  evaluateStrongSwanLocal,
  executeLinuxCommand,
  type ExternalIpsecRuntime,
  formatModeSymbolic,
  getInterfaceIpv4List,
  isLinuxInterfaceOperUp,
  LINUX_SCENARIO_CATALOG,
  LINUX_TRACKS,
  resolveLinuxScenarioByParam,
  type LinuxHostState,
  type LinuxTrackId,
} from '../engines/linuxEngine';
import {
  CAPSTONE_102_ID, CAPSTONE_102_IP, createCapstone102SwitchState,
  evaluateCapstone102Path, recordCapstone102SwitchStep,
} from '../engines/linuxCapstone102';
import { buildLinuxScenarioTopology } from '../engines/ciscoBridge';
import { LabEngine } from '../../cli-lab/engine/LabEngine';
import { ciscoIosProfile } from '../../cli-lab/vendors/cisco-ios/profile';
import { ciscoIosCommands } from '../../cli-lab/vendors/cisco-ios/commands';
import type { NetworkState } from '../../cli-lab/engine/types';
import { createAttemptId, listPracticeReceipts, measureJsonStateBudget, savePracticeReceipt } from '../core/labCoreContract';
import {
  clearLinuxSession,
  loadActiveLinuxScenarioId,
  loadLinuxSession,
  saveActiveLinuxScenarioId,
  saveLinuxSession,
} from '../core/labPersistence';
import { buildLinuxTaskSteps } from './linuxTaskSteps';
import { LINUX_LEGACY_REFERENCES } from './linuxLegacyReferences';
import { LINUX_BEGINNER_ROUTE, LINUX_BEGINNER_ROUTE_PARAM } from './linuxBeginnerRoute';
import { practicumHref } from './Practicums';
import { DrillGuidance, drillBrief, drillGoalLabel } from './DrillGuidance';
import { MinimalLinuxLabWorkspace } from './MinimalLinuxLabWorkspace';
import { TaskSteps, WorkbenchInspector, WorkbenchTaskSummary, taskButton } from './WorkbenchTaskSummary';
import { useDesktopTopologySize } from './useDesktopTopologySize';
import { TopologyCanvas, type TopologyOverlayMode } from './TopologyCanvas';
import {
  ExamControlBar,
  ExamNoticeLine,
  ExamVerdictPanel,
  ModeSegmentedControl,
  useTrainingSession,
  type TrainingMode,
} from './TrainingModeSystem';
import { ConsoleCockpitOverlay, type CockpitDockTab } from './ConsoleCockpitOverlay';
import { FullscreenMissionHud } from './FullscreenMissionHud';
import {
  MobileLabShell,
  MobileTerminalQuickKeys,
  useIsMobileViewport,
  type MobileDockTabId,
  type MobileStudioMenuProps,
} from './MobileLabShell';

interface TermEntry {
  readonly id: number;
  readonly prompt?: string;
  readonly cmd?: string;
  readonly text: string;
  readonly kind: 'cmd' | 'stdout' | 'stderr' | 'info';
}

type LinuxDockTabId = 'tasks' | 'topology' | 'system';
type LinuxBottomTabId = 'vfs' | 'net' | 'services' | 'core';

const LINUX_DOCK_TABS: readonly CockpitDockTab[] = [
  { id: 'tasks', label: 'Задание' },
  { id: 'topology', label: 'Топология' },
  { id: 'system', label: 'Файлы и система' },
];

// Preserve the required outcome and concrete inputs without telling the learner what to type.
const LINUX_DRILL_BRIEFS: Readonly<Record<string, string>> = {
  'linux-intro-whoami-pwd': 'Определите текущего пользователя, имя хоста и рабочий каталог. Просмотрите список файлов.',
  'linux-intro-cd-hidden': 'Перейдите в workspace, просмотрите в нём скрытые файлы, прочитайте .env.hint и вернитесь в родительский каталог.',
  'linux-intro-find-grep': 'Найдите журнал инцидента в /var/log, прочитайте его и выделите строки с ERROR.',
  'linux-intro-mkdir-echo': 'Создайте каталог shift и файл shift/log.txt. Запишите первой строкой SHIFT=DAY, второй — STATUS=READY.',
  'linux-perm-file-chmod': 'Проверьте текущие права .ssh/id_netops и установите 0600. Дайте владельцу deploy.env право чтения без лишних прав (режим 0600) и прочитайте файл.',
  'linux-perm-chown-owner': 'Проверьте текущего владельца /etc/netops/collector.conf. Для этого файла и /var/lib/netops/metrics.db установите владельца и группу netops.',
  'linux-svc-ps-ss-start': 'Просмотрите процессы и проверьте состояние node-exporter. Запустите сервис и убедитесь, что он слушает TCP-порт 9100.',
  'linux-svc-log-diagnose': 'Сервис netops-worker не запускается. Прочитайте /var/log/netops/worker.log и выделите строки ERROR. Устраните причину сбоя и восстановите работу сервиса.',
  'linux-net-readonly-inspect': 'Проверьте интерфейсы, IPv4-адрес, маршруты и доступность шлюза 10.20.0.1. Конфигурацию не меняйте.',
  'linux-net-link-ip-gw': 'Интерфейс eth0 выключен и настроен с неверной маской. Включите его, назначьте 10.20.0.25/24 и проверьте доступность шлюза 10.20.0.1.',
  'linux-net-interface-routing': 'На app-01 включите eth0 с адресом 10.10.20.25/24. Настройте на нём маршрут по умолчанию через 10.10.20.1. Подтвердите доступность сервера мониторинга 10.99.0.5.',
  'linux-cross-topology-vlan': 'На app-01 включите eth0. На SW1 назначьте порту Fa0/1 режим access и VLAN 10. С app-01 проверьте доступность db-01 (10.10.10.20).',
  'linux-net-vlsm-mask-expand': 'Подсеть отдела расширили с /26 до /25, и хост dept-70 (10.20.4.70) недоступен. Проверьте текущую сеть, переведите eth0 на 10.20.4.10/25 без старой маски, сохраните шлюз по умолчанию 10.20.4.1 и подтвердите связность с 10.20.4.70.',
  'linux-net-vlan-8021q': 'Сервер edge-gw01 подключён к транку VLAN 10 и 20 на eth0. Создайте VLAN-подынтерфейсы eth0.10 (192.168.10.2/24) и eth0.20 (192.168.20.2/24), активируйте их и подтвердите связность со шлюзами 192.168.10.1 и 192.168.20.1.',
  'linux-net-dns-tcpdump': 'На app-node02 api.corp.local ведёт на старый адрес, а db.corp.local не резолвится. Проведите диагностику (/etc/hosts, /etc/resolv.conf, DNS-запрос, трафик на порту 53), удалите старую запись api.corp.local (сохранив 127.0.0.1 localhost), переключите резолвер на 10.20.4.2 и подтвердите разрешение обоих имён (10.20.4.50 и 10.20.4.55).',
  'linux-sec-ssh-hardening': 'На bastion01 (пользователь netops) сначала исправьте права на каталог ключей (700) и файл authorized_keys (600) ДО отключения паролей. Затем переведите SSH на порт 2222, запретите вход root и вход по паролю (оставив вход по ключу), проверьте синтаксис конфига, перезагрузите службу и убедитесь, что слушается порт 2222.',
  'linux-sec-ufw-perimeter': 'На app-srv01 закройте периметр UFW: запретите входящие и разрешите исходящие по умолчанию, откройте SSH (22/tcp) строго для админской подсети 10.10.50.0/26, разрешите HTTPS (443/tcp), не открывайте порт 8080, активируйте файрвол без потери SSH и проверьте итоговые правила.',
  'linux-sec-nat-gateway': 'На шлюзе nat-gw01 (WAN eth0 203.0.113.2/30, LAN eth1 10.30.0.1/24) включите IPv4-форвардинг в рантайме и закрепите его в конфиге sysctl, добавьте NAT MASQUERADE в POSTROUTING для 10.30.0.0/24 с выходом через WAN eth0, проверьте таблицу NAT и подтвердите выход из LAN к 8.8.8.8.',
  'linux-storage-lvm-extend': 'На db-srv01 том БД /var/lib/postgresql (/dev/vg_data/lv_pg, ext4) заполнен на 99% (9.9G/10G). Проведите диагностику дисков и LVM, добавьте новый диск /dev/sdb в vg_data, расширьте lv_pg минимум на +5G вместе с ФС ext4 и подтвердите свободное место (<70%) в lvs и df -h.',
  'linux-net-ro-passport': 'На edge-host01 проведите безопасный read-only осмотр сети без единого изменения конфигурации: проверьте интерфейсы и IP, маршруты, таблицу соседей ARP, слушающие порты и доступность шлюза 10.10.4.1.',
  'linux-net-up-ip-mask': 'На web-node01 интерфейс eth0 выключен и не имеет IPv4. Осмотрите интерфейс, назначьте 10.10.20.15/24 (без конфликта со шлюзом 10.10.20.1 и без /32), поднимите линк и проверьте конфиг и ping 10.10.20.1.',
  'linux-net-stack-recovery': 'На app-node01 у eth0 неверная узкая маска 10.10.30.12/28 и битый шлюз 10.10.30.254. Проведите диагностику, переведите eth0 на чистую 10.10.30.12/24 без старой /28, замените default route на 10.10.30.1 и подтвердите связность со шлюзом, статус REACHABLE в ip neigh и ping 10.99.30.10.',
  'linux-web-nginx-reverse-proxy': 'На web-edge01 Nginx на :80 отдаёт 404 вместо проксирования к app-api (:8080). Настройте proxy_pass с передачей Host и X-Real-IP, проверьте синтаксис nginx -t, перезагрузите службу и подтвердите 200 OK через порт 80.',
  'linux-web-502-504-postgres': 'На prod-web01 цепочка Nginx (:80) → app-backend (:9000) → PostgreSQL (:5432) отдаёт 502 и 504. Изучите error.log, порты и логи бэкенда, исправьте порт upstream и proxy_read_timeout, проверьте nginx -t + reload, поднимите postgresql и подтвердите 200 OK на /api/orders и /api/reports.',
  'linux-web-https-tls-redirect': 'На tls-gw01 у portal.corp.local просрочен TLS-сертификат, а порт 80 не редиректит на HTTPS. Подключите новую пару portal-new.crt/key в блоке 443, настройте 301-редирект на :80 (без петли в 443), проверьте nginx -t + reload и подтвердите HTTP 301, HTTPS 200 и даты нового сертификата.',
  'linux-web-squid-forward-proxy': 'На proxy-gw01 Squid (:3128) блокирует корпоративную подсеть 10.50.0.0/24 (403). Настройте ACL так, чтобы запрет облачных метаданных 169.254.169.254/32 стоял ВЫШЕ разрешения 10.50.0.0/24 и финального deny all (без allow all), проверьте squid -k parse, перезагрузите и протестируйте оба URL через curl -x.',
  'linux-vpn-wireguard-s2s': 'Поднимите Site-to-Site WireGuard (wg0) между HQ (10.10.0.0/25) и филиалом (10.10.0.128/26): укажите ключи, Endpoint 198.51.100.10:51820 и узкие VLSM AllowedIPs (10.255.0.2/32, 10.10.0.128/26 — без 0.0.0.0/0 и /24), поднимите туннель и подтвердите handshake + ping до 10.255.0.2 и 10.10.0.140.',
  'linux-vpn-wireguard-mtu-forward': 'На wg-gw02 WireGuard handshake активен, но транзит eth1 ↔ wg0 режется iptables FORWARD DROP, а MTU 1500 на wg0 вызывает PMTUD blackhole на HTTPS (10.40.2.20). Добавьте двусторонние правила FORWARD (оставив policy DROP), исправьте MTU/TCPMSS и проверьте ping + curl https://10.40.2.20.',
  'linux-cisco-ipsec-s2s': 'Восстановите Site-to-Site IPsec между vpn-gw01 (strongSwan) и Cisco ISR-BRANCH: на ISR-BRANCH согласуйте Phase 1 (AES-256, group 14) и привяжите crypto map VPN-MAP к Gi0/0; на Linux исправьте rightsubnet=10.60.2.0/24 и перечитайте strongSwan; подтвердите ping 10.60.2.10, ipsec statusall/ip xfrm state и encaps/decaps > 0 в show crypto ipsec sa.',
};

function getCiscoNodeLabel(scenarioId: string): string {
  if (scenarioId === CAPSTONE_102_ID) return 'SW-CAP';
  if (scenarioId === 'linux-cisco-ipsec-s2s') return 'ISR-BRANCH';
  if (scenarioId === 'linux-cisco-trunk-ssh-bridge') return 'SW-EDGE';
  return 'SW1';
}

function evaluateIpsec93State(
  host: LinuxHostState,
  swState: NetworkState,
  isCableUp: boolean
): ExternalIpsecRuntime {
  const isr = swState.devices.sw1;
  const gi00 = isr?.interfaces['GigabitEthernet0/0'];
  const ciscoWanUp = isCableUp && Boolean(gi00?.adminUp);
  const ciscoCryptoMapApplied = gi00?.cryptoMap === 'VPN-MAP';
  const pol = Object.values(isr?.natVpn?.isakmpPolicies ?? {}).find(
    (p) =>
      (p.encryption === 'aes 256' || p.encryption === 'aes-256') &&
      (p.hash === 'sha256' || p.hash === 'sha-256') &&
      p.authentication === 'pre-share' &&
      p.group === 14
  );
  const ciscoPolicyOk = Boolean(pol);
  const local = host.ipsec
    ? evaluateStrongSwanLocal(
        host.ipsec,
        host.vfs[host.ipsec.confPath]?.content,
        host.vfs[host.ipsec.secretsPath]?.content
      )
    : null;
  const ciscoP1Ok = ciscoWanUp && ciscoCryptoMapApplied && ciscoPolicyOk;
  const phase1Up = Boolean(ciscoP1Ok && host.ipsec?.serviceActive && local?.loadedIkeOk && local?.pskOk);
  const phase2Up = Boolean(phase1Up && local?.phase2SelectorsMatch);
  let failureReason: string | undefined;
  if (!ciscoWanUp) failureReason = 'WAN_LINK_DOWN';
  else if (!ciscoCryptoMapApplied) failureReason = 'NO_CRYPTO_MAP_APPLIED';
  else if (!ciscoPolicyOk) failureReason = 'NO_PROPOSAL_CHOSEN';
  else if (!phase1Up) failureReason = 'IKE_AUTH_OR_PROPOSAL_MISMATCH';
  else if (!phase2Up) failureReason = 'TS_UNACCEPTABLE';
  return { phase1Up, phase2Up, failureReason, ciscoPolicyOk, ciscoCryptoMapApplied };
}

function applyIpsec93RuntimeToEngine(
  host: LinuxHostState,
  swEngine: LabEngine,
  isCableUp: boolean
): { rt: ExternalIpsecRuntime; nextSwState: NetworkState } {
  const curSw = swEngine.getState();
  const rt = evaluateIpsec93State(host, curSw, isCableUp);
  const isr = curSw.devices.sw1;
  if (isr) {
    if (!isr.natVpn) {
      isr.natVpn = { ikev2Proposals: {}, ikev2Policies: {}, transformSets: {}, ipsecProfiles: {} };
    }
    isr.natVpn.ipsecRuntime = {
      phase1Up: rt.phase1Up,
      phase2Up: rt.phase2Up,
      failureReason: rt.failureReason,
      localAddr: '203.0.113.2',
      peerAddr: '203.0.113.1',
      localIdent: '10.60.2.0/255.255.255.0/0/0',
      remoteIdent: '10.60.1.0/255.255.255.0/0/0',
      pktsEncaps: host.ipsec?.pktsEncaps ?? 0,
      pktsDecaps: host.ipsec?.pktsDecaps ?? 0,
    };
  }
  return { rt, nextSwState: swEngine.getState() };
}

function createCrossTopologySwitchEngine(initialOverride?: NetworkState, scenarioId?: string): LabEngine {
  const isIpsec93 = scenarioId === 'linux-cisco-ipsec-s2s';
  const isBridge92 = scenarioId === 'linux-cisco-trunk-ssh-bridge';
  const initial: NetworkState = initialOverride
    ? structuredClone(initialOverride)
    : scenarioId === CAPSTONE_102_ID
      ? createCapstone102SwitchState()
      : isIpsec93
      ? {
          activeDeviceId: 'sw1',
          devices: {
            sw1: {
              id: 'sw1',
              hostname: 'ISR-BRANCH',
              vendor: 'cisco-ios',
              privilege: 0,
              modeCtx: { mode: 'exec' },
              interfaces: {
                'GigabitEthernet0/0': {
                  name: 'GigabitEthernet0/0',
                  adminUp: true,
                  ipv4: { address: '203.0.113.2', mask: '255.255.255.252', prefix: 30 },
                },
                'GigabitEthernet0/1': {
                  name: 'GigabitEthernet0/1',
                  adminUp: true,
                  ipv4: { address: '10.60.2.1', mask: '255.255.255.0', prefix: 24 },
                },
              },
              vlans: {},
              routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1' }],
              acls: {
                100: [{ action: 'permit', protocol: 'ip', src: '10.60.2.0 0.0.0.255', dst: '10.60.1.0 0.0.0.255' }],
              },
              natVpn: {
                ikev2Proposals: {},
                ikev2Policies: {},
                ipsecProfiles: {},
                transformSets: {
                  'ESP-AES256-SHA256': {
                    name: 'ESP-AES256-SHA256',
                    enc: 'esp-aes 256',
                    auth: 'esp-sha256-hmac',
                  },
                },
                isakmpPolicies: {
                  10: {
                    id: 10,
                    encryption: 'aes 128',
                    hash: 'sha256',
                    authentication: 'pre-share',
                    group: 2,
                  },
                },
                isakmpKeys: [{ key: 'NetOpsS2S!2026', address: '203.0.113.1' }],
                cryptoMaps: {
                  'VPN-MAP': {
                    name: 'VPN-MAP',
                    seq: 10,
                    peer: '203.0.113.1',
                    transformSet: 'ESP-AES256-SHA256',
                    matchAcl: '100',
                  },
                },
                ipsecRuntime: {
                  phase1Up: false,
                  phase2Up: false,
                  failureReason: 'NO_CRYPTO_MAP_APPLIED',
                  localAddr: '203.0.113.2',
                  peerAddr: '203.0.113.1',
                  localIdent: '10.60.2.0/255.255.255.0/0/0',
                  remoteIdent: '10.60.1.0/255.255.255.0/0/0',
                  pktsEncaps: 0,
                  pktsDecaps: 0,
                },
              },
            },
          },
          links: [],
        }
      : isBridge92
      ? {
          activeDeviceId: 'sw1',
          devices: {
            sw1: {
              id: 'sw1',
              hostname: 'SW-EDGE',
              vendor: 'cisco-ios',
              privilege: 0,
              modeCtx: { mode: 'exec' },
              interfaces: {
                'FastEthernet0/1': {
                  name: 'FastEthernet0/1',
                  adminUp: false,
                  switchport: { mode: 'access', accessVlan: 1 },
                },
                'FastEthernet0/2': {
                  name: 'FastEthernet0/2',
                  adminUp: true,
                  switchport: { mode: 'access', accessVlan: 20 },
                },
              },
              vlans: {
                1: { id: 1, name: 'default', active: true },
                10: { id: 10, name: 'MGMT', active: true },
                20: { id: 20, name: 'PROD_VLAN', active: true },
              },
              routes: [],
            },
          },
          links: [],
        }
      : {
        activeDeviceId: 'sw1',
        devices: {
          sw1: {
            id: 'sw1',
            hostname: 'SW1',
            vendor: 'cisco-ios',
            privilege: 0,
            modeCtx: { mode: 'exec' },
            interfaces: {
              'FastEthernet0/1': {
                name: 'FastEthernet0/1',
                adminUp: true,
                switchport: { mode: 'access', accessVlan: 1 },
              },
              'FastEthernet0/2': {
                name: 'FastEthernet0/2',
                adminUp: true,
                switchport: { mode: 'access', accessVlan: 10 },
              },
            },
            vlans: {
              1: { id: 1, name: 'default', active: true },
              10: { id: 10, name: 'APP_VLAN', active: true },
            },
            routes: [],
          },
        },
        links: [],
      };
  return new LabEngine(ciscoIosProfile, ciscoIosCommands, initial);
}

function getDefaultPingTarget(scenarioId: string): string {
  if (scenarioId === CAPSTONE_102_ID) return CAPSTONE_102_IP;
  if (scenarioId === 'linux-cross-topology-vlan') return '10.10.10.20';
  if (scenarioId === 'linux-storage-lvm-extend') return '10.30.1.1';
  if (scenarioId === 'linux-net-ro-passport') return '10.10.4.1';
  if (scenarioId === 'linux-net-up-ip-mask') return '10.10.20.1';
  if (scenarioId === 'linux-net-stack-recovery') return '10.99.30.10';
  if (scenarioId === 'linux-web-nginx-reverse-proxy') return '10.60.1.1';
  if (scenarioId === 'linux-web-502-504-postgres') return '10.60.2.1';
  if (scenarioId === 'linux-web-https-tls-redirect') return '10.60.3.1';
  if (scenarioId === 'linux-web-squid-forward-proxy') return '10.50.0.1';
  if (scenarioId === 'linux-cisco-trunk-ssh-bridge') return '10.20.20.20';
  if (scenarioId === 'linux-vpn-wireguard-s2s') return '10.10.0.140';
  if (scenarioId === 'linux-vpn-wireguard-mtu-forward') return '10.40.2.20';
  if (scenarioId === 'linux-cisco-ipsec-s2s') return '10.60.2.10';
  if (scenarioId === 'linux-perm-sudoers-delegation') return '10.20.1.1';
  if (scenarioId === 'linux-svc-cron-systemd-timers') return '172.18.0.1';
  if (scenarioId === 'linux-net-vlsm-mask-expand') return '10.20.4.70';
  if (scenarioId === 'linux-net-vlan-8021q') return '192.168.10.1';
  if (scenarioId === 'linux-net-dns-tcpdump') return '10.20.4.2';
  if (scenarioId === 'linux-sec-ssh-hardening') return '10.10.50.1';
  if (scenarioId === 'linux-sec-ufw-perimeter') return '10.10.50.1';
  if (scenarioId === 'linux-sec-nat-gateway') return '8.8.8.8';
  if (scenarioId === 'linux-net-interface-routing') return '10.99.0.5';
  if (scenarioId === 'linux-net-readonly-inspect' || scenarioId === 'linux-net-link-ip-gw') return '10.20.0.1';
  if (
    scenarioId === 'linux-systemd-service-incident' ||
    scenarioId === 'linux-svc-ps-ss-start' ||
    scenarioId === 'linux-svc-log-diagnose'
  ) {
    return '172.18.0.1';
  }
  return '127.0.0.1';
}

type ConsoleDeviceId = 'linux' | 'switch';

function createInitialOutputByDevice(
  scenario: (typeof LINUX_SCENARIO_CATALOG)[number],
  nextSeq: () => number,
  restored: boolean
): Record<ConsoleDeviceId, TermEntry[]> {
  return {
    linux: [
      {
        id: nextSeq(),
        kind: 'info',
        text: restored
          ? `Linux Lab · ${scenario.title} · Состояние хоста восстановлено после перезагрузки.`
          : `Linux Lab · ${scenario.title} · Введите help для списка команд, Tab для дополнения.`,
      },
    ],
    switch: [
      {
        id: nextSeq(),
        kind: 'info',
        text: (() => {
          const swLabel = getCiscoNodeLabel(scenario.id);
          return restored
            ? `Cisco IOS · ${swLabel} · Состояние коммутатора восстановлено. Введите enable или ? для справки.`
            : `Cisco IOS · ${swLabel} · Консоль коммутатора. Введите enable, conf t или ? для справки.`;
        })(),
      },
    ],
  };
}

interface BootstrappedLinuxSession {
  readonly scenarioId: string;
  readonly hostState: LinuxHostState;
  readonly switchEngine: LabEngine;
  readonly switchState: NetworkState;
  readonly activeConsole: ConsoleDeviceId;
  readonly restored: boolean;
  readonly cableUp: boolean;
  readonly initialOutputByDevice: Record<ConsoleDeviceId, TermEntry[]>;
}

function bootstrapLinuxSession(
  scenario: (typeof LINUX_SCENARIO_CATALOG)[number],
  nextSeq: () => number,
  restoreLearning = true
): BootstrappedLinuxSession {
  const saved = restoreLearning ? loadLinuxSession(scenario.id) : null;
  if (saved) {
    const swEng = createCrossTopologySwitchEngine(saved.switchState, scenario.id);
    if (scenario.id === 'linux-cisco-ipsec-s2s') {
      applyIpsec93RuntimeToEngine(saved.hostState, swEng, saved.cableUp !== false);
    }
    return {
      scenarioId: scenario.id,
      hostState: saved.hostState,
      switchEngine: swEng,
      switchState: swEng.getState(),
      activeConsole: scenario.linkedSwitchScenario ? saved.activeConsole : 'linux',
      restored: true,
      cableUp: saved.cableUp !== false,
      initialOutputByDevice: createInitialOutputByDevice(scenario, nextSeq, true),
    };
  }
  const swEng = createCrossTopologySwitchEngine(undefined, scenario.id);
  return {
    scenarioId: scenario.id,
    hostState: scenario.initialState(),
    switchEngine: swEng,
    switchState: swEng.getState(),
    activeConsole: 'linux',
    restored: false,
    cableUp: true,
    initialOutputByDevice: createInitialOutputByDevice(scenario, nextSeq, false),
  };
}

interface LinuxLabWorkbenchProps {
  readonly onReceiptSaved: () => void;
  readonly consoleFullscreen?: boolean;
  readonly onToggleConsoleFullscreen?: (next: boolean) => void;
  readonly mobileStudioProps?: MobileStudioMenuProps;
}

const LINUX_SANDBOX_PARAM = 'sandbox';

const isBeginnerRoute = () =>
  new URLSearchParams(window.location.search).get('route') === LINUX_BEGINNER_ROUTE_PARAM;

const beginnerScenarios = LINUX_BEGINNER_ROUTE.flatMap((step) => {
  const spec = LINUX_SCENARIO_CATALOG.find((item) => item.code === step.code);
  return spec ? [{ ...step, spec }] : [];
});

function isLinuxSandboxUrl() {
  const lab = new URLSearchParams(window.location.search).get('lab')?.trim().toLowerCase();
  return lab === LINUX_SANDBOX_PARAM || lab === 'linux-sandbox';
}

export const LinuxLabWorkbench: React.FC<LinuxLabWorkbenchProps> = (props) => {
  const [sandbox, setSandbox] = useState(isLinuxSandboxUrl);
  const previousLab = useRef<string | null>(null);
  useEffect(() => {
    const sync = () => setSandbox(isLinuxSandboxUrl());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  function openSandbox() {
    const url = new URL(window.location.href);
    previousLab.current = url.searchParams.get('lab');
    url.searchParams.set('lab', LINUX_SANDBOX_PARAM);
    window.history.pushState(window.history.state, '', url);
    props.onToggleConsoleFullscreen?.(false);
    setSandbox(true);
  }
  function returnToLabs() {
    const url = new URL(window.location.href);
    if (previousLab.current) url.searchParams.set('lab', previousLab.current);
    else url.searchParams.delete('lab');
    window.history.replaceState(window.history.state, '', url);
    setSandbox(false);
  }

  return sandbox
    ? <LinuxSandboxWorkbench onReturnToLabs={returnToLabs} onToggleFullscreen={props.onToggleConsoleFullscreen} />
    : <LinuxScenarioWorkbench {...props} onOpenSandbox={openSandbox} />;
};

const LinuxScenarioWorkbench: React.FC<LinuxLabWorkbenchProps & { onOpenSandbox: () => void }> = ({
  onReceiptSaved,
  consoleFullscreen,
  onToggleConsoleFullscreen,
  mobileStudioProps,
  onOpenSandbox,
}) => {
  const [beginnerRoute, setBeginnerRoute] = useState(isBeginnerRoute);
  const [scenarioId, setScenarioId] = useState<string>(() => {
    try {
      const labParam = new URLSearchParams(window.location.search).get('lab')?.trim();
      if (labParam) {
        const hit = resolveLinuxScenarioByParam(labParam);
        if (hit && (!isBeginnerRoute() || beginnerScenarios.some(({ spec }) => spec.id === hit.id))) return hit.id;
      }
    } catch {
      // ignore
    }
    if (isBeginnerRoute()) return beginnerScenarios[0].spec.id;
    const saved = loadActiveLinuxScenarioId();
    if (saved && LINUX_SCENARIO_CATALOG.some((s) => s.id === saved)) return saved;
    return LINUX_SCENARIO_CATALOG[0].id;
  });

  useEffect(() => {
    const syncLabFromUrl = () => {
      try {
        const active = isBeginnerRoute();
        setBeginnerRoute(active);
        const labParam = new URLSearchParams(window.location.search).get('lab')?.trim();
        const hit = labParam ? resolveLinuxScenarioByParam(labParam) : undefined;
        if (hit && (!active || beginnerScenarios.some(({ spec }) => spec.id === hit.id))) setScenarioId(hit.id);
        else if (active) setScenarioId(beginnerScenarios[0].spec.id);
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', syncLabFromUrl);
    window.addEventListener('hashchange', syncLabFromUrl);
    return () => {
      window.removeEventListener('popstate', syncLabFromUrl);
      window.removeEventListener('hashchange', syncLabFromUrl);
    };
  }, []);

  const scenario = useMemo(
    () => LINUX_SCENARIO_CATALOG.find((s) => s.id === scenarioId) ?? LINUX_SCENARIO_CATALOG[0],
    [scenarioId]
  );

  const isMobile = useIsMobileViewport();
  const desktopTopology = useDesktopTopologySize();
  const [mobileDockTab, setMobileDockTab] = useState<MobileDockTabId>('terminal');

  const [localFullscreen, setLocalFullscreen] = useState(false);
  const isFullscreen = consoleFullscreen ?? localFullscreen;
  const setFullscreen = useCallback(
    (next: boolean) => {
      if (onToggleConsoleFullscreen) onToggleConsoleFullscreen(next);
      else setLocalFullscreen(next);
    },
    [onToggleConsoleFullscreen]
  );

  const [dockOpen, setDockOpen] = useState<boolean>(false);
  const [dockTab, setDockTab] = useState<LinuxDockTabId>('tasks');

  const seqRef = useRef(1);
  const initialBootRef = useRef<BootstrappedLinuxSession | null>(null);
  if (!initialBootRef.current) {
    initialBootRef.current = bootstrapLinuxSession(scenario, () => ++seqRef.current);
  }
  const initialBoot = initialBootRef.current;

  const [hostState, setHostState] = useState<LinuxHostState>(initialBoot.hostState);
  const [hostScenarioId, setHostScenarioId] = useState<string>(initialBoot.scenarioId);
  const [cableUp, setCableUp] = useState<boolean>(initialBoot.cableUp);
  const [overlay, setOverlay] = useState<TopologyOverlayMode>(() =>
    scenario.linkedSwitchScenario ? 'vlan' : 'l3'
  );
  const [selectedLinkIndex, setSelectedLinkIndex] = useState<number | null>(null);
  const [pingTarget, setPingTarget] = useState<string>(() => getDefaultPingTarget(scenario.id));

  const [attemptId, setAttemptId] = useState(() => createAttemptId('linux'));
  const [resetIndex, setResetIndex] = useState(0);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [activeTrackFilter, setActiveTrackFilter] = useState<'all' | LinuxTrackId>('all');
  const catalogScrollRef = useRef<HTMLDivElement | null>(null);
  const [catalogHasMoreBelow, setCatalogHasMoreBelow] = useState(false);
  const [completedIds, setCompletedIds] = useState<Set<string>>(
    () => new Set(listPracticeReceipts().filter((r) => r.outcome === 'passed').map((r) => r.scenario.id))
  );
  const [bottomTab, setBottomTab] = useState<LinuxBottomTabId>('vfs');
  const [inspectorSubTab, setInspectorSubTab] = useState<'vfs' | 'net' | 'services' | 'core'>('vfs');

  const updateCatalogScrollCue = useCallback(() => {
    const el = catalogScrollRef.current;
    if (!el) {
      setCatalogHasMoreBelow(false);
      return;
    }
    setCatalogHasMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 6);
  }, []);

  useEffect(() => {
    if (!catalogOpen) {
      setCatalogHasMoreBelow(false);
      return;
    }
    const id = window.requestAnimationFrame(updateCatalogScrollCue);
    const timer = window.setTimeout(updateCatalogScrollCue, 240);
    window.addEventListener('resize', updateCatalogScrollCue);
    return () => {
      window.cancelAnimationFrame(id);
      window.clearTimeout(timer);
      window.removeEventListener('resize', updateCatalogScrollCue);
    };
  }, [catalogOpen, activeTrackFilter, updateCatalogScrollCue]);

  // Cross-topology live Cisco SW1 bridge
  const switchEngineRef = useRef(initialBoot.switchEngine);
  const [switchState, setSwitchState] = useState<NetworkState>(initialBoot.switchState);
  const [activeConsole, setActiveConsole] = useState<ConsoleDeviceId>(initialBoot.activeConsole);
  const sessionModeRef = useRef<TrainingMode>('learn');
  const hydratedScenarioIdRef = useRef<string>(initialBoot.scenarioId);
  const hasPersistedEditsRef = useRef<boolean>(initialBoot.restored);

  const [input, setInput] = useState('');
  const [commandHistoryByDevice, setCommandHistoryByDevice] = useState<Record<ConsoleDeviceId, string[]>>({
    linux: [],
    switch: [],
  });
  const [histIdxByDevice, setHistIdxByDevice] = useState<Record<ConsoleDeviceId, number>>({
    linux: -1,
    switch: -1,
  });
  const [outputHistoryByDevice, setOutputHistoryByDevice] = useState<Record<ConsoleDeviceId, TermEntry[]>>(
    initialBoot.initialOutputByDevice
  );
  const activeEntries = outputHistoryByDevice[activeConsole];
  const activeCommandHistory = commandHistoryByDevice[activeConsole];
  const activeHistIdx = histIdxByDevice[activeConsole];

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollTerminalToBottom = useCallback((_instant = false) => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  // Project live L1 carrier state (from cableUp + SW1 Fa0/1 adminUp) onto Linux interfaces
  const primaryCarrierUp = useMemo(() => {
    if (!cableUp) return false;
    if (scenario.linkedSwitchScenario) {
      const peerIfName = scenario.id === 'linux-cisco-ipsec-s2s' ? 'GigabitEthernet0/0' : 'FastEthernet0/1';
      const peerIf = switchState.devices.sw1?.interfaces[peerIfName];
      if (peerIf && !peerIf.adminUp) return false;
    }
    return true;
  }, [cableUp, scenario.linkedSwitchScenario, switchState]);

  // Avoid stale hostState from the previous lab on the transitional render frame when switching scenarios
  const alignedHostState = useMemo<LinuxHostState>(
    () => (hostScenarioId === scenario.id ? hostState : scenario.initialState()),
    [hostScenarioId, scenario, hostState]
  );

  const effectiveHostState = useMemo<LinuxHostState>(
    () => ({
      ...alignedHostState,
      interfaces: alignedHostState.interfaces.map((iface) =>
        iface.name === 'lo'
          ? { ...iface, carrierUp: true }
          : { ...iface, carrierUp: primaryCarrierUp }
      ),
    }),
    [alignedHostState, primaryCarrierUp]
  );

  const effectiveHostStateRef = useRef(effectiveHostState);
  effectiveHostStateRef.current = effectiveHostState;

  const topologyState = useMemo(
    () => buildLinuxScenarioTopology(scenario, effectiveHostState, switchState, cableUp),
    [scenario, effectiveHostState, switchState, cableUp]
  );

  const pushEntries = useCallback(
    (items: Omit<TermEntry, 'id'>[], targetDevice?: ConsoleDeviceId) => {
      const device = targetDevice ?? activeConsole;
      setOutputHistoryByDevice((prev) => ({
        ...prev,
        [device]: [...prev[device].slice(-140), ...items.map((x) => ({ ...x, id: ++seqRef.current }))],
      }));
    },
    [activeConsole]
  );

  const switchActiveConsole = useCallback((nextConsole: ConsoleDeviceId) => {
    setActiveConsole(nextConsole);
    setInput('');
    setHistIdxByDevice((prev) => ({ ...prev, [nextConsole]: -1 }));
  }, []);

  // Hydrate when switching to a DIFFERENT scenario (initial mount is hydrated synchronously!)
  useEffect(() => {
    saveActiveLinuxScenarioId(scenario.id);
    try {
      const url = new URL(window.location.href);
      const currentTab = url.searchParams.get('tab');
      if (!currentTab || currentTab === 'linux-lab') {
        url.searchParams.set('lab', scenario.code);
        if (beginnerRoute) url.searchParams.set('route', LINUX_BEGINNER_ROUTE_PARAM);
        else url.searchParams.delete('route');
        if (url.href !== window.location.href) {
          window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
        }
      }
    } catch {
      // ignore history errors
    }
    if (hydratedScenarioIdRef.current === scenario.id) return;
    const nextBoot = bootstrapLinuxSession(scenario, () => ++seqRef.current, sessionModeRef.current === 'learn');
    hydratedScenarioIdRef.current = nextBoot.scenarioId;
    hasPersistedEditsRef.current = nextBoot.restored;
    setHostScenarioId(nextBoot.scenarioId);
    setHostState(nextBoot.hostState);
    switchEngineRef.current = nextBoot.switchEngine;
    setSwitchState(nextBoot.switchState);
    setActiveConsole(nextBoot.activeConsole);
    setOutputHistoryByDevice(nextBoot.initialOutputByDevice);
    setCableUp(nextBoot.cableUp);
    setSelectedLinkIndex(null);
    setOverlay(scenario.linkedSwitchScenario && scenario.id !== 'linux-cisco-ipsec-s2s' ? 'vlan' : 'l3');
    setPingTarget(getDefaultPingTarget(scenario.id));
    setAttemptId(createAttemptId('linux'));
    setResetIndex(0);
    setReceiptMsg(null);
    setInput('');
    setCommandHistoryByDevice({ linux: [], switch: [] });
    setHistIdxByDevice({ linux: -1, switch: -1 });
  }, [scenario, beginnerRoute]);

  useEffect(() => {
    scrollTerminalToBottom(isMobile);
  }, [activeEntries, activeConsole, isFullscreen, isMobile, mobileDockTab, scrollTerminalToBottom]);

  // Scroll terminal to bottom whenever iOS/mobile visualViewport shrinks (keyboard opens)
  useEffect(() => {
    if (typeof window === 'undefined' || !isMobile) return;
    const handleVvChange = () => {
      window.requestAnimationFrame(() => scrollTerminalToBottom(true));
      window.setTimeout(() => scrollTerminalToBottom(true), 120);
    };
    window.addEventListener('netops:vv-change', handleVvChange);
    return () => window.removeEventListener('netops:vv-change', handleVvChange);
  }, [isMobile, scrollTerminalToBottom]);

  // Auto-focus Linux terminal input on entering fullscreen
  useEffect(() => {
    if (!isFullscreen) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(id);
  }, [isFullscreen]);

  const clearConsoleView = useCallback(
    (bannerText?: string, targetDevice?: ConsoleDeviceId) => {
      const device = targetDevice ?? activeConsole;
      setOutputHistoryByDevice((prev) => ({
        ...prev,
        [device]: bannerText ? [{ id: ++seqRef.current, kind: 'info', text: bannerText }] : [],
      }));
    },
    [activeConsole]
  );

  const resetHostCore = useCallback(
    (
      bannerText = 'Хост сброшен в начальное состояние (консоли и история команд очищены).',
      clearSavedLearning = false
    ) => {
      if (clearSavedLearning) clearLinuxSession(scenario.id);
      hasPersistedEditsRef.current = false;
      const fresh = bootstrapLinuxSession(scenario, () => ++seqRef.current, false);
      setHostScenarioId(fresh.scenarioId);
      setHostState(fresh.hostState);
      switchEngineRef.current = fresh.switchEngine;
      setSwitchState(fresh.switchState);
      setActiveConsole(fresh.activeConsole);
      setCableUp(fresh.cableUp);
      setSelectedLinkIndex(null);
      setResetIndex((r) => r + 1);
      setReceiptMsg(null);
      setInput('');
      setCommandHistoryByDevice({ linux: [], switch: [] });
      setHistIdxByDevice({ linux: -1, switch: -1 });
      setOutputHistoryByDevice({
        ...fresh.initialOutputByDevice,
        linux: [{ id: ++seqRef.current, kind: 'info', text: bannerText }],
      });
    },
    [scenario]
  );

  const handleModeSwitch = useCallback(
    (nextMode: TrainingMode) => {
      sessionModeRef.current = nextMode;
      if (nextMode === 'exam') {
        resetHostCore(
          'Режим проверки: хост сброшен, консоли и история команд очищены. Выполните задание без подсказок и нажмите «Зафиксировать и проверить».'
        );
      } else if (nextMode === 'drill') {
        resetHostCore(
          'Режим отработки: хост сброшен, консоли и история команд очищены. Подсказки скрыты — выполняйте команды по памяти.'
        );
      } else {
        const saved = bootstrapLinuxSession(scenario, () => ++seqRef.current);
        hydratedScenarioIdRef.current = saved.scenarioId;
        hasPersistedEditsRef.current = saved.restored;
        setHostScenarioId(saved.scenarioId);
        setHostState(saved.hostState);
        switchEngineRef.current = saved.switchEngine;
        setSwitchState(saved.switchState);
        setCableUp(saved.cableUp);
        setSelectedLinkIndex(null);
        setActiveConsole(saved.activeConsole);
        setResetIndex((r) => r + 1);
        setReceiptMsg(null);
        setInput('');
        setCommandHistoryByDevice({ linux: [], switch: [] });
        setHistIdxByDevice({ linux: -1, switch: -1 });
        setOutputHistoryByDevice(saved.initialOutputByDevice);
      }
      window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    },
    [resetHostCore, scenario]
  );

  const evaluateCrossPingFor = useCallback(
    (swState: NetworkState, isCableUp: boolean, targetIp: string): { ok: boolean; detail: string } => {
      if (scenario.id === CAPSTONE_102_ID) return evaluateCapstone102Path(swState, isCableUp, targetIp);
      if (scenario.id === 'linux-cisco-ipsec-s2s') {
        const rt = evaluateIpsec93State(effectiveHostStateRef.current, swState, isCableUp);
        if (targetIp === '__ipsec_p1__') {
          if (!isCableUp) return { ok: false, detail: 'WAN-линк между vpn-gw01 (eth0) и ISR-BRANCH (Gi0/0) разомкнут.' };
          if (!rt.ciscoPolicyOk) {
            return {
              ok: false,
              detail: 'На ISR-BRANCH в crypto isakmp policy 10 всё ещё aes 128 / group 2 (нужно encryption aes 256 и group 14 для совпадения с Linux).',
            };
          }
          if (!rt.ciscoCryptoMapApplied) {
            return {
              ok: false,
              detail: 'На ISR-BRANCH политика ISAKMP согласована, но crypto map VPN-MAP не привязан к interface GigabitEthernet0/0.',
            };
          }
          return { ok: true, detail: 'ISR-BRANCH Phase 1 (AES-256, SHA-256, DH14) и crypto map VPN-MAP на Gi0/0 активны (QM_IDLE).' };
        }
        if (targetIp === '__ipsec_p2__' || targetIp === '10.60.2.10') {
          if (!rt.phase1Up) {
            return { ok: false, detail: `IPsec Phase 1 не установлена (${rt.failureReason ?? 'NO_PROPOSAL_CHOSEN'}).`, };
          }
          if (!rt.phase2Up) {
            return { ok: false, detail: 'IPsec Phase 2 отклонена (TS_UNACCEPTABLE): исправьте rightsubnet=10.60.2.0/24 в /etc/ipsec.conf и выполните ipsec reload.' };
          }
          return { ok: true, detail: 'vpn-gw01 (10.60.1.0/24) === ESP Tunnel === ISR-BRANCH (10.60.2.0/24) -> branch-app01 (10.60.2.10)' };
        }
        return { ok: true, detail: 'WAN direct' };
      }
      if (scenario.id === 'linux-cisco-trunk-ssh-bridge') {
        if (!isCableUp) {
          return {
            ok: false,
            detail: 'Физический линк между gw-srv01 (eth0) и SW-EDGE (Fa0/1) разомкнут (L1 NO-CARRIER).',
          };
        }
        const sw = swState.devices.sw1;
        const fa1 = sw?.interfaces['FastEthernet0/1'];
        const fa2 = sw?.interfaces['FastEthernet0/2'];
        if (!fa1?.adminUp) {
          return {
            ok: false,
            detail: 'Односторонняя ошибка: порт Cisco SW-EDGE FastEthernet0/1 выключен (shutdown -> eth0 NO-CARRIER). Переключитесь на консоль SW-EDGE.',
          };
        }
        const trunkAllowed = fa1.switchport?.trunkAllowed;
        const vlan20Permitted = trunkAllowed === undefined || trunkAllowed.includes(20);
        if (fa1.switchport?.mode !== 'trunk' || !vlan20Permitted) {
          return {
            ok: false,
            detail: `Изоляция L2 на SW-EDGE Fa0/1: порт в режиме ${fa1.switchport?.mode ?? 'access'} (VLAN ${fa1.switchport?.accessVlan ?? 1}), а Linux eth0.20 шлёт тег 802.1Q VLAN 20. Настройте trunk с разрешённым VLAN 20 на SW-EDGE.`,
          };
        }
        if (!fa2?.adminUp || fa2.switchport?.accessVlan !== 20) {
          return { ok: false, detail: 'Порт core-srv01 на SW-EDGE Fa0/2 не готов в VLAN 20' };
        }
        if (!['10.20.20.1', '10.20.20.20', '10.99.20.5'].includes(targetIp)) {
          return { ok: false, detail: `Узел ${targetIp} не найден за SW-EDGE VLAN 20 (целевые: 10.20.20.1, 10.20.20.20, 10.99.20.5)` };
        }
        return {
          ok: true,
          detail: 'gw-srv01 (eth0.20 VLAN 20) → SW-EDGE Fa0/1 (trunk VLAN 20) → Fa0/2 (VLAN 20) → core-srv01',
        };
      }
      if (!isCableUp) {
        return {
          ok: false,
          detail: 'Физический линк между app-01 (eth0) и SW1 (Fa0/1) разомкнут (L1 NO-CARRIER).',
        };
      }
      if (targetIp !== '10.10.10.20') {
        return {
          ok: false,
          detail: `Узел ${targetIp} отсутствует в сегменте (целевой сервер db-01: 10.10.10.20)`,
        };
      }
      const sw = swState.devices.sw1;
      const fa1 = sw?.interfaces['FastEthernet0/1'];
      const fa2 = sw?.interfaces['FastEthernet0/2'];
      if (!fa1?.adminUp) {
        return {
          ok: false,
          detail: 'Порт SW1 FastEthernet0/1 выключен (shutdown -> eth0 NO-CARRIER / DOWN)',
        };
      }
      if (fa1.switchport?.mode !== 'access' || fa1.switchport.accessVlan !== 10) {
        return {
          ok: false,
          detail: `Изоляция L2: SW1 Fa0/1 сейчас в VLAN ${
            fa1.switchport?.accessVlan ?? 1
          }, а db-01 на Fa0/2 в VLAN 10. Переключитесь на консоль SW1!`,
        };
      }
      if (!fa2?.adminUp || fa2.switchport?.accessVlan !== 10) {
        return { ok: false, detail: 'Порт db-01 на SW1 Fa0/2 не готов в VLAN 10' };
      }
      return {
        ok: true,
        detail: 'app-01 (eth0 UP) → SW1 Fa0/1 (VLAN 10) → SW1 Fa0/2 (VLAN 10) → db-01',
      };
    },
    [scenario.id]
  );

  const crossExternalReachable = useMemo(
    () =>
      scenario.linkedSwitchScenario
        ? (targetIp: string) => evaluateCrossPingFor(switchState, cableUp, targetIp)
        : undefined,
    [scenario.linkedSwitchScenario, evaluateCrossPingFor, switchState, cableUp]
  );
  const crossExternalReachableRef = useRef(crossExternalReachable);
  crossExternalReachableRef.current = crossExternalReachable;

  const { observation, goalResults } = useMemo(
    () => buildLinuxObservation(scenario, effectiveHostState, attemptId, resetIndex, crossExternalReachable),
    [scenario, effectiveHostState, attemptId, resetIndex, crossExternalReachable]
  );
  const snapshot = useMemo(
    () => buildLinuxSnapshot(scenario, effectiveHostState, attemptId, resetIndex),
    [scenario, effectiveHostState, attemptId, resetIndex]
  );
  const budget = useMemo(() => measureJsonStateBudget(snapshot.state), [snapshot]);

  const scenarioDifficulty = scenario.linkedSwitchScenario ? 3 : scenario.goals.length >= 3 ? 2 : 1;
  const hasGoals = scenario.goals.length > 0;

  const getGoalsSnapshot = useCallback(() => {
    const current = buildLinuxObservation(
      scenario,
      effectiveHostStateRef.current,
      attemptId,
      resetIndex,
      crossExternalReachableRef.current
    );
    return current.goalResults.map((g) => ({
      id: g.id,
      label: g.label,
      passed: g.passed,
    }));
  }, [scenario, attemptId, resetIndex]);

  const recordReceiptNow = useCallback(
    (stateToCheck: LinuxHostState) => {
      const check = buildLinuxObservation(
        scenario,
        stateToCheck,
        attemptId,
        resetIndex,
        crossExternalReachableRef.current
      );
      if (check.observation.passed) {
        const saved = savePracticeReceipt(check.observation);
        if (saved.ok) {
          setCompletedIds((prev) => {
            if (prev.has(scenario.id)) return prev;
            const nextSet = new Set(prev);
            nextSet.add(scenario.id);
            return nextSet;
          });
          setReceiptMsg('Все цели выполнены · локальная квитанция записана (credit: none)');
          onReceiptSaved();
        }
      }
    },
    [scenario, attemptId, resetIndex, onReceiptSaved]
  );

  // Linux Lab unified contract: NO 12:00 timer and NO padlock icons in Check mode
  const training = useTrainingSession({
    scenarioKey: scenario.id,
    difficulty: scenarioDifficulty,
    hasGoals,
    disableTimer: true,
    onResetLab: () =>
      resetHostCore(
        'Режим проверки: хост сброшен, консоль и история команд очищены. Выполните задание без подсказок и нажмите «Зафиксировать и проверить».'
      ),
    onModeSwitch: handleModeSwitch,
    getGoalsSnapshot,
    onExamPassed: () => recordReceiptNow(effectiveHostStateRef.current),
  });

  const isDrill = training.mode === 'drill';
  const drillFinished = isDrill && observation.passed;
  const referenceSolution = scenario.referenceSolution ?? LINUX_LEGACY_REFERENCES[scenario.id] ?? [];
  const terminalLocked = training.isExamLocked || drillFinished;
  const drillTitle = (title: string) => isDrill ? drillBrief(title) : title;
  const drillCondition = isDrill
    ? drillBrief(LINUX_DRILL_BRIEFS[scenario.id] ?? scenario.brief ?? 'Выполните цели сценария.')
    : '';

  const persistLinuxNow = useCallback(
    (nextHost: LinuxHostState, nextSwitch: NetworkState, nextConsole: 'linux' | 'switch') => {
      if (training.mode !== 'learn' || sessionModeRef.current !== 'learn') return;
      if (hydratedScenarioIdRef.current !== scenario.id) return;
      hasPersistedEditsRef.current = true;
      saveLinuxSession(scenario.id, nextHost, nextSwitch, nextConsole, cableUp);
    },
    [scenario.id, training.mode, cableUp]
  );

  // Backup persistence effect (strictly guarded against stale pre-hydration or pre-switch state)
  useEffect(() => {
    if (training.mode !== 'learn' || sessionModeRef.current !== 'learn') return;
    if (!hasPersistedEditsRef.current) return;
    if (hydratedScenarioIdRef.current !== scenario.id) return;
    if (hostScenarioId !== scenario.id) return;
    saveLinuxSession(scenario.id, hostState, switchState, activeConsole, cableUp);
  }, [training.mode, scenario.id, hostScenarioId, hostState, switchState, activeConsole, cableUp]);

  const prompt =
    activeConsole === 'switch'
      ? switchEngineRef.current.getPrompt()
      : `${effectiveHostState.user}@${effectiveHostState.hostname}:${effectiveHostState.cwd}${
          effectiveHostState.user === 'root' ? '#' : '$'
        }`;

  function handleResetClick() {
    if (training.mode === 'exam') {
      training.restartExam();
    } else if (isDrill) {
      resetHostCore('Новая попытка: хост сброшен, консоли и история команд очищены.');
    } else {
      resetHostCore(undefined, true);
    }
  }

  function evaluateCrossPing(targetIp: string): { ok: boolean; detail: string } {
    return evaluateCrossPingFor(switchEngineRef.current.getState(), cableUp, targetIp);
  }

  function runLine(raw: string, forceConsole?: ConsoleDeviceId) {
    if (terminalLocked || training.checkExamExpiredBeforeCommand()) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const targetConsole = forceConsole ?? activeConsole;
    setCommandHistoryByDevice((prev) => ({
      ...prev,
      [targetConsole]: [trimmed, ...prev[targetConsole].filter((h) => h !== trimmed)].slice(0, 40),
    }));
    setHistIdxByDevice((prev) => ({ ...prev, [targetConsole]: -1 }));

    if (targetConsole === 'switch') {
      if (trimmed === 'clear') {
        clearConsoleView(undefined, 'switch');
        setInput('');
        return;
      }
      const isIpsec93 = scenario.id === 'linux-cisco-ipsec-s2s';
      if (isIpsec93) {
        applyIpsec93RuntimeToEngine(effectiveHostStateRef.current, switchEngineRef.current, cableUp);
      }
      const pBefore = switchEngineRef.current.getPrompt();
      const res = switchEngineRef.current.execute(trimmed);
      let nextSwState = switchEngineRef.current.getState();
      let ipsecRt93: ExternalIpsecRuntime | null = null;
      if (isIpsec93) {
        const synced = applyIpsec93RuntimeToEngine(effectiveHostStateRef.current, switchEngineRef.current, cableUp);
        ipsecRt93 = synced.rt;
        nextSwState = synced.nextSwState;
      }
      setSwitchState(nextSwState);
      let nextHostForPersist = hostState;
      const isBridge92 = scenario.id === 'linux-cisco-trunk-ssh-bridge';
      const probeTarget = scenario.id === CAPSTONE_102_ID ? CAPSTONE_102_IP : isIpsec93 ? '10.60.2.10' : isBridge92 ? '10.20.20.20' : '10.10.10.20';
      const isCiscoShowDiag =
        !res.error &&
        /^(?:do\s+)?sh(?:ow)?\s+(?:int|vlan|mac|run|ip|ver|cry)/i.test(trimmed);
      const isCiscoShowIpsecSa =
        !res.error &&
        /^(?:do\s+)?sh(?:ow)?\s+cry(?:pto)?\s+ipsec\s+sa/i.test(trimmed);
      let hostChanged = false;
      let updatedRan = hostState.flags.ranCommands ?? [];
      let updatedPings = hostState.flags.successfulPings;
      let updatedIpsec = hostState.ipsec ? { ...hostState.ipsec } : undefined;
      if (isBridge92 && isCiscoShowDiag && !updatedRan.includes('cisco-diag')) {
        updatedRan = [...updatedRan, 'cisco-diag'];
        hostChanged = true;
      }
      if (isIpsec93 && updatedIpsec && ipsecRt93) {
        if (
          updatedIpsec.phase1Up !== ipsecRt93.phase1Up ||
          updatedIpsec.phase2Up !== ipsecRt93.phase2Up ||
          updatedIpsec.failureReason !== ipsecRt93.failureReason
        ) {
          updatedIpsec.phase1Up = ipsecRt93.phase1Up;
          updatedIpsec.phase2Up = ipsecRt93.phase2Up;
          updatedIpsec.failureReason = ipsecRt93.failureReason;
          hostChanged = true;
        }
        if (isCiscoShowDiag && !updatedRan.includes('cisco-ipsec-diag')) {
          updatedRan = [...updatedRan, 'cisco-ipsec-diag'];
          updatedIpsec.inspectedCiscoSide = true;
          hostChanged = true;
        }
        if (
          isCiscoShowIpsecSa &&
          ipsecRt93.phase2Up &&
          updatedIpsec.pktsEncaps > 0 &&
          updatedIpsec.pktsDecaps > 0 &&
          !updatedRan.includes('cisco-ipsec-encaps-verified')
        ) {
          updatedRan = [...updatedRan, 'cisco-ipsec-encaps-verified'];
          updatedIpsec.verifiedCiscoEncaps = true;
          hostChanged = true;
        }
      }
      if (scenario.linkedSwitchScenario && !evaluateCrossPingFor(nextSwState, cableUp, probeTarget).ok) {
        if (updatedPings.length > 0) {
          updatedPings = [];
          hostChanged = true;
        }
        if (isBridge92 && (updatedRan.includes('ip-neigh-reachable') || updatedRan.includes('ssh-verify:10.20.20.20'))) {
          updatedRan = updatedRan.filter((x) => x !== 'ip-neigh-reachable' && x !== 'ssh-verify:10.20.20.20');
          hostChanged = true;
        }
      }
      if (hostChanged) {
        nextHostForPersist = {
          ...hostState,
          ...(updatedIpsec ? { ipsec: updatedIpsec } : {}),
          flags: { ...hostState.flags, successfulPings: updatedPings, ranCommands: updatedRan },
        };
        setHostState(nextHostForPersist);
      }
      if (scenario.id === CAPSTONE_102_ID) {
        const recorded = recordCapstone102SwitchStep(nextHostForPersist, nextSwState, cableUp, trimmed, !res.error);
        if (recorded !== nextHostForPersist) setHostState(recorded);
        nextHostForPersist = recorded;
      }
      persistLinuxNow(nextHostForPersist, nextSwState, 'switch');
      const out: Omit<TermEntry, 'id'>[] = [{ kind: 'cmd', prompt: pBefore, cmd: trimmed, text: '' }];
      if (res.output) out.push({ kind: res.error ? 'stderr' : 'stdout', text: res.output });
      pushEntries(out, 'switch');
      if (training.mode !== 'exam' && !receiptMsg) {
        effectiveHostStateRef.current = nextHostForPersist;
        crossExternalReachableRef.current = (t: string) => evaluateCrossPingFor(nextSwState, cableUp, t);
        recordReceiptNow(nextHostForPersist);
      }
      setInput('');
      return;
    }

    const hostPrompt = `${effectiveHostStateRef.current.user}@${effectiveHostStateRef.current.hostname}:${
      effectiveHostStateRef.current.cwd
    }${effectiveHostStateRef.current.user === 'root' ? '#' : '$'}`;

    const isIpsec93 = scenario.id === 'linux-cisco-ipsec-s2s';
    const currentIpsecRt = isIpsec93
      ? evaluateIpsec93State(effectiveHostStateRef.current, switchEngineRef.current.getState(), cableUp)
      : undefined;
    const { nextState, result } = executeLinuxCommand(effectiveHostStateRef.current, trimmed, {
      peerTargets: scenario.peerTargets,
      externalPing: scenario.linkedSwitchScenario ? evaluateCrossPing : undefined,
      externalIpsec: currentIpsecRt,
    });
    let swAfterLinux = switchEngineRef.current.getState();
    let finalHostState = nextState;
    if (isIpsec93) {
      const synced = applyIpsec93RuntimeToEngine(nextState, switchEngineRef.current, cableUp);
      swAfterLinux = synced.nextSwState;
      setSwitchState(swAfterLinux);
      if (nextState.ipsec) {
        finalHostState = {
          ...nextState,
          ipsec: {
            ...nextState.ipsec,
            phase1Up: synced.rt.phase1Up,
            phase2Up: synced.rt.phase2Up,
            failureReason: synced.rt.failureReason,
          },
        };
      }
    }
    setHostState(finalHostState);
    persistLinuxNow(finalHostState, swAfterLinux, 'linux');

    if (result.cleared) {
      clearConsoleView(undefined, 'linux');
    } else {
      const out: Omit<TermEntry, 'id'>[] = [{ kind: 'cmd', prompt: hostPrompt, cmd: trimmed, text: '' }];
      if (result.stdout.length) out.push({ kind: 'stdout', text: result.stdout.join('\n') });
      if (result.stderr.length) out.push({ kind: 'stderr', text: result.stderr.join('\n') });
      pushEntries(out, 'linux');
    }

    if (training.mode !== 'exam' && !receiptMsg) {
      effectiveHostStateRef.current = finalHostState;
      recordReceiptNow(finalHostState);
    }
    setInput('');
  }

  function handleSelectTopologyDevice(deviceId: string, keepTopologyFocus = false) {
    if (deviceId === 'sw1' && scenario.linkedSwitchScenario) {
      switchActiveConsole('switch');
      if (isMobile && !keepTopologyFocus) setMobileDockTab('terminal');
      if (!keepTopologyFocus) inputRef.current?.focus({ preventScroll: true });
      return;
    }
    if (deviceId === 'linux-host') {
      switchActiveConsole('linux');
      if (isMobile && !keepTopologyFocus) setMobileDockTab('terminal');
      if (!keepTopologyFocus) inputRef.current?.focus({ preventScroll: true });
      return;
    }
    // Clicking a peer node (db-01, zabbix, gw-20, lb-gw) prefills ping target
    const peerDev = topologyState.devices[deviceId];
    const peerIp = peerDev
      ? Object.values(peerDev.interfaces).find((i) => i.ipv4)?.ipv4?.address
      : undefined;
    if (peerIp) {
      setPingTarget(peerIp);
    }
  }

  function handleQuickPing() {
    if (isDrill) return;
    const ip = pingTarget.trim() || getDefaultPingTarget(scenario.id);
    if (!pingTarget.trim()) {
      setPingTarget(ip);
    }
    switchActiveConsole('linux');
    runLine(`ping -c 3 ${ip}`, 'linux');
    if (isMobile) setMobileDockTab('terminal');
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (terminalLocked) return;

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      clearConsoleView();
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      pushEntries([{ kind: 'cmd', prompt, cmd: `${input}^C`, text: '' }], activeConsole);
      setInput('');
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (activeConsole === 'switch') {
        const comp = switchEngineRef.current.complete(input);
        if (comp.completed && comp.completed !== input) setInput(comp.completed);
      } else {
        const comp = completeLinuxInput(effectiveHostState, input);
        if (comp.line !== input) setInput(comp.line);
        else if (comp.options.length > 1) {
          pushEntries([{ kind: 'info', text: `Дополнения: ${comp.options.join('  ')}` }], 'linux');
        }
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!activeCommandHistory.length) return;
      const idx = Math.min(activeHistIdx + 1, activeCommandHistory.length - 1);
      setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: idx }));
      setInput(activeCommandHistory[idx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (activeHistIdx <= 0) {
        setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: -1 }));
        setInput('');
      } else {
        const idx = activeHistIdx - 1;
        setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: idx }));
        setInput(activeCommandHistory[idx]);
      }
    }
  }

  const passedCount = goalResults.filter((g) => g.passed).length;
  const displayedLinuxGoals =
    training.mode === 'exam'
      ? !training.showLiveGoalStatus
        ? scenario.goals.map((g) => ({ id: g.id, label: g.label, passed: false }))
        : training.verdict
        ? training.verdict.goals
        : scenario.goals.map((g) => ({ id: g.id, label: g.label, passed: false }))
      : isDrill
      ? goalResults.map((g) => ({ ...g, label: drillGoalLabel(g.id, g.label) }))
      : goalResults;

  const displayedLinuxPassed =
    training.mode === 'exam' ? (training.verdict?.passedCount ?? 0) : passedCount;

  const completedLinuxCount = useMemo(
    () => LINUX_SCENARIO_CATALOG.filter((s) => completedIds.has(s.id)).length,
    [completedIds]
  );

  const visibleTracks = useMemo(
    () => (activeTrackFilter === 'all' ? LINUX_TRACKS : LINUX_TRACKS.filter((t) => t.id === activeTrackFilter)),
    [activeTrackFilter]
  );

  const beginnerStepIndex = beginnerScenarios.findIndex(({ spec }) => spec.id === scenarioId);
  const beginnerStep = beginnerScenarios[beginnerStepIndex];
  const setRouteFilter = (active: boolean) => {
    setBeginnerRoute(active);
    setActiveTrackFilter('all');
    if (active && beginnerStepIndex < 0) {
      setScenarioId((beginnerScenarios.find(({ spec }) => !completedIds.has(spec.id)) ?? beginnerScenarios[0]).spec.id);
    }
  };

  const renderScenarioSelect = (compactSelect = false) => (
    <select
      value={scenarioId}
      onChange={(e) => {
        const nextId = e.target.value;
        if (nextId === LINUX_SANDBOX_PARAM) { onOpenSandbox(); return; }
        setScenarioId(nextId);
        const picked = LINUX_SCENARIO_CATALOG.find((item) => item.id === nextId);
        if (picked && activeTrackFilter !== 'all' && picked.trackId !== activeTrackFilter) {
          setActiveTrackFilter(picked.trackId);
        }
      }}
      aria-label="Выбор сценария Linux"
      className={`${
        compactSelect
          ? 'w-full min-w-0 max-w-full sm:max-w-[300px] lg:max-w-[340px] xl:max-w-[380px] px-2.5 py-1.5 text-xs'
          : 'w-full min-w-0 max-w-full sm:w-auto sm:max-w-[380px] px-3 py-1.5 text-sm'
      } truncate rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] font-medium text-stone-900 dark:text-[#f5f0e6] focus:outline-none focus:ring-2 focus:ring-stone-400 dark:focus:ring-[#5a5347]`}
    >
      {beginnerRoute ? (
        <optgroup label="Маршрут «Linux с нуля»">
          {beginnerScenarios.map(({ spec }, i) => (
            <option key={spec.id} value={spec.id}>
              {completedIds.has(spec.id) ? '✓ ' : ''}{i + 1}. {drillTitle(spec.title)}
            </option>
          ))}
        </optgroup>
      ) : visibleTracks.map((track) => {
        const items = LINUX_SCENARIO_CATALOG.filter((s) => s.trackId === track.id);
        if (!items.length) return null;
        return (
          <optgroup key={track.id} label={track.title}>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {completedIds.has(item.id) ? `✓ ${drillTitle(item.title)}` : drillTitle(item.title)}
              </option>
            ))}
          </optgroup>
        );
      })}
      {!beginnerRoute && <optgroup label="Свободная практика">
        <option value={LINUX_SANDBOX_PARAM}>Sandbox · 4 узла</option>
      </optgroup>}
    </select>
  );

  // Shared Interactive Visual Topology Block (same TopologyCanvas as Network CLI!)
  const renderTopologyBlock = (compact: boolean) => {
    const selectedLink =
      selectedLinkIndex !== null ? topologyState.links[selectedLinkIndex] ?? null : null;
    const isHostCableSelected = selectedLinkIndex === 0;

    return (
      <div className="rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-slate-200">
            <Layers className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Интерактивная топология</span>
          </div>
          <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#ede7da] dark:bg-slate-800 border border-[#dfd8c8] dark:border-slate-700">
            {(
              [
                ['l1', 'L1'],
                ['vlan', 'VLAN'],
                ['stp', 'STP'],
                ['l3', 'L3'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setOverlay(id)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                  overlay === id
                    ? 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-900 dark:text-slate-100 shadow-xs'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={`contents ${!compact && !isFullscreen ? 'lg:block' : ''} ${!compact && !isFullscreen && desktopTopology.size === 'compact' ? 'lg:h-[225px]' : ''}`}>
          <TopologyCanvas
            key={`${scenario.id}:${resetIndex}`}
            desktopSize={!compact && !isFullscreen ? desktopTopology : undefined}
            onChangeOverlay={setOverlay}
            onGoToConsole={() => {
              if (isMobile) setMobileDockTab('terminal');
              else inputRef.current?.focus({ preventScroll: true });
            }}
            onGoToTasks={() => {
              if (isMobile) setMobileDockTab('tasks');
              else if (isFullscreen) setDockTab('tasks');
              else {
                document.getElementById('linux-lab-tasks')?.focus();
              }
            }}
            state={topologyState}
            activeDeviceId={activeConsole === 'switch' ? 'sw1' : 'linux-host'}
            overlay={overlay}
            selectedLinkIndex={selectedLinkIndex}
            activeTrace={null}
            onSelectDevice={handleSelectTopologyDevice}
            onSelectLink={(idx) => setSelectedLinkIndex((cur) => (cur === idx ? null : idx))}
            compact={compact}
          />
        </div>

        {/* Learning and Check keep the existing topology ping control. */}
        {!isDrill && <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ece5d7] dark:border-slate-800 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wifi className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span className="font-mono text-[11px] font-semibold text-stone-800 dark:text-slate-200 whitespace-nowrap">
              Ping из {effectiveHostState.hostname}:
            </span>
            <input
              type="text"
              value={pingTarget}
              onChange={(e) => setPingTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickPing();
                }
              }}
              aria-label="Целевой IP для ping"
              className="w-[140px] md:w-[122px] px-2 py-1 text-[16px] md:text-[11px] font-mono rounded border border-[#cfc6b4] dark:border-slate-700 bg-white dark:bg-slate-950 text-stone-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={training.isExamLocked}
              onClick={handleQuickPing}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-emerald-700 hover:bg-emerald-600 text-white whitespace-nowrap transition-colors disabled:opacity-40"
            >
              <Play className="w-3 h-3" />
              Ping из PC
            </button>
          </div>
        </div>}

        {/* Selected Cable Inspector with L1 Break / Restore */}
        {selectedLink && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#f3eee2] dark:bg-slate-800/80 border border-[#dfd8c8] dark:border-slate-700 text-xs">
            <div className="font-mono text-[11px] text-stone-800 dark:text-slate-200">
              <span className="font-semibold">
                {topologyState.devices[selectedLink.a]?.hostname ?? selectedLink.a} ({selectedLink.aIf})
              </span>
              <span className="mx-1.5 text-stone-400">↔</span>
              <span className="font-semibold">
                {topologyState.devices[selectedLink.b]?.hostname ?? selectedLink.b} ({selectedLink.bIf})
              </span>
              <span
                className={`ml-2 font-semibold ${
                  selectedLink.up
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {selectedLink.up ? 'PHY UP' : 'PHY DOWN'}
              </span>
            </div>

            {isHostCableSelected && (
              <button
                type="button"
                disabled={terminalLocked}
                onClick={() => {
                  const next = !cableUp;
                  if (sessionModeRef.current === 'learn') hasPersistedEditsRef.current = true;
                  setCableUp(next);
                  pushEntries([
                    {
                      kind: 'info',
                      text: next
                        ? `L1: кабель ${effectiveHostState.hostname} ↔ uplink восстановлен (LOWER_UP).`
                        : `L1: кабель ${effectiveHostState.hostname} ↔ uplink разомкнут (NO-CARRIER).`,
                    },
                  ]);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap transition-colors disabled:opacity-40 ${
                  cableUp
                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 hover:bg-rose-100'
                    : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100'
                }`}
              >
                <Unplug className="w-3 h-3" />
                {cableUp ? 'Разорвать кабель (L1)' : 'Восстановить кабель'}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  // Shared task brief and live goal status (NO padlocks, NO countdown timer).
  const renderTaskBrief = (summary = false) => (
    <div className="space-y-3 text-xs">
      {!summary && (
        <>
          <div className="font-semibold text-sm text-stone-900 dark:text-slate-100">{drillTitle(scenario.title)}</div>
          <p className="text-stone-600 dark:text-slate-300 leading-relaxed">{isDrill ? drillCondition : scenario.description}</p>
        </>
      )}
      {!summary && !isDrill && scenario.compatNote && (
        <p className="text-[11px] text-stone-500 dark:text-slate-400">{scenario.compatNote}</p>
      )}

      {training.mode === 'exam' && training.verdict && (
        <ExamVerdictPanel
          verdict={training.verdict}
          onRetry={training.restartExam}
          onReviewInLearn={() => training.switchMode('learn')}
          hideTimer
        />
      )}

      {!isDrill && training.showStepHints && !summary && (
        <div className="text-[11px] text-stone-500 dark:text-slate-400 pt-2 border-t border-[#ece5d7] dark:border-slate-800">
          Подсказка: <span className="font-mono text-stone-700 dark:text-slate-300">{scenario.hint}</span>
        </div>
      )}

      {receiptMsg && training.showLiveGoalStatus && (
        <div className="px-3 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium">
          {receiptMsg}
        </div>
      )}

      {!summary && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-stone-800 dark:text-slate-200">
              {training.mode === 'exam' && training.examPhase === 'running'
                ? 'Критерии проверки (оцениваются после фиксации)'
                : training.mode === 'exam' && training.verdict
                ? 'Зафиксированные результаты проверки'
                : 'Цели задания'}
            </span>
            {training.showLiveGoalStatus && (
              <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-slate-400">
                {displayedLinuxPassed}/{displayedLinuxGoals.length}
              </span>
            )}
          </div>
          <ul className="space-y-1.5">
            {displayedLinuxGoals.map((g) => (
              <li key={g.id} className="flex items-start gap-2">
                {!training.showLiveGoalStatus ? (
                  <Circle className="w-4 h-4 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                ) : g.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <span
                    className={
                      !training.showLiveGoalStatus
                        ? 'text-stone-700 dark:text-slate-300'
                        : g.passed
                        ? 'text-emerald-800 dark:text-emerald-300 font-medium'
                        : 'text-stone-600 dark:text-slate-300'
                    }
                  >
                    {g.label}
                  </span>
                  {training.showLiveGoalStatus && !g.passed && 'failHint' in g && typeof g.failHint === 'string' && g.failHint && (
                    <div className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                      {g.failHint}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  // Detail renderer for VFS / Net / Services / Core tabs
  const renderInspectorDetail = (tab: 'vfs' | 'net' | 'services' | 'core') => {
    if (tab === 'vfs') {
      return (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-[11px]">
            <thead>
              <tr className="border-b border-[#dfd8c8] dark:border-[#2a2620] text-stone-500">
                <th className="py-1 pr-2 text-left">Путь</th>
                <th className="py-1 pr-2 whitespace-nowrap text-left">Права</th>
                <th className="py-1 pr-2 whitespace-nowrap text-left">Octal</th>
                <th className="py-1 whitespace-nowrap text-right">Владелец</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(effectiveHostState.vfs)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([path, node]) => (
                  <tr key={path} className="border-b border-[#ece5d7] dark:border-[#2a2620]/70 align-top">
                    <td className="py-1.5 pr-2 font-medium text-stone-900 dark:text-[#f5f0e6] break-all">
                      {path}
                    </td>
                    <td className="py-1.5 pr-2 whitespace-nowrap text-sky-700 dark:text-sky-400">
                      {formatModeSymbolic(node)}
                    </td>
                    <td className="py-1.5 pr-2 whitespace-nowrap tabular-nums text-stone-700 dark:text-[#d6cfc2]">
                      {node.mode}
                    </td>
                    <td className="py-1.5 whitespace-nowrap text-right text-stone-500 dark:text-[#9e9688]">
                      {node.owner}:{node.group}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (tab === 'net') {
      const fw = effectiveHostState.firewall;
      return (
        <div className="space-y-3 font-mono text-[11px]">
          <div>
            <div className="text-stone-500 mb-1">Интерфейсы</div>
            {effectiveHostState.interfaces.map((i) => {
              const operUp = isLinuxInterfaceOperUp(i, effectiveHostState.interfaces);
              const noCarrier = i.adminUp && !operUp;
              const ips = getInterfaceIpv4List(i);
              return (
                <div
                  key={i.name}
                  className="flex items-start justify-between gap-2 py-1 border-b border-[#ece5d7] dark:border-[#2a2620]/70"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-stone-900 dark:text-[#f5f0e6]">{i.name}</span>
                    {i.vlanId !== undefined && (
                      <span className="ml-1.5 text-[10px] text-sky-700 dark:text-sky-400">
                        @{i.parent ?? 'eth0'} · VLAN {i.vlanId}
                      </span>
                    )}
                  </div>
                  <span
                    className={`shrink-0 ${
                      operUp
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {operUp ? 'UP' : noCarrier ? 'NO-CARRIER (DOWN)' : 'DOWN'}
                  </span>
                  <span className="tabular-nums text-right text-stone-700 dark:text-[#d6cfc2]">
                    {ips.length ? ips.map((a) => `${a.address}/${a.prefix}`).join(', ') : 'no ip'}
                  </span>
                </div>
              );
            })}
          </div>
          <div>
            <div className="text-stone-500 mb-1">Таблица маршрутизации</div>
            {effectiveHostState.routes.length === 0 ? (
              <div className="py-0.5 text-stone-400">(маршруты не заданы)</div>
            ) : (
              effectiveHostState.routes.map((r, idx) => (
                <div key={idx} className="py-0.5 text-stone-700 dark:text-[#d6cfc2]">
                  {r.destination === 'default'
                    ? `default via ${r.gateway} dev ${r.dev}`
                    : `${r.destination} dev ${r.dev}`}
                </div>
              ))
            )}
          </div>
          {effectiveHostState.sshHardening && (
            <div className="pt-2 border-t border-[#dfd8c8] dark:border-[#2a2620] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500">SSH (sshd)</span>
                <span
                  className={
                    effectiveHostState.sshHardening.lockedOut
                      ? 'font-semibold text-rose-600 dark:text-rose-400'
                      : 'font-semibold text-emerald-700 dark:text-emerald-400'
                  }
                >
                  {effectiveHostState.sshHardening.lockedOut
                    ? 'SSH LOCKOUT'
                    : `PORT ${effectiveHostState.sshHardening.runningPort}`}
                </span>
              </div>
              {effectiveHostState.sshHardening.lockedOut && (
                <div className="rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2 py-1 text-rose-700 dark:text-rose-300 font-sans">
                  SSH lockout: ключ отклонён (StrictModes), вход по паролю отключён. Нажмите «Сбросить хост».
                </div>
              )}
              <div className="text-stone-600 dark:text-[#9e9688]">
                root: {effectiveHostState.sshHardening.runningPermitRootLogin} · pass: {effectiveHostState.sshHardening.runningPasswordAuth} · key: {effectiveHostState.sshHardening.runningPubkeyAuth}
              </div>
            </div>
          )}
          {effectiveHostState.nat && (
            <div className="pt-2 border-t border-[#dfd8c8] dark:border-[#2a2620] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500">ip_forward / NAT</span>
                <span
                  className={
                    effectiveHostState.nat.ipForward === 1
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }
                >
                  ip_forward={effectiveHostState.nat.ipForward}
                </span>
              </div>
              {effectiveHostState.nat.natRules.length === 0 ? (
                <div className="text-stone-400">(таблица nat пуста)</div>
              ) : (
                <div className="space-y-0.5">
                  {effectiveHostState.nat.natRules.map((rule, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 text-stone-700 dark:text-[#d6cfc2]">
                      <span>
                        {rule.chain} {rule.source ?? 'any'} → {rule.outInterface ?? '*'}
                      </span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {rule.target} ({rule.pkts}p)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {fw && (
            <div className="pt-2 border-t border-[#dfd8c8] dark:border-[#2a2620] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500">Файрвол (UFW)</span>
                <span
                  className={
                    fw.lockedOut
                      ? 'font-semibold text-rose-600 dark:text-rose-400'
                      : fw.active
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-stone-500'
                  }
                >
                  {fw.lockedOut ? 'SSH LOCKOUT' : fw.active ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
              {fw.lockedOut && (
                <div className="rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2 py-1 text-rose-700 dark:text-rose-300 font-sans">
                  SSH-сессия разорвана (порт 22 заблокирован). Нажмите «Сбросить хост».
                </div>
              )}
              <div className="text-stone-600 dark:text-[#9e9688]">
                default: {fw.defaultIncoming} (in) / {fw.defaultOutgoing} (out)
              </div>
              {fw.rules.length === 0 ? (
                <div className="text-stone-400">(правил нет)</div>
              ) : (
                <div className="space-y-0.5">
                  {fw.rules.map((rule, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 text-stone-700 dark:text-[#d6cfc2]">
                      <span>
                        [{idx + 1}] {rule.port}/{rule.proto}
                      </span>
                      <span className={rule.action === 'ALLOW' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                        {rule.action} {rule.direction}
                      </span>
                      <span className="text-stone-500 dark:text-[#9e9688]">{rule.from}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    if (tab === 'services') {
      return (
        <div className="space-y-2 font-mono text-[11px]">
          {effectiveHostState.services.map((s) => (
            <div
              key={s.name}
              className="flex items-center justify-between py-1.5 border-b border-[#ece5d7] dark:border-[#2a2620]/70"
            >
              <div>
                <div className="font-semibold text-stone-900 dark:text-[#f5f0e6]">{s.name}.service</div>
                <div className="text-stone-500 font-sans">{s.description}</div>
              </div>
              <div className="text-right">
                <div
                  className={
                    s.status === 'active'
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }
                >
                  {s.status.toUpperCase()}
                </div>
                {s.port && (
                  <div className="text-stone-500">
                    :{s.port}/{s.proto}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="space-y-2 font-mono text-[11px] text-stone-700 dark:text-[#d6cfc2]">
        <div>
          scenarioRef: {snapshot.scenarioRef.id}@{snapshot.scenarioRef.revision}
        </div>
        <div>
          adapterRef: {snapshot.adapterRef.id}@{snapshot.adapterRef.revision}
        </div>
        <div>
          JSON state budget: {budget.nodes}/4096 · depth {budget.maxDepth}/12 · str {budget.maxStringLength}/1024 ·{' '}
          {budget.withinCoreLimit ? 'OK' : 'LIMIT'}
        </div>
        <div>
          attempt: {observation.attemptId} · reset #{observation.resetIndex} · credit: {observation.credit}
        </div>
        <div>
          {training.showLiveGoalStatus
            ? `passed: ${String(
                training.mode === 'exam' && training.verdict
                  ? training.verdict.passed
                  : observation.passed
              )}`
            : 'exam: in-progress (результат скрыт до фиксации)'}
        </div>
      </div>
    );
  };

  // Shared Terminal Pane (normal full-height desktop + fullscreen cockpit + clean mobile)
  const renderTerminalPane = (fullHeight: boolean, mobileMode = false) => (
    <div
      className={`flex flex-col bg-[#0b1220] text-slate-100 overflow-hidden ${
        fullHeight
          ? 'flex-1 min-h-0'
          : 'flex-1 min-h-[540px] lg:min-h-[640px] rounded-lg border border-[#cfc6b4] dark:border-slate-700'
      }`}
    >
      {/* Console Header (omitted on mobile where top bar already displays scenario + device tabs) */}
      {!mobileMode && (
        <div
          className={`shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b transition-colors ${
            activeConsole === 'switch'
              ? 'bg-[#0c1a30] border-sky-500/35'
              : 'bg-[#10192b] border-emerald-500/25'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-mono min-w-0">
            <TerminalIcon
              className={`w-4 h-4 shrink-0 ${
                activeConsole === 'switch' ? 'text-sky-400' : 'text-emerald-400'
              }`}
            />
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${
                activeConsole === 'switch'
                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
              }`}
            >
              {activeConsole === 'switch'
                ? `Cisco IOS · ${switchState.devices.sw1?.hostname ?? 'SW1'}`
                : `Linux · ${effectiveHostState.hostname}`}
            </span>
            <span className="text-slate-400 truncate">
              {activeConsole === 'switch'
                ? 'switchport / vlan'
                : `${effectiveHostState.user} · cwd: ${effectiveHostState.cwd}`}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {scenario.linkedSwitchScenario && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    switchActiveConsole('linux');
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                    activeConsole === 'linux'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {effectiveHostState.hostname}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    switchActiveConsole('switch');
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                    activeConsole === 'switch'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {switchState.devices.sw1?.hostname ?? 'SW1'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                clearConsoleView();
                inputRef.current?.focus({ preventScroll: true });
              }}
              title={`Очистить консоль ${
                activeConsole === 'switch' ? (switchState.devices.sw1?.hostname ?? 'SW1') : effectiveHostState.hostname
              } (Ctrl+L)`}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-slate-700 bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white whitespace-nowrap transition-colors"
            >
              <Eraser className="w-3 h-3" />
              <span className="hidden sm:inline">Очистить</span>
            </button>

            {!fullHeight && (
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                title="Открыть Linux-консоль на весь экран с компактным заданием"
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-slate-800 text-emerald-300 hover:bg-slate-700 hover:text-white whitespace-nowrap transition-colors"
              >
                <Maximize2 className="w-3 h-3" />
                Консоль на весь экран
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile inline console context bar for multi-device scenarios */}
      {mobileMode && scenario.linkedSwitchScenario && (
        <div
          className={`shrink-0 flex items-center justify-between gap-2 px-2.5 py-1 border-b text-[11px] font-mono ${
            activeConsole === 'switch'
              ? 'bg-[#0c1a30] border-sky-500/35 text-sky-300'
              : 'bg-[#10192b] border-emerald-500/25 text-emerald-300'
          }`}
        >
          <span className="font-semibold">
            {activeConsole === 'switch'
              ? `Cisco IOS · ${switchState.devices.sw1?.hostname ?? 'SW1'}`
              : `Linux · ${effectiveHostState.hostname}`}
          </span>
          <button
            type="button"
            onClick={() => {
              clearConsoleView();
              inputRef.current?.focus({ preventScroll: true });
            }}
            className="text-slate-400 hover:text-white transition-colors"
          >
            Очистить
          </button>
        </div>
      )}

      {/* Scrollback Terminal Buffer */}
      <div
        ref={scrollContainerRef}
        className={`font-mono overflow-y-auto cursor-text flex-1 min-h-0 ${
          mobileMode
            ? 'p-2.5 text-[12px] leading-[1.38] space-y-1'
            : fullHeight
            ? 'p-3.5 text-[13px] leading-relaxed space-y-1.5'
            : 'p-3.5 text-[12.5px] leading-relaxed space-y-1.5'
        }`}
        onClick={() => inputRef.current?.focus({ preventScroll: true })}
        role="log"
        aria-label={
          activeConsole === 'switch'
            ? `Вывод консоли Cisco IOS ${switchState.devices.sw1?.hostname ?? 'SW1'}`
            : `Вывод Linux терминала ${effectiveHostState.hostname}`
        }
      >
        {activeEntries.map((entry) => (
          <div key={entry.id} className="whitespace-pre-wrap break-words">
            {entry.kind === 'cmd' && (
              <div>
                <span className={activeConsole === 'switch' ? 'text-sky-400' : 'text-emerald-400'}>
                  {entry.prompt}{' '}
                </span>
                <span className="text-white font-medium">{entry.cmd}</span>
              </div>
            )}
            {entry.kind === 'stdout' && <div className="text-slate-200">{entry.text}</div>}
            {entry.kind === 'stderr' && <div className="text-rose-300">{entry.text}</div>}
            {entry.kind === 'info' && (
              <div className="text-slate-400 text-[11.5px]">
                {isDrill
                  ? entry.text.replace(scenario.title, drillTitle(scenario.title)).replace(/ · Введите help для списка команд, Tab для дополнения\.$| Введите (?:enable, conf t или|enable или) \? для справки\.$/u, '')
                  : entry.text}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Mode-Aware Bottom Helper Bar (Desktop / Fullscreen) */}
      {isDrill && (
        <DrillGuidance
          key={`${scenario.id}:${resetIndex}`}
          scenarioId={scenario.id}
          finished={drillFinished}
          onRestart={handleResetClick}
          reference={referenceSolution}
        />
      )}

      {!mobileMode && training.mode === 'exam' && (
        <ExamNoticeLine phase={training.examPhase} hideLockIcon />
      )}

      {/* Compact Single Quick-Key Row on Mobile */}
      {mobileMode && (
        <MobileTerminalQuickKeys
          disabled={terminalLocked}
          showHelpKey={activeConsole === 'switch'}
          onTab={() => {
            if (activeConsole === 'switch') {
              const comp = switchEngineRef.current.complete(input);
              if (comp.completed && comp.completed !== input) setInput(comp.completed);
            } else {
              const comp = completeLinuxInput(effectiveHostState, input);
              if (comp.line !== input) setInput(comp.line);
              else if (comp.options.length > 1) {
                pushEntries([{ kind: 'info', text: `Дополнения: ${comp.options.join('  ')}` }], 'linux');
              }
            }
            inputRef.current?.focus({ preventScroll: true });
          }}
          onHelp={() => {
            if (activeConsole !== 'switch') return;
            const helpText = switchEngineRef.current.help(input);
            pushEntries(
              [
                { kind: 'cmd', prompt, cmd: `${input}?`, text: '' },
                { kind: 'stdout', text: helpText },
              ],
              'switch'
            );
            inputRef.current?.focus({ preventScroll: true });
          }}
          onUp={() => {
            if (!activeCommandHistory.length) return;
            const idx = Math.min(activeHistIdx + 1, activeCommandHistory.length - 1);
            setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: idx }));
            setInput(activeCommandHistory[idx]);
            inputRef.current?.focus({ preventScroll: true });
          }}
          onDown={() => {
            if (activeHistIdx <= 0) {
              setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: -1 }));
              setInput('');
            } else {
              const idx = activeHistIdx - 1;
              setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: idx }));
              setInput(activeCommandHistory[idx]);
            }
            inputRef.current?.focus({ preventScroll: true });
          }}
        />
      )}

      {/* Keyboard Command Input (16px on mobile <768px prevents iOS Safari auto-zoom!) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runLine(input);
        }}
        className={`shrink-0 flex items-center gap-2 border-t transition-colors ${
          activeConsole === 'switch'
            ? 'bg-[#071122] border-sky-500/30'
            : 'bg-[#080e1a] border-slate-800'
        } ${mobileMode ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'}`}
      >
        <span
          className={`font-mono text-xs whitespace-nowrap select-none ${
            activeConsole === 'switch' ? 'text-sky-400' : 'text-emerald-400'
          }`}
        >
          {prompt}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={input}
          disabled={terminalLocked}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (mobileMode) {
              window.requestAnimationFrame(() => scrollTerminalToBottom(true));
              window.setTimeout(() => scrollTerminalToBottom(true), 180);
            }
          }}
          placeholder={
            training.isExamLocked
              ? 'Попытка зафиксирована — нажмите «Новая попытка» или «Обучение»'
              : terminalLocked
              ? 'Попытка завершена. Начните новую попытку.'
              : isDrill || mobileMode
              ? 'введите команду...'
              : activeConsole === 'switch'
              ? 'enable, conf t, show vlan brief...'
              : 'ls -la, chmod 0740 reports, ip -br a, help'
          }
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          enterKeyHint="send"
          spellCheck={false}
          aria-label={
            activeConsole === 'switch'
              ? `Команда консоли Cisco IOS ${switchState.devices.sw1?.hostname ?? 'SW1'}`
              : `Команда Linux терминала ${effectiveHostState.hostname}`
          }
          className="flex-1 min-w-0 bg-transparent text-white font-mono text-[16px] leading-tight md:text-[13px] placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={terminalLocked}
          onMouseDown={(e) => {
            if (mobileMode) e.preventDefault();
          }}
          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded text-white whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors ${
            activeConsole === 'switch'
              ? 'bg-sky-600 hover:bg-sky-500'
              : 'bg-emerald-600 hover:bg-emerald-500'
          }`}
        >
          <Play className="w-3 h-3" />
          Enter
        </button>
      </form>
    </div>
  );

  const currentScenarioIdx = LINUX_SCENARIO_CATALOG.findIndex((item) => item.id === scenario.id);
  const nextScenarioItem = beginnerRoute
    ? beginnerScenarios[beginnerStepIndex + 1]?.spec ?? null
    : currentScenarioIdx >= 0 && currentScenarioIdx < LINUX_SCENARIO_CATALOG.length - 1
      ? LINUX_SCENARIO_CATALOG[currentScenarioIdx + 1]
      : null;

  const handleQuickTab = () => {
    if (terminalLocked) return;
    if (activeConsole === 'switch') {
      const comp = switchEngineRef.current.complete(input);
      if (comp.completed && comp.completed !== input) setInput(comp.completed);
    } else {
      const comp = completeLinuxInput(effectiveHostState, input);
      if (comp.line !== input) setInput(comp.line);
      else if (comp.options.length > 1) {
        pushEntries([{ kind: 'info', text: `Дополнения: ${comp.options.join('  ')}` }], 'linux');
      }
    }
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleQuickHelp = () => {
    if (terminalLocked) return;
    if (activeConsole === 'switch') {
      const helpText = switchEngineRef.current.help(input);
      pushEntries(
        [
          { kind: 'cmd', prompt, cmd: `${input}?`, text: '' },
          { kind: 'stdout', text: helpText },
        ],
        'switch'
      );
    } else {
      runLine('help', 'linux');
    }
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleQuickUp = () => {
    if (terminalLocked || !activeCommandHistory.length) return;
    const idx = Math.min(activeHistIdx + 1, activeCommandHistory.length - 1);
    setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: idx }));
    setInput(activeCommandHistory[idx]);
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleQuickDown = () => {
    if (terminalLocked) return;
    if (activeHistIdx <= 0) {
      setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: -1 }));
      setInput('');
    } else {
      const idx = activeHistIdx - 1;
      setHistIdxByDevice((prev) => ({ ...prev, [activeConsole]: idx }));
      setInput(activeCommandHistory[idx]);
    }
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleQuickCtrlC = () => {
    if (terminalLocked) return;
    pushEntries([{ kind: 'cmd', prompt, cmd: `${input}^C`, text: '' }], activeConsole);
    setInput('');
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleToggleCable = () => {
    if (terminalLocked) return;
    const next = !cableUp;
    if (sessionModeRef.current === 'learn') hasPersistedEditsRef.current = true;
    setCableUp(next);
    if (scenario.id === CAPSTONE_102_ID && !next) {
      setHostState((host) => recordCapstone102SwitchStep(host, switchEngineRef.current.getState(), false, '', false));
    }
    pushEntries([
      {
        kind: 'info',
        text: next
          ? `L1: кабель ${effectiveHostState.hostname} ↔ uplink восстановлен (LOWER_UP).`
          : `L1: кабель ${effectiveHostState.hostname} ↔ uplink разомкнут (NO-CARRIER).`,
      },
    ]);
  };

  const minimalEntries = isDrill
    ? activeEntries.map((entry) =>
        entry.kind === 'info'
          ? {
              ...entry,
              text: entry.text
                .replace(scenario.title, drillTitle(scenario.title))
                .replace(
                  / · Введите help для списка команд, Tab для дополнения\.$| Введите (?:enable, conf t или|enable или) \? для справки\.$/u,
                  ''
                ),
            }
          : entry
      )
    : activeEntries;

  const isDarkTheme = mobileStudioProps?.isDark ?? (typeof document !== 'undefined' && (document.documentElement.dataset.theme === 'dark' || document.documentElement.classList.contains('dark')));

  const minimalTrackCatalogPanel = (
    <div className="space-y-3">
      <div role="group" aria-label="Маршруты Linux Lab" className="flex flex-wrap gap-1.5">
        {[[true, 'С нуля'], [false, 'Весь каталог']].map(([active, label]) => (
          <button
            key={String(label)}
            type="button"
            aria-pressed={beginnerRoute === active}
            onClick={() => setRouteFilter(Boolean(active))}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium ${beginnerRoute === active
              ? 'border-stone-900 bg-stone-900 text-stone-50 dark:bg-[#f5f0e6] dark:text-[#131210]'
              : 'border-[#cfc6b4] bg-[#fcfaf4] text-stone-800 dark:border-[#35312b] dark:bg-[#1b1916] dark:text-[#e7e1d6]'}`}
          >{label}</button>
        ))}
      </div>
      {beginnerRoute ? (
        <section aria-label="Linux с нуля" className="space-y-2">
          <p className="text-xs text-stone-700 dark:text-[#d6cfc2]">
            <strong>Linux с нуля</strong> · {beginnerScenarios.filter(({ spec }) => completedIds.has(spec.id)).length}/{beginnerScenarios.length} выполнено
          </p>
          <ol className="max-h-[min(50vh,380px)] overflow-y-auto space-y-1 pr-1">
            {beginnerScenarios.map(({ spec, need, why }, i) => (
              <li key={spec.id} className="rounded-md border border-[#dfd8c8] dark:border-[#35312b]">
                <button
                  type="button"
                  aria-current={spec.id === scenario.id ? 'step' : undefined}
                  onClick={() => setScenarioId(spec.id)}
                  className="w-full text-left p-2 text-xs hover:bg-[#ede7da] dark:hover:bg-[#24211c] break-words"
                >
                  <strong>{i + 1}. {spec.title}{completedIds.has(spec.id) ? ' · ✓' : ''}</strong>
                  <span className="block mt-1">Что уже надо знать: {need}</span>
                  <span className="block">Зачем эта лаба: {why}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="pt-2.5 border-t border-[#dfd8c8] dark:border-[#35312b] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[11px] text-stone-500 dark:text-[#9e9688]">
              Следующий шаг вне браузера
            </span>
            <a
              href={practicumHref('vm-labs/01-systemd', isDarkTheme)}
              data-linux-practicum-link="vm-01"
              className="font-medium text-[#1e3a8a] dark:text-[#93c5fd] hover:underline underline-offset-4"
            >
              VM 01 · Первый инцидент Linux (локальная ВМ · ZIP) →
            </a>
          </div>
        </section>
      ) : (
      <>
      <button
        type="button"
        onClick={onOpenSandbox}
        className="rounded-md border border-[#cfc6b4] bg-[#fcfaf4] px-2.5 py-1 text-xs font-medium text-stone-900 dark:border-[#f5f0e6]/30 dark:bg-[#1b1916] dark:text-[#f5f0e6]"
      >
        Sandbox · 4 узла
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Треки обучения Linux Lab"
          className="flex flex-wrap items-center gap-1 max-w-full"
        >
          <button
            type="button"
            onClick={() => setActiveTrackFilter('all')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
              activeTrackFilter === 'all'
                ? 'bg-stone-900 dark:bg-[#f5f0e6] text-stone-50 dark:text-[#131210] border-stone-900 dark:border-[#f5f0e6]'
                : 'bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-600 dark:text-[#bfb7a9] border-[#dfd8c8] dark:border-[#35312b] hover:bg-[#ede7da] dark:hover:bg-[#24211c]'
            }`}
          >
            Все ({LINUX_SCENARIO_CATALOG.length})
          </button>
          {LINUX_TRACKS.map((track) => {
            const trackItems = LINUX_SCENARIO_CATALOG.filter((s) => s.trackId === track.id);
            if (!trackItems.length) return null;
            const trackDone = trackItems.filter((s) => completedIds.has(s.id)).length;
            const isSelected = activeTrackFilter === track.id;
            return (
              <button
                key={track.id}
                type="button"
                title={isDrill ? undefined : track.description}
                onClick={() => {
                  setActiveTrackFilter(track.id);
                  if (!trackItems.some((item) => item.id === scenarioId)) {
                    setScenarioId(trackItems[0].id);
                  }
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                  isSelected
                    ? 'bg-stone-900 dark:bg-[#f5f0e6] text-stone-50 dark:text-[#131210] border-stone-900 dark:border-[#f5f0e6]'
                    : 'bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-600 dark:text-[#bfb7a9] border-[#dfd8c8] dark:border-[#35312b] hover:bg-[#ede7da] dark:hover:bg-[#24211c]'
                }`}
              >
                {track.shortLabel}
                <span className="ml-1 font-mono tabular-nums text-[10.5px] opacity-75">
                  {trackDone}/{trackItems.length}
                </span>
              </button>
            );
          })}
        </div>

        <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-[#9e9688] whitespace-nowrap">
          Прогресс Linux Lab:{' '}
          <strong className="text-stone-900 dark:text-[#f5f0e6]">
            {completedLinuxCount}/{LINUX_SCENARIO_CATALOG.length}
          </strong>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-[min(56vh,420px)] overflow-y-auto pr-1">
        {visibleTracks.map((track) => {
          const trackItems = LINUX_SCENARIO_CATALOG.filter((s) => s.trackId === track.id);
          if (!trackItems.length) return null;
          return (
            <div
              key={track.id}
              className="rounded-md border border-[#dfd8c8] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-900 dark:text-[#f5f0e6]">
                  {track.title}
                </span>
                <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-[#9e9688]">
                  {trackItems.filter((s) => completedIds.has(s.id)).length}/{trackItems.length}
                </span>
              </div>
              <div className="space-y-0.5">
                {trackItems.map((item) => {
                  const isActive = item.id === scenarioId;
                  const isDone = completedIds.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setScenarioId(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left text-xs transition-colors ${
                        isActive
                          ? 'bg-stone-900 dark:bg-[#f5f0e6] text-stone-50 dark:text-[#131210] font-medium'
                          : 'hover:bg-[#ede7da] dark:hover:bg-[#24211c] text-stone-700 dark:text-[#d6cfc2]'
                      }`}
                    >
                      <span className="truncate">{drillTitle(item.title)}</span>
                      {isDone ? (
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive
                              ? 'text-emerald-300 dark:text-emerald-700'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        />
                      ) : (
                        <span
                          className={`font-mono text-[10px] shrink-0 ${
                            isActive
                              ? 'text-stone-300 dark:text-stone-600'
                              : 'text-stone-400 dark:text-[#7f776a]'
                          }`}
                        >
                          {item.goals.length} ц.
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {track.id === 'track-8-automation' && (
                <div className="pt-1.5 mt-1 border-t border-[#e9e2d6] dark:border-[#282520]">
                  <a
                    href={practicumHref('automation-labs/01-ansible', isDarkTheme)}
                    data-linux-practicum-link="ansible-01"
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded text-xs font-medium text-[#1e3a8a] dark:text-[#93c5fd] hover:bg-[#ede7da]/70 dark:hover:bg-[#24211c] transition-colors"
                  >
                    <span className="truncate">Практикум · Ansible 01 (ZIP)</span>
                    <span aria-hidden="true" className="shrink-0">→</span>
                  </a>
                </div>
              )}
            </div>
          );
        })}
      </div>
      </>
      )}
    </div>
  );

  // Unified Minimalist Linux Lab Workspace (mirrors Network CLI editorial layout)
  if (scenario.id) {
    return (
      <MinimalLinuxLabWorkspace
        scenarioId={scenario.id}
        scenarioTitle={drillTitle(scenario.title)}
        brief={isDrill ? drillBrief(scenario.brief ?? scenario.description) : (scenario.brief ?? scenario.description)}
        description={isDrill ? drillBrief(scenario.description) : scenario.description}
        showDetailsInDrill={scenario.showDetailsInDrill}
        compatNote={scenario.compatNote}
        hintText={scenario.hint}
        referenceSolution={referenceSolution}
        scenarioSelector={renderScenarioSelect(true)}
        trackCatalogPanel={minimalTrackCatalogPanel}
        trackCatalogLabel={beginnerRoute ? `С нуля · ${beginnerStepIndex + 1}/${beginnerScenarios.length}` : `Треки (${LINUX_SCENARIO_CATALOG.length})`}
        beginnerStep={beginnerRoute ? beginnerStep : undefined}
        mode={training.mode}
        hasGoals={hasGoals}
        onModeChange={training.switchMode}
        showLiveGoalStatus={training.showLiveGoalStatus}
        examPhase={training.examPhase}
        examVerdict={training.verdict}
        onExamSubmit={training.finalizeExam}
        onExamRestart={training.restartExam}
        drillFinished={drillFinished}
        receiptMsg={receiptMsg}
        isFullscreen={isFullscreen}
        onToggleFullscreen={setFullscreen}
        isMobile={isMobile}
        lessonReturn={mobileStudioProps?.lessonReturn}
        compactMobileContext={scenario.trackId === 'track-8-automation' || scenario.trackId === 'track-10-capstone'}
        resetIndex={resetIndex}
        onReset={handleResetClick}
        hasLinkedSwitch={Boolean(scenario.linkedSwitchScenario)}
        activeConsole={activeConsole}
        onSwitchConsole={switchActiveConsole}
        linuxHostname={effectiveHostState.hostname}
        linuxUser={effectiveHostState.user}
        linuxCwd={effectiveHostState.cwd}
        switchHostname={switchState.devices.sw1?.hostname ?? getCiscoNodeLabel(scenario.id)}
        prompt={prompt}
        entries={minimalEntries}
        input={input}
        terminalLocked={terminalLocked}
        onInputChange={setInput}
        onRunLine={(cmd) => runLine(cmd)}
        onInputKeyDown={handleKeyDown}
        onClearConsole={() => clearConsoleView()}
        onQuickTab={handleQuickTab}
        onQuickHelp={handleQuickHelp}
        onQuickUp={handleQuickUp}
        onQuickDown={handleQuickDown}
        onQuickCtrlC={handleQuickCtrlC}
        inputRef={inputRef}
        scrollContainerRef={scrollContainerRef}
        endRef={endRef}
        goals={displayedLinuxGoals}
        passedGoalsCount={displayedLinuxPassed}
        allPassed={
          training.mode === 'exam'
            ? Boolean(training.verdict?.passed)
            : observation.passed
        }
        topologyState={topologyState}
        topologyOverlay={overlay}
        onTopologyOverlayChange={setOverlay}
        selectedLinkIndex={selectedLinkIndex}
        onSelectLink={(idx) => setSelectedLinkIndex((cur) => (cur === idx ? null : idx))}
        onSelectTopologyDevice={handleSelectTopologyDevice}
        cableUp={cableUp}
        onToggleCable={handleToggleCable}
        pingTarget={pingTarget}
        onPingTargetChange={setPingTarget}
        onQuickPing={scenario.trackId === 'track-10-capstone' ? undefined : handleQuickPing}
        renderInspectorDetail={renderInspectorDetail}
        onNextScenario={nextScenarioItem ? () => setScenarioId(nextScenarioItem.id) : undefined}
      />
    );
  }

  // Fullscreen Desktop Cockpit View
  if (isFullscreen) {
    const dockContent = (
      <>
        {dockTab === 'tasks' && renderTaskBrief()}
        {dockTab === 'topology' && renderTopologyBlock(true)}
        {dockTab === 'system' && (
          <div className="space-y-3">
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#ede7da] dark:bg-slate-800/80 border border-[#dfd8c8] dark:border-slate-700 overflow-x-auto">
              {(
                [
                  ['vfs', 'Файлы'],
                  ['net', 'Сеть'],
                  ['services', 'Сервисы'],
                  ['core', 'Lab Core'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInspectorSubTab(id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    inspectorSubTab === id
                      ? 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-900 dark:text-slate-100 shadow-xs'
                      : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {renderInspectorDetail(inspectorSubTab)}
          </div>
        )}
      </>
    );

    const nextLinuxIdx = LINUX_SCENARIO_CATALOG.findIndex((s) => s.id === scenario.id) + 1;
    const nextLinuxScenario =
      nextLinuxIdx > 0 && nextLinuxIdx < LINUX_SCENARIO_CATALOG.length
        ? LINUX_SCENARIO_CATALOG[nextLinuxIdx]
        : null;

    const missionSteps = training.mode === 'learn' ? buildLinuxTaskSteps(
      goalResults, scenario.linkedSwitchScenario ? switchState.devices.sw1 : undefined, effectiveHostState
    ) : [];
    const missionStep = missionSteps.find((step) => !step.completed);
    const missionCommand = missionStep?.command;

    const missionStrip = (
      <FullscreenMissionHud
        key={`${scenario.id}:${training.mode}`}
        description={isDrill ? drillCondition : scenario.description}
        brief={isDrill ? drillCondition : undefined}
        mode={training.mode}
        step={missionStep ? {
          number: missionSteps.indexOf(missionStep) + 1,
          total: missionSteps.length,
          label: missionStep.console === 'switch' ? `${switchState.devices.sw1?.hostname ?? 'SW1'} · ${missionStep.instruction}` : missionStep.instruction,
          command: missionCommand,
        } : undefined}
        stepsComplete={missionSteps.length > 0 && !missionStep}
        goals={training.mode === 'exam' ? [] : displayedLinuxGoals}
        onNextScenario={nextLinuxScenario ? () => setScenarioId(nextLinuxScenario.id) : undefined}
      />
    );

    return (
      <ConsoleCockpitOverlay
        labName="Linux Lab"
        scenarioSelector={renderScenarioSelect(true)}
        mode={training.mode}
        hasGoals={hasGoals}
        onModeChange={training.switchMode}
        examPhase={training.examPhase}
        remainingSeconds={training.remainingSeconds}
        onExamSubmit={training.finalizeExam}
        onExamRestart={training.restartExam}
        onReset={handleResetClick}
        onExit={() => setFullscreen(false)}
        dockOpen={dockOpen}
        onToggleDock={() => setDockOpen((v) => !v)}
        dockTabs={LINUX_DOCK_TABS}
        activeDockTab={dockTab}
        onSelectDockTab={(id) => setDockTab(id as LinuxDockTabId)}
        missionStrip={missionStrip}
        terminalPane={renderTerminalPane(true, false)}
        dockContent={dockContent}
        mobileDockTitle="Задание, схема и файлы"
        hideExamTimer
      />
    );
  }

  // Mobile Mode (< 768px, unkernel.dev style): 100dvh + visualViewport, max 2 top rows, 4-icon bottom dock
  if (isMobile && !isFullscreen) {
    const mobileDeviceTabs = scenario.linkedSwitchScenario
      ? [
          { id: 'linux', label: effectiveHostState.hostname, isHost: true },
          { id: 'switch', label: switchState.devices.sw1?.hostname ?? 'SW1', isHost: false },
        ]
      : [{ id: 'linux', label: effectiveHostState.hostname, isHost: true }];

    const goalsBadge =
      hasGoals && training.showLiveGoalStatus
        ? `${displayedLinuxPassed}/${displayedLinuxGoals.length}`
        : undefined;

    const mobileDrawerContent = (
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-stone-700 dark:text-slate-300">Треки Linux</span>
            <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-slate-400">
              {completedLinuxCount}/{LINUX_SCENARIO_CATALOG.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setActiveTrackFilter('all')}
              className={`px-2 py-1 text-[11px] font-medium rounded border ${
                activeTrackFilter === 'all'
                  ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a]'
                  : 'bg-[#f3eee2] dark:bg-slate-900 text-stone-700 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800'
              }`}
            >
              Все ({LINUX_SCENARIO_CATALOG.length})
            </button>
            {LINUX_TRACKS.map((track) => {
              const trackItems = LINUX_SCENARIO_CATALOG.filter((s) => s.trackId === track.id);
              if (!trackItems.length) return null;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    setActiveTrackFilter(track.id);
                    if (!trackItems.some((item) => item.id === scenarioId)) {
                      setScenarioId(trackItems[0].id);
                    }
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded border ${
                    activeTrackFilter === track.id
                      ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a]'
                      : 'bg-[#f3eee2] dark:bg-slate-900 text-stone-700 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800'
                  }`}
                >
                  {track.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block font-semibold text-stone-700 dark:text-slate-300">
            Сценарий Linux
          </label>
          {renderScenarioSelect(true)}
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-stone-700 dark:text-slate-300">Режим работы</div>
          <ModeSegmentedControl
            mode={training.mode}
            hasGoals={hasGoals}
            onChange={training.switchMode}
            compact
          />
          {training.mode === 'exam' && (
            <div className="pt-1">
              <ExamControlBar
                phase={training.examPhase}
                remainingSeconds={training.remainingSeconds}
                onSubmit={training.finalizeExam}
                onRestart={training.restartExam}
                compact
                hideTimer
              />
            </div>
          )}
        </div>
      </div>
    );

    return (
      <MobileLabShell
        scenarioTitle={drillTitle(scenario.title)}
        deviceTabs={mobileDeviceTabs}
        activeDeviceId={activeConsole}
        onSelectDevice={(id) => {
          switchActiveConsole(id === 'switch' ? 'switch' : 'linux');
        }}
        activeDockTab={mobileDockTab}
        onChangeDockTab={setMobileDockTab}
        goalsBadge={goalsBadge}
        drawerContent={mobileDrawerContent}
        studioMenu={mobileStudioProps}
        onReset={handleResetClick}
        onExpandConsole={() => setFullscreen(true)}
      >
        {mobileDockTab === 'terminal' && renderTerminalPane(true, true)}

        {mobileDockTab === 'topology' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            {renderTopologyBlock(false)}
          </div>
        )}

        {mobileDockTab === 'tasks' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
            {training.mode === 'exam' && (
              <div className="pb-2 border-b border-[#dfd8c8] dark:border-slate-800">
                <ExamControlBar
                  phase={training.examPhase}
                  remainingSeconds={training.remainingSeconds}
                  onSubmit={training.finalizeExam}
                  onRestart={training.restartExam}
                  compact
                  hideTimer
                />
              </div>
            )}
            {renderTaskBrief()}
          </div>
        )}

        {mobileDockTab === 'inspector' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center gap-1 px-2.5 py-2 border-b border-[#dfd8c8] dark:border-slate-800 bg-[#fcfaf4] dark:bg-slate-900 overflow-x-auto">
              {(
                [
                  ['vfs', 'Файлы'],
                  ['net', 'Сеть'],
                  ['services', 'Сервисы'],
                  ['core', 'Core'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInspectorSubTab(id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    inspectorSubTab === id
                      ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white'
                      : 'bg-[#ede7da] dark:bg-slate-800 text-stone-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
              {renderInspectorDetail(inspectorSubTab)}
            </div>
          </div>
        )}
      </MobileLabShell>
    );
  }

  const taskSteps = training.mode === 'learn'
    ? buildLinuxTaskSteps(displayedLinuxGoals, scenario.linkedSwitchScenario ? switchState.devices.sw1 : undefined, effectiveHostState)
    : [];
  const activeStep = taskSteps.find((step) => !step.completed);
  const stepCommand = activeStep?.command;
  // Unified Desktop Layout (>= 1024px): Left Full-Height Terminal, Right-Top Interactive Topology, Right-Bottom System Inspector
  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8c8] dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 min-w-0 w-full sm:w-auto">
          <button
            type="button"
            aria-expanded={catalogOpen}
            aria-controls="linux-track-catalog"
            onClick={() => setCatalogOpen((open) => !open)}
            className={taskButton}
          >
            Каталог треков ({LINUX_SCENARIO_CATALOG.length})
            <ChevronDown
              size={13}
              aria-hidden="true"
              className={`motion-safe:transition-transform ${catalogOpen ? 'rotate-180' : ''}`}
            />
          </button>
          <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-sm text-stone-600 dark:text-slate-300 w-full sm:w-auto min-w-0">
            <span className="font-medium whitespace-nowrap">Сценарий</span>
            {renderScenarioSelect(false)}
          </label>
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
            <span>Сложность {scenario.difficulty}/3</span>
            <span aria-hidden="true">·</span>
            {!isDrill && <span>{scenario.subtitle}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ModeSegmentedControl
            mode={training.mode}
            hasGoals={hasGoals}
            onChange={training.switchMode}
          />

          {training.mode === 'exam' && (
            <ExamControlBar
              phase={training.examPhase}
              remainingSeconds={training.remainingSeconds}
              onSubmit={training.finalizeExam}
              onRestart={training.restartExam}
              hideTimer
            />
          )}

          <button
            type="button"
            onClick={handleResetClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сбросить хост
          </button>
        </div>
      </div>

      {/* Collapsible 5-Track Catalog Panel (matching Network CLI) */}
      <div
        id="linux-track-catalog"
        aria-hidden={!catalogOpen}
        inert={!catalogOpen}
        className={`grid -mt-4 motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ${
          catalogOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="pt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Треки обучения Linux Lab"
                className="flex flex-wrap items-center gap-1 max-w-full pb-0.5"
              >
                <button
                  type="button"
                  onClick={() => setActiveTrackFilter('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                    activeTrackFilter === 'all'
                      ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a] dark:border-sky-600'
                      : 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-600 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800 hover:bg-[#ede7da] dark:hover:bg-slate-800'
                  }`}
                >
                  Все ({LINUX_SCENARIO_CATALOG.length})
                </button>
                {LINUX_TRACKS.map((track) => {
                  const trackItems = LINUX_SCENARIO_CATALOG.filter((s) => s.trackId === track.id);
                  if (!trackItems.length) return null;
                  const trackDone = trackItems.filter((s) => completedIds.has(s.id)).length;
                  const isSelected = activeTrackFilter === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      title={isDrill ? undefined : track.description}
                      onClick={() => {
                        setActiveTrackFilter(track.id);
                        if (!trackItems.some((item) => item.id === scenarioId)) {
                          setScenarioId(trackItems[0].id);
                        }
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                        isSelected
                          ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a] dark:border-sky-600'
                          : 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-600 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800 hover:bg-[#ede7da] dark:hover:bg-slate-800'
                      }`}
                    >
                      {track.shortLabel}
                      <span className="ml-1 font-mono tabular-nums text-[10.5px] opacity-75">
                        {trackDone}/{trackItems.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-slate-400 whitespace-nowrap">
                Прогресс Linux Lab:{' '}
                <strong className="text-stone-900 dark:text-slate-100">
                  {completedLinuxCount}/{LINUX_SCENARIO_CATALOG.length}
                </strong>
              </div>
            </div>

            <div className="relative">
              <div
                ref={catalogScrollRef}
                onScroll={updateCatalogScrollCue}
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-[min(64vh,520px)] overflow-y-auto pr-1 pb-2"
              >
                {visibleTracks.map((track) => {
                  const trackItems = LINUX_SCENARIO_CATALOG.filter((s) => s.trackId === track.id);
                  if (!trackItems.length) return null;
                  return (
                    <div
                      key={track.id}
                      className="rounded-md border border-[#dfd8c8] dark:border-slate-800 bg-[#fcfaf4] dark:bg-slate-900/80 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-900 dark:text-slate-100">
                          {track.title}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-slate-400">
                          {trackItems.filter((s) => completedIds.has(s.id)).length}/{trackItems.length}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        {trackItems.map((item) => {
                          const isActive = item.id === scenarioId;
                          const isDone = completedIds.has(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setScenarioId(item.id);
                                setCatalogOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left text-xs transition-colors ${
                                isActive
                                  ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white font-medium'
                                  : 'hover:bg-[#ede7da] dark:hover:bg-slate-800 text-stone-700 dark:text-slate-200'
                              }`}
                            >
                              <span className="truncate">{drillTitle(item.title)}</span>
                              {isDone ? (
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isActive ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                />
                              ) : (
                                <span
                                  className={`font-mono text-[10px] shrink-0 ${
                                    isActive ? 'text-sky-100' : 'text-stone-400 dark:text-slate-500'
                                  }`}
                                >
                                  {item.goals.length} ц.
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              {catalogHasMoreBelow && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 pt-6 pb-1.5 bg-gradient-to-t from-[#f6f1e6] via-[#f6f1e6]/95 to-transparent dark:from-slate-950 dark:via-slate-950/95 text-center text-[11px] font-medium text-stone-700 dark:text-slate-200"
                >
                  ↓ Прокрутите каталог вниз — ниже остальные треки
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 pb-2 border-b border-[#dfd8c8] dark:border-slate-800 text-[11px] text-stone-500 dark:text-slate-400">
              <span>Показано треков: {visibleTracks.length} из {LINUX_TRACKS.length}</span>
              <span className="font-mono tabular-nums">Всего сценариев: {LINUX_SCENARIO_CATALOG.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Unified Desktop Split (>= 1024px) matching Network CLI */}
      <div className={`grid grid-cols-1 gap-4 items-stretch ${
        desktopTopology.size === 'compact'
          ? 'lg:grid-cols-[minmax(0,17fr)_minmax(0,8fr)]'
          : 'lg:grid-cols-2'
      }`}>
        {/* LEFT STAGE: Primary Full-Height Linux / SW1 Console */}
        <div className="flex flex-col gap-3 min-w-0">
          {(() => {
            const taskDescription = isDrill
              ? drillCondition
              : scenario.compatNote
              ? `${scenario.description} ${scenario.compatNote}`
              : scenario.description;
            const taskBrief = isDrill ? drillCondition : scenario.brief ?? taskDescription;
            return (
              <WorkbenchTaskSummary
                key={scenario.id}
                id="linux-lab-tasks"
                brief={taskBrief}
                description={taskDescription}
                goals={displayedLinuxGoals}
                showStatus={training.showLiveGoalStatus}
                passedCount={displayedLinuxPassed}
              >
                {training.mode === 'learn' && (
                  <TaskSteps
                    steps={taskSteps}
                    active={activeStep?.id}
                    command={stepCommand}
                  />
                )}
                {renderTaskBrief(true)}
              </WorkbenchTaskSummary>
            );
          })()}
          {renderTerminalPane(false, false)}
        </div>

        {/* RIGHT STAGE: Top Interactive Visual Topology + Bottom System Inspector */}
        <div className="flex flex-col gap-3 min-w-0">
          {renderTopologyBlock(false)}

          <WorkbenchInspector
            tabs={[['vfs', 'Файлы'], ['net', 'Сеть'], ['services', 'Сервисы'], ['core', 'Lab Core']]}
            active={bottomTab}
            onSelect={setBottomTab}
          >
            {renderInspectorDetail(bottomTab)}
          </WorkbenchInspector>
        </div>
      </div>
    </div>
  );
};
