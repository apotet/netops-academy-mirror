import { evaluateFirewallPacket, formatFirewallPacketProbe, hasVerifiedFirewallPacket } from '../../cli-lab/engine/FirewallPacketTracer';
import { checkTelnetOnlyFilter, evaluateGoals, evaluatePredicate } from '../../cli-lab/engine/GoalEvaluator';
import { checkVlanPath } from '../../cli-lab/engine/VlanPath';
import { checkSviIpv4Reachability } from '../../cli-lab/engine/SviIpv4Reachability';
import { deriveVlanForwarding } from '../../cli-lab/engine/VlanForwarding';
import { ciscoIosProfile } from '../../cli-lab/vendors/cisco-ios/profile';
import type {
  DeviceMode,
  DeviceState,
  GoalPredicate,
  NetworkState,
  Scenario,
  ScenarioStep,
} from '../../cli-lab/engine/types';

export interface DynamicStepStatus {
  readonly id: string;
  readonly index: number;
  readonly instruction: string;
  readonly completed: boolean;
  readonly active: boolean;
  readonly conceptualHint?: string;
}

export interface DynamicCommandHint {
  readonly allDone: boolean;
  readonly activeStepIndex: number;
  readonly totalSteps: number;
  readonly completedSteps: number;
  readonly activeStepInstruction: string;
  readonly activeStepReason: string;
  readonly targetDeviceId?: string;
  readonly targetDeviceHostname?: string;
  readonly needsDeviceSwitch: boolean;
  readonly currentPromptContext: string;
  readonly nextCommand?: string;
  readonly alternativeCommand?: string;
  readonly nextCommandExplanation: string;
  readonly upcomingNote?: string;
  readonly lastErrorAdvice?: string;
  readonly steps: readonly DynamicStepStatus[];
}

export interface LastCommandError {
  readonly command: string;
  readonly output: string;
  readonly prompt: string;
  readonly mode: DeviceMode;
}

interface ResolvedStep {
  readonly id: string;
  readonly instruction: string;
  readonly hint?: string;
  readonly accept: GoalPredicate[];
}

function prefixToMask(prefix: number): string {
  const safe = Math.max(0, Math.min(32, Math.floor(prefix)));
  const bits = safe === 0 ? 0 : (0xffffffff << (32 - safe)) >>> 0;
  return [(bits >>> 24) & 255, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255].join('.');
}

function prefixToWildcard(prefix: number): string {
  const safe = Math.max(0, Math.min(32, Math.floor(prefix)));
  const mask = safe === 0 ? 0 : (0xffffffff << (32 - safe)) >>> 0;
  const wild = (~mask) >>> 0;
  return [(wild >>> 24) & 255, (wild >>> 16) & 255, (wild >>> 8) & 255, wild & 255].join('.');
}

function ipToInt(ip: string): number {
  return ip.split('.').reduce((acc, oct) => ((acc << 8) | Number(oct)) >>> 0, 0);
}

function intToIp(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

function networkOf(ip: string, prefix: number): string {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return intToIp((ipToInt(ip) & mask) >>> 0);
}

function shortIfName(name: string): string {
  return name
    .replace(/^FastEthernet/i, 'fa')
    .replace(/^GigabitEthernet/i, 'gi')
    .replace(/^Port-channel/i, 'po')
    .replace(/^Loopback/i, 'lo')
    .replace(/^Vlan/i, 'vlan ');
}

function shortInterfaceCmd(name: string): string | undefined {
  const shortened = shortIfName(name);
  if (shortened.toLowerCase() === name.toLowerCase()) return undefined;
  return `int ${shortened.replace(/^vlan\s+/i, 'vlan')}`;
}

function isTransientModeStep(step: ResolvedStep): boolean {
  return step.accept.some((p) => p.type === 'mode' || p.type === 'privilege');
}

function isConfigSavedOnlyStep(step: ResolvedStep): boolean {
  return step.accept.length > 0 && step.accept.every((p) => p.type === 'config.saved');
}

function resolveSteps(scenario: Scenario, state: NetworkState): ResolvedStep[] {
  if (scenario.steps && scenario.steps.length > 0) {
    return scenario.steps.map((s: ScenarioStep) => ({
      id: s.id,
      instruction: s.instruction,
      hint: s.hint,
      accept: s.accept,
    }));
  }
  return scenario.goals.map((g, idx) => ({
    id: `goal-${idx}`,
    instruction: evaluatePredicate(state, g).detail,
    accept: [g],
  }));
}

/**
 * Advances the sequential completed-step memory whenever the user completes
 * transient mode-navigation steps (e.g. entering config-if, then exiting back).
 */
export function advanceDynamicStepProgress(
  scenario: Scenario,
  state: NetworkState,
  previouslyCompleted: ReadonlySet<string>
): Set<string> {
  const steps = resolveSteps(scenario, state);
  const next = new Set<string>(previouslyCompleted);

  // First, sync non-transient, non-save-only steps with live truth so regressions re-open them.
  for (const step of steps) {
    if (!isTransientModeStep(step) && !isConfigSavedOnlyStep(step)) {
      if (evaluateGoals(state, step.accept).allPassed) {
        next.add(step.id);
      } else {
        next.delete(step.id);
      }
    }
  }

  // Advance sequential cursor for transient mode steps and final save steps.
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const priorAllDone = steps.slice(0, i).every((prev) => next.has(prev.id));
    if (isTransientModeStep(step)) {
      if (priorAllDone && evaluateGoals(state, step.accept).allPassed) {
        next.add(step.id);
      }
    } else if (isConfigSavedOnlyStep(step)) {
      const liveSaved = evaluateGoals(state, step.accept).allPassed;
      if (priorAllDone && liveSaved) {
        next.add(step.id);
      } else {
        next.delete(step.id);
      }
    }
  }

  return next;
}

interface CommandSuggestion {
  readonly nextCommand?: string;
  readonly alternativeCommand?: string;
  readonly reason: string;
  readonly explanation: string;
  readonly upcomingNote?: string;
  readonly targetDeviceId?: string;
}

function getPrompt(device: DeviceState | undefined): string {
  if (!device) return 'Switch>';
  if (device.vendor === 'linux-host') return `root@${device.hostname}:~#`;
  return ciscoIosProfile.prompt(device);
}

/**
 * Computes the single immediate navigation command needed to move `device`
 * from its current IOS mode into the required mode/context.
 * Returns null if `device` is ALREADY in the required mode/context!
 */
function navigateToContext(
  device: DeviceState,
  target:
    | { mode: 'privileged' }
    | { mode: 'config' }
    | { mode: 'config-if'; ifName: string }
    | { mode: 'config-vlan'; vlanId: number }
    | { mode: 'config-line'; lineName: string }
    | { mode: 'config-router'; processId: number }
    | { mode: 'config-bgp'; asn: number }
    | { mode: 'config-router-af'; asn: number; vrfName: string }
    | { mode: 'config-dhcp'; poolName: string }
    | { mode: 'config-tacacs'; serverName: string }
    | { mode: 'config-applet'; appletName: string }
    | { mode: 'config-vrf'; vrfName: string }
    | { mode: 'config-cmap'; classMapName: string }
    | { mode: 'config-pmap'; policyMapName: string }
    | { mode: 'config-pmap-c'; policyMapName: string; className: string }
    | { mode: 'config-vpc-domain'; domainId: number }
    | { mode: 'config-bgp-evpn'; asn: number }
    | { mode: 'config-lisp' }
    | { mode: 'config-system' }
    | { mode: 'config-sdwan' }
    | { mode: 'config-gdoi'; groupName: string }
    | { mode: 'config-mdt-subs'; subId: number }
    | { mode: 'config-archive' }
    | { mode: 'config-vrf-af'; vrfName: string }
    | { mode: 'config-red' }
    | { mode: 'config-srmpls' }
    | { mode: 'config-bgp-vpnv4'; asn: number }
    | { mode: 'config-rtr-v6'; processId: number }
    | { mode: 'config-route-map'; name: string; seq: number }
    | { mode: 'config-ikev2-prop'; name: string }
    | { mode: 'config-ikev2-pol'; name: string }
    | { mode: 'config-crypto-prof'; name: string }
    | { mode: 'config-cp' }
    | { mode: 'config-cmap-inspect'; name: string }
    | { mode: 'config-pmap-inspect'; name: string }
    | { mode: 'config-pmap-inspect-c'; policyMapName: string; className: string }
    | { mode: 'config-sec-zone-pair'; name: string; src: string; dst: string }
    | { mode: 'config-flow-exp'; name: string }
    | { mode: 'config-flow-mon'; name: string }
    | { mode: 'config-network-object'; name: string }
    | { mode: 'config-webvpn' }
    | { mode: 'config-group-policy'; name: string }
    | { mode: 'config-tunnel-general'; name: string }
    | { mode: 'config-ngfw-policy'; name: string }
    | { mode: 'config-wlan'; profileName: string; wlanId: number; ssid: string }
    | { mode: 'config-wireless-policy'; name: string }
    | { mode: 'config-wireless-tag'; name: string }
    | { mode: 'config-wireless-flex'; name: string },
  afterActionNote: string
): CommandSuggestion | null {
  const cur = device.modeCtx;
  const prompt = getPrompt(device);

  if (cur.mode === 'exec') {
    return {
      targetDeviceId: device.id,
      nextCommand: 'enable',
      alternativeCommand: 'en',
      reason: `Сейчас вы в пользовательском режиме (${prompt}). Сначала поднимитесь в Privileged EXEC.`,
      explanation: 'Повышает права доступа с уровня > до привилегированного режима #.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'privileged') {
    if (cur.mode === 'privileged') return null;
    return {
      targetDeviceId: device.id,
      nextCommand: 'end',
      alternativeCommand: 'exit',
      reason: `Вы находитесь в режиме конфигурации (${prompt}), а эта операция выполняется из Privileged EXEC (#).`,
      explanation: 'Сразу возвращает из любого режима конфигурации в привилегированный режим #.',
      upcomingNote: afterActionNote,
    };
  }

  if (cur.mode === 'privileged') {
    return {
      targetDeviceId: device.id,
      nextCommand: 'configure terminal',
      alternativeCommand: 'conf t',
      reason: `Вы в привилегированном режиме (${prompt}). Чтобы менять конфигурацию, откройте глобальный режим.`,
      explanation: 'Открывает режим глобальной конфигурации (config)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config') {
    if (cur.mode === 'config') return null;
    return {
      targetDeviceId: device.id,
      nextCommand: 'exit',
      reason: `Вы сейчас внутри подрежима (${prompt}). Вернитесь в глобальную конфигурацию (config)#.`,
      explanation: 'Выходит на один уровень вверх — обратно в глобальную конфигурацию.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-if') {
    if (cur.mode === 'config-if' && cur.ifName?.toLowerCase() === target.ifName.toLowerCase()) {
      return null;
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `interface ${target.ifName}`,
      alternativeCommand: shortInterfaceCmd(target.ifName),
      reason:
        cur.mode === 'config-if'
          ? `Сейчас выбран порт ${cur.ifName}, а нужно настроить ${target.ifName}.`
          : `Перейдите в контекст интерфейса ${target.ifName}.`,
      explanation: `Открывает режим настройки интерфейса ${target.ifName} (config-if)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-vlan') {
    if (cur.mode === 'config-vlan' && cur.vlanId === target.vlanId) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы внутри подрежима (${prompt}). Выйдите в (config)#, чтобы создать VLAN ${target.vlanId}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: vlan ${target.vlanId}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `vlan ${target.vlanId}`,
      reason: `Создайте или откройте VLAN ${target.vlanId} в базе VLAN коммутатора.`,
      explanation: `Создаёт VLAN ${target.vlanId} и открывает режим (config-vlan)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-line') {
    if (cur.mode === 'config-line' && cur.lineName === target.lineName) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для входа в ${target.lineName}.`,
        explanation: 'Возвращает в глобальный режим конфигурации.',
        upcomingNote: `Затем введите: line ${target.lineName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `line ${target.lineName}`,
      reason: `Откройте виртуальные терминальные линии ${target.lineName} для настройки доступа.`,
      explanation: `Входит в режим настройки линий (config-line)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-router') {
    if (cur.mode === 'config-router' && cur.ospfProcessId === target.processId) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)#, чтобы открыть процесс OSPF ${target.processId}.`,
        explanation: 'Возвращает в глобальный режим конфигурации.',
        upcomingNote: `Затем введите: router ospf ${target.processId}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `router ospf ${target.processId}`,
      reason: `Откройте процесс динамической маршрутизации OSPF ${target.processId}.`,
      explanation: `Запускает процесс OSPF ${target.processId} и входит в режим (config-router)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-dhcp') {
    if (cur.mode === 'config-dhcp' && cur.dhcpPoolName === target.poolName) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки DHCP-пула ${target.poolName}.`,
        explanation: 'Возвращает в глобальный режим конфигурации.',
        upcomingNote: `Затем введите: ip dhcp pool ${target.poolName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `ip dhcp pool ${target.poolName}`,
      reason: `Создайте или откройте пул DHCP с именем ${target.poolName}.`,
      explanation: `Открывает режим настройки DHCP-пула (dhcp-config)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-tacacs') {
    if (cur.mode === 'config-tacacs' && cur.tacacsServerName === target.serverName) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)#, чтобы настроить сервер TACACS+ ${target.serverName}.`,
        explanation: 'Возвращает на уровень выше.',
        upcomingNote: `Затем введите: tacacs server ${target.serverName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `tacacs server ${target.serverName}`,
      reason: `Опишите профиль сервера TACACS+ «${target.serverName}».`,
      explanation: `Открывает подрежим настройки сервера TACACS+ (config-server-tacacs)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-applet') {
    if (cur.mode === 'config-applet' && cur.appletName === target.appletName) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для создания EEM-апплета ${target.appletName}.`,
        explanation: 'Возвращает на уровень выше.',
        upcomingNote: `Затем введите: event manager applet ${target.appletName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `event manager applet ${target.appletName}`,
      reason: `Создайте EEM-скрипт «${target.appletName}» для автоматической реакции на события.`,
      explanation: `Открывает режим настройки EEM (config-applet)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-vrf') {
    if (cur.mode === 'config-vrf' && cur.vrfName === target.vrfName) return null;
    if (cur.mode === 'config-vrf-af' && cur.vrfName === target.vrfName) {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit-address-family',
        reason: `Вы внутри address-family ipv4 — вернитесь в (config-vrf)#.`,
        explanation: 'Закрывает подрежим address-family.',
        upcomingNote: afterActionNote,
      };
    }
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки VRF ${target.vrfName}.`,
        explanation: 'Возвращает на уровень выше.',
        upcomingNote: `Затем введите: vrf definition ${target.vrfName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `vrf definition ${target.vrfName}`,
      reason: `Создайте виртуальный экземпляр маршрутизации VRF «${target.vrfName}».`,
      explanation: `Открывает контекст VRF (config-vrf)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-bgp') {
    if (cur.mode === 'config-router' && cur.bgpAsn === target.asn) return null;
    if (cur.mode === 'config-router-af' && cur.bgpAsn === target.asn) {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit-address-family',
        reason: `Вы внутри BGP address-family — вернитесь в (config-router)#.`,
        explanation: 'Закрывает подрежим BGP address-family.',
        upcomingNote: afterActionNote,
      };
    }
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки BGP AS ${target.asn}.`,
        explanation: 'Возвращает на уровень выше.',
        upcomingNote: `Затем введите: router bgp ${target.asn}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `router bgp ${target.asn}`,
      reason: `Запустите процесс BGP в автономной системе ${target.asn}.`,
      explanation: `Открывает режим маршрутизации BGP (config-router)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-router-af') {
    if (cur.mode === 'config-router-af' && cur.bgpAsn === target.asn && cur.bgpVrfName === target.vrfName) {
      return null;
    }
    if (cur.mode !== 'config-router' || cur.bgpAsn !== target.asn) {
      return navigateToContext(
        device,
        { mode: 'config-bgp', asn: target.asn },
        `Затем введите: address-family ipv4 vrf ${target.vrfName}`
      );
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `address-family ipv4 vrf ${target.vrfName}`,
      reason: `Войдите в адресное семейство IPv4 для VRF ${target.vrfName} внутри BGP.`,
      explanation: `Открывает подрежим (config-router-af)# для управления маршрутами VRF ${target.vrfName}.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-cmap') {
    if (cur.mode === 'config-cmap' && cur.classMapName === target.classMapName) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для создания class-map ${target.classMapName}.`,
        explanation: 'Возвращает на уровень выше.',
        upcomingNote: `Затем введите: class-map match-any ${target.classMapName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `class-map match-any ${target.classMapName}`,
      reason: `Создайте класс трафика QoS «${target.classMapName}».`,
      explanation: `Открывает режим классификации (config-cmap)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-pmap') {
    if (cur.mode === 'config-pmap' && cur.policyMapName === target.policyMapName) return null;
    if (cur.mode === 'config-pmap-c' && cur.policyMapName === target.policyMapName) {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы внутри класса ${cur.policyClassName} — выйдите на уровень policy-map.`,
        explanation: 'Возвращает в (config-pmap)#.',
        upcomingNote: afterActionNote,
      };
    }
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки policy-map ${target.policyMapName}.`,
        explanation: 'Возвращает на уровень выше.',
        upcomingNote: `Затем введите: policy-map ${target.policyMapName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `policy-map ${target.policyMapName}`,
      reason: `Откройте политику QoS «${target.policyMapName}».`,
      explanation: `Открывает режим политики QoS (config-pmap)#.`,
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-pmap-c') {
    if (
      cur.mode === 'config-pmap-c' &&
      cur.policyMapName === target.policyMapName &&
      cur.policyClassName === target.className
    ) {
      return null;
    }
    if (
      (cur.mode === 'config-pmap' || cur.mode === 'config-pmap-c') &&
      cur.policyMapName === target.policyMapName
    ) {
      return {
        targetDeviceId: device.id,
        nextCommand: `class ${target.className}`,
        reason: `Выберите класс «${target.className}» внутри политики ${target.policyMapName}.`,
        explanation: `Открывает параметры очереди для класса ${target.className} (config-pmap-c)#.`,
        upcomingNote: afterActionNote,
      };
    }
    return navigateToContext(
      device,
      { mode: 'config-pmap', policyMapName: target.policyMapName },
      `Затем выберите: class ${target.className}`
    );
  }

  if (target.mode === 'config-vpc-domain') {
    if (cur.mode === 'config-vpc-domain' && cur.vpcDomainId === target.domainId) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки vpc domain ${target.domainId}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: vpc domain ${target.domainId}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `vpc domain ${target.domainId}`,
      reason: `Откройте домен vPC ${target.domainId} на коммутаторе Nexus.`,
      explanation: 'Переходит в режим настройки домена vPC (config-vpc-domain)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-bgp-evpn') {
    if (cur.mode === 'config-router-af' && cur.bgpAsn === target.asn && cur.bgpAfKind === 'l2vpn-evpn') {
      return null;
    }
    if (cur.mode !== 'config-router' || cur.bgpAsn !== target.asn) {
      return navigateToContext(
        device,
        { mode: 'config-bgp', asn: target.asn },
        'Затем введите: address-family l2vpn evpn'
      );
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'address-family l2vpn evpn',
      reason: 'Откройте адресное семейство MP-BGP L2VPN EVPN для обмена маршрутами VXLAN Type-2/Type-5.',
      explanation: 'Переходит в подрежим BGP L2VPN EVPN (config-router-af)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-lisp') {
    if (cur.mode === 'config-lisp') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для входа в router lisp.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: router lisp',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'router lisp',
      reason: 'Откройте Control Plane LISP фабрики Cisco SD-Access.',
      explanation: 'Переходит в режим настройки LISP (config-router-lisp)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-system') {
    if (cur.mode === 'config-system') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки секции system.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: system',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'system',
      reason: 'Откройте секцию системной идентичности SD-WAN cEdge (system-ip, site-id, vBond).',
      explanation: 'Переходит в режим (config-system)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-sdwan') {
    if (cur.mode === 'config-sdwan') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для входа в секцию sdwan.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: sdwan',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'sdwan',
      reason: 'Откройте секцию политик SD-WAN (SLA-классы и Application-Aware Routing).',
      explanation: 'Переходит в режим (config-sdwan)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-gdoi') {
    if (cur.mode === 'config-gdoi' && cur.gdoiGroupName === target.groupName) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки GETVPN-группы ${target.groupName}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: crypto gdoi group ${target.groupName}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `crypto gdoi group ${target.groupName}`,
      reason: `Создайте группу GETVPN «${target.groupName}» для шифрования MPLS без туннелей.`,
      explanation: 'Открывает режим (gdoi-group)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-mdt-subs') {
    if (cur.mode === 'config-mdt-subs' && cur.mdtSubId === target.subId) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки подписки телеметрии ${target.subId}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: telemetry ietf subscription ${target.subId}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `telemetry ietf subscription ${target.subId}`,
      reason: `Создайте подписку Model-Driven Streaming Telemetry #${target.subId}.`,
      explanation: 'Открывает режим настройки подписки gRPC/YANG-Push (config-mdt-subs)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-archive') {
    if (cur.mode === 'config-archive') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки archive.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: archive',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'archive',
      reason: 'Откройте секцию archive для безопасного отката конфигураций в IaC-пайплайне.',
      explanation: 'Открывает режим (config-archive)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-vrf-af') {
    if (cur.mode === 'config-vrf-af' && cur.vrfName === target.vrfName) return null;
    if (cur.mode !== 'config-vrf' || cur.vrfName !== target.vrfName) {
      return navigateToContext(
        device,
        { mode: 'config-vrf', vrfName: target.vrfName },
        'Затем введите: address-family ipv4'
      );
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'address-family ipv4',
      reason: `Войдите в address-family ipv4 внутри VRF ${target.vrfName} для настройки Route-Targets.`,
      explanation: 'Открывает подрежим (config-vrf-af)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-red') {
    if (cur.mode === 'config-red') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для входа в redundancy.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: redundancy',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'redundancy',
      reason: 'Откройте режим резервирования супервизоров (redundancy) для включения SSO.',
      explanation: 'Переходит в режим (config-red)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-srmpls') {
    if (cur.mode === 'config-srmpls') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки segment-routing mpls.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: segment-routing mpls',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'segment-routing mpls',
      reason: 'Откройте подсистему Segment Routing (SR-MPLS) для настройки SRGB и Prefix-SID.',
      explanation: 'Переходит в режим (config-srmpls)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-bgp-vpnv4') {
    if (cur.mode === 'config-router-af' && cur.bgpAsn === target.asn && cur.bgpAfKind === 'vpnv4') return null;
    if (cur.mode !== 'config-router' || cur.bgpAsn !== target.asn) {
      return navigateToContext(
        device,
        { mode: 'config-bgp', asn: target.asn },
        'Затем введите: address-family vpnv4'
      );
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'address-family vpnv4',
      reason: 'Откройте адресное семейство MP-BGP VPNv4 для обмена клиентскими VRF-маршрутами между PE.',
      explanation: 'Переходит в режим (config-router-af)# для VPNv4.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-rtr-v6') {
    if (cur.mode === 'config-rtr-v6' && cur.ospfv3ProcessId === target.processId) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки ipv6 router ospf ${target.processId}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: ipv6 router ospf ${target.processId}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `ipv6 router ospf ${target.processId}`,
      reason: `Запустите процесс маршрутизации OSPFv3 (ID ${target.processId}) для IPv6.`,
      explanation: 'Открывает режим настройки OSPFv3 (config-rtr)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-route-map') {
    if (cur.mode === 'config-route-map' && cur.routeMapName === target.name && cur.routeMapSeq === target.seq) {
      return null;
    }
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки route-map ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: route-map ${target.name} permit ${target.seq}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `route-map ${target.name} permit ${target.seq}`,
      reason: `Создайте карту маршрутизации route-map «${target.name}» (секция ${target.seq}).`,
      explanation: 'Открывает режим политики маршрутизации (config-route-map)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-ikev2-prop') {
    if (cur.mode === 'config-ikev2-prop' && cur.ikev2ProposalName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для настройки crypto ikev2 proposal ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: crypto ikev2 proposal ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `crypto ikev2 proposal ${target.name}`,
      reason: `Создайте предложение IKEv2 Phase 1 «${target.name}».`,
      explanation: 'Открывает режим настройки шифрования и хэширования IKEv2 (config-ikev2-proposal)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-ikev2-pol') {
    if (cur.mode === 'config-ikev2-pol' && cur.ikev2PolicyName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки crypto ikev2 policy ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: crypto ikev2 policy ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `crypto ikev2 policy ${target.name}`,
      reason: `Создайте политику IKEv2 «${target.name}» и привяжите к ней proposal.`,
      explanation: 'Открывает режим политики IKEv2 (config-ikev2-policy)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-crypto-prof') {
    if (cur.mode === 'config-crypto-prof' && cur.ipsecProfileName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для создания crypto ipsec profile ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: crypto ipsec profile ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `crypto ipsec profile ${target.name}`,
      reason: `Создайте IPsec-профиль «${target.name}» для защиты туннельного интерфейса VTI.`,
      explanation: 'Открывает режим профиля IPsec (ipsec-profile)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-cp') {
    if (cur.mode === 'config-cp') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Выйдите в (config)# для входа в control-plane.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: control-plane',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'control-plane',
      reason: 'Откройте контекст Control Plane Policing (CoPP) для защиты CPU от атак.',
      explanation: 'Переходит в режим (config-cp)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-cmap-inspect') {
    if (cur.mode === 'config-cmap-inspect' && cur.inspectClassMapName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для создания inspect class-map ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: class-map type inspect match-any ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `class-map type inspect match-any ${target.name}`,
      reason: `Создайте класс инспекции ZBFW «${target.name}» для отбора протоколов.`,
      explanation: 'Открывает режим настройки inspect class-map (config-cmap)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-pmap-inspect') {
    if (cur.mode === 'config-pmap-inspect' && cur.inspectPolicyMapName === target.name) return null;
    if (cur.mode === 'config-pmap-inspect-c' && cur.inspectPolicyMapName === target.name) {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: 'Выйдите на уровень policy-map type inspect.',
        explanation: 'Возвращает в (config-pmap)#.',
        upcomingNote: afterActionNote,
      };
    }
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для создания policy-map type inspect ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: policy-map type inspect ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `policy-map type inspect ${target.name}`,
      reason: `Создайте политику Stateful-инспекции ZBFW «${target.name}».`,
      explanation: 'Открывает режим политики инспекции (config-pmap)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-pmap-inspect-c') {
    if (
      cur.mode === 'config-pmap-inspect-c' &&
      cur.inspectPolicyMapName === target.policyMapName &&
      cur.inspectPolicyClassName === target.className
    ) {
      return null;
    }
    if (cur.mode !== 'config-pmap-inspect' || cur.inspectPolicyMapName !== target.policyMapName) {
      return navigateToContext(
        device,
        { mode: 'config-pmap-inspect', name: target.policyMapName },
        `Затем введите: class type inspect ${target.className}`
      );
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `class type inspect ${target.className}`,
      reason: `Подключите класс трафика ${target.className} внутри политики инспекции ${target.policyMapName}.`,
      explanation: 'Открывает подрежим класса (config-pmap-c)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-sec-zone-pair') {
    if (cur.mode === 'config-sec-zone-pair' && cur.zonePairName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для создания zone-pair ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: zone-pair security ${target.name} source ${target.src} destination ${target.dst}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `zone-pair security ${target.name} source ${target.src} destination ${target.dst}`,
      reason: `Свяжите зоны ${target.src} → ${target.dst} в пару безопасности ${target.name}.`,
      explanation: 'Открывает режим (config-sec-zone-pair)# для привязки service-policy type inspect.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-flow-exp') {
    if (cur.mode === 'config-flow-exp' && cur.flowExporterName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для создания flow exporter ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: flow exporter ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `flow exporter ${target.name}`,
      reason: `Создайте экспортёр Flexible NetFlow «${target.name}» для отправки потоков в SIEM/SOC.`,
      explanation: 'Открывает режим настройки экспортёра (config-flow-exporter)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-flow-mon') {
    if (cur.mode === 'config-flow-mon' && cur.flowMonitorName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для создания flow monitor ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: flow monitor ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `flow monitor ${target.name}`,
      reason: `Создайте монитор потоков Flexible NetFlow «${target.name}».`,
      explanation: 'Открывает режим настройки монитора (config-flow-monitor)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-network-object') {
    if (cur.mode === 'config-network-object' && cur.networkObjectName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки object network ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: object network ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `object network ${target.name}`,
      reason: `Откройте сетевой объект «${target.name}» для настройки адреса и Auto NAT.`,
      explanation: 'Переходит в режим объекта (config-network-object)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-webvpn') {
    if (cur.mode === 'config-webvpn') return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для входа в webvpn.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: 'Затем введите: webvpn',
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: 'webvpn',
      reason: 'Откройте контекст WebVPN для включения AnyConnect / Secure Client.',
      explanation: 'Переходит в режим (config-webvpn)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-group-policy') {
    if (cur.mode === 'config-group-policy' && cur.groupPolicyName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки group-policy ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: group-policy ${target.name} attributes`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `group-policy ${target.name} attributes`,
      reason: `Откройте атрибуты групповой политики VPN «${target.name}».`,
      explanation: 'Переходит в режим (config-group-policy)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-tunnel-general') {
    if (cur.mode === 'config-tunnel-general' && cur.tunnelGroupName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки tunnel-group ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: tunnel-group ${target.name} general-attributes`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `tunnel-group ${target.name} general-attributes`,
      reason: `Откройте general-attributes профильной группы «${target.name}» для привязки пула и 2FA.`,
      explanation: 'Переходит в режим (config-tunnel-general)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-ngfw-policy') {
    if (cur.mode === 'config-ngfw-policy' && cur.ngfwPolicyName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки ngfw policy ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: ngfw policy ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `ngfw policy ${target.name}`,
      reason: `Откройте NGFW-политику Firepower «${target.name}» для настройки IPS, AVC, URL и TLS.`,
      explanation: 'Переходит в режим (config-ngfw-policy)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-wlan') {
    if (cur.mode === 'config-wlan' && cur.wlanProfileName === target.profileName) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки wlan ${target.profileName}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: wlan ${target.profileName} ${target.wlanId} ${target.ssid}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `wlan ${target.profileName} ${target.wlanId} ${target.ssid}`,
      reason: `Откройте WLAN-профиль «${target.profileName}» (ID ${target.wlanId}, SSID ${target.ssid}).`,
      explanation: 'Переходит в режим настройки беспроводного профиля (config-wlan)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-wireless-policy') {
    if (cur.mode === 'config-wireless-policy' && cur.wirelessPolicyName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки wireless profile policy ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: wireless profile policy ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `wireless profile policy ${target.name}`,
      reason: `Откройте Policy Profile «${target.name}» для настройки VLAN, режима коммутации и политик ISE/Fabric.`,
      explanation: 'Переходит в режим (config-wireless-policy)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-wireless-tag') {
    if (cur.mode === 'config-wireless-tag' && cur.wirelessTagName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для создания wireless tag policy ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: wireless tag policy ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `wireless tag policy ${target.name}`,
      reason: `Откройте Policy Tag «${target.name}» для связывания WLAN с Policy Profile.`,
      explanation: 'Переходит в режим (config-policy-tag)#.',
      upcomingNote: afterActionNote,
    };
  }

  if (target.mode === 'config-wireless-flex') {
    if (cur.mode === 'config-wireless-flex' && cur.wirelessFlexName === target.name) return null;
    if (cur.mode !== 'config') {
      return {
        targetDeviceId: device.id,
        nextCommand: 'exit',
        reason: `Вы в подрежиме (${prompt}). Вернитесь в (config)# для настройки wireless profile flex ${target.name}.`,
        explanation: 'Возвращает в глобальную конфигурацию.',
        upcomingNote: `Затем введите: wireless profile flex ${target.name}`,
      };
    }
    return {
      targetDeviceId: device.id,
      nextCommand: `wireless profile flex ${target.name}`,
      reason: `Откройте FlexConnect-профиль «${target.name}» для настройки локальных VLAN филиала.`,
      explanation: 'Переходит в режим (config-wireless-flex-profile)#.',
      upcomingNote: afterActionNote,
    };
  }

  return null;
}

function pickInterfaceFromInstruction(device: DeviceState, instruction: string): string {
  const match = instruction.match(/\b((?:FastEthernet|GigabitEthernet|Vlan|Loopback|Port-channel)\d+(?:\/\d+)?(?:\.\d+)?)\b/i);
  if (match) {
    const found = Object.keys(device.interfaces).find((k) => k.toLowerCase() === match[1].toLowerCase());
    if (found) return found;
    return match[1];
  }
  return Object.keys(device.interfaces)[0] ?? 'FastEthernet0/1';
}

function suggestAddingTrunkVlans(dev: DeviceState, ifName: string, vlans: readonly number[]): CommandSuggestion {
  const cmd = `switchport trunk allowed vlan add ${vlans.join(',')}`;
  const nav = navigateToContext(dev, { mode: 'config-if', ifName }, `Затем введите: ${cmd}`);
  return nav ?? {
    targetDeviceId: dev.id,
    nextCommand: cmd,
    reason: `На транке ${ifName} отсутствуют VLAN ${vlans.join(',')}.`,
    explanation: 'Добавляет недостающие VLAN, сохраняя действующий список.',
  };
}

function suggestForVlanPath(
  state: NetworkState,
  vlanId: number,
  fromDevice: string,
  fromIf: string,
  toDevice: string,
  toIf: string
): CommandSuggestion {
  // 1. Check both endpoints: VLAN exists, access mode, access VLAN, adminUp
  for (const [devId, ifName] of [
    [fromDevice, fromIf],
    [toDevice, toIf],
  ] as const) {
    const dev = state.devices[devId];
    if (!dev) continue;
    if (!dev.vlans[vlanId]?.active) {
      return suggestForPredicate(state, { type: 'vlan.exists', device: devId, vlanId }, '');
    }
    const iface = dev.interfaces[ifName];
    if (iface) {
      if (!iface.adminUp) {
        return suggestForPredicate(state, { type: 'if.admin', device: devId, ifName, up: true }, '');
      }
      if (iface.switchport?.mode !== 'access') {
        return suggestForPredicate(state, { type: 'if.switchportMode', device: devId, ifName, mode: 'access' }, '');
      }
      if (iface.switchport.accessVlan !== vlanId) {
        return suggestForPredicate(state, { type: 'if.accessVlan', device: devId, ifName, vlanId }, '');
      }
    }
  }

  // 2. Check switches & inter-switch trunk links for missing VLAN, adminDown, or trunk allowed
  const ciscoSwitches = Object.values(state.devices).filter((d) => d.vendor === 'cisco-ios');
  for (const link of state.links) {
    const devA = state.devices[link.a];
    const devB = state.devices[link.b];
    if (!devA || !devB || devA.vendor !== 'cisco-ios' || devB.vendor !== 'cisco-ios') continue;
    if (!link.up) {
      return {
        targetDeviceId: devA.id,
        reason: `Физический линк ${devA.hostname} (${link.aIf}) ↔ ${devB.hostname} (${link.bIf}) сейчас разорван (DOWN).`,
        explanation: 'Нажмите на разорванный красный кабель на схеме топологии и выберите «Восстановить линк».',
      };
    }
    for (const [dev, ifName] of [
      [devA, link.aIf],
      [devB, link.bIf],
    ] as const) {
      if (!dev.vlans[vlanId]?.active) {
        return suggestForPredicate(state, { type: 'vlan.exists', device: dev.id, vlanId }, '');
      }
      const iface = dev.interfaces[ifName];
      if (!iface) continue;
      if (!iface.adminUp) {
        return suggestForPredicate(state, { type: 'if.admin', device: dev.id, ifName, up: true }, '');
      }
      if (iface.switchport?.mode !== 'trunk') {
        return suggestForPredicate(state, { type: 'if.switchportMode', device: dev.id, ifName, mode: 'trunk' }, '');
      }
      if (iface.switchport.trunkAllowed?.includes(vlanId) === false) {
        return suggestAddingTrunkVlans(dev, ifName, [vlanId]);
      }
    }
  }

  // 3. Fallback: check any Cisco switch missing the VLAN
  for (const sw of ciscoSwitches) {
    if (!sw.vlans[vlanId]?.active) {
      return suggestForPredicate(state, { type: 'vlan.exists', device: sw.id, vlanId }, '');
    }
  }

  const check = checkVlanPath(state, vlanId, fromDevice, fromIf, toDevice, toIf);
  return {
    targetDeviceId: fromDevice,
    nextCommand: 'show interfaces trunk',
    reason: check.detail,
    explanation: 'Сравните список разрешённых VLAN на транках и состояние портов на обоих коммутаторах.',
  };
}

function suggestForSviReachable(state: NetworkState, deviceId: string, destination: string): CommandSuggestion {
  const dev = state.devices[deviceId];
  const check = checkSviIpv4Reachability(state, deviceId, destination);
  if (!dev) {
    return { reason: check.detail, explanation: 'Выберите устройство и проверьте IP-адресацию.' };
  }

  // Look for a local SVI that is admin-down
  const downSvi = Object.values(dev.interfaces).find((i) => /^Vlan\d+$/i.test(i.name) && i.ipv4 && !i.adminUp);
  if (downSvi) {
    return suggestForPredicate(state, { type: 'if.admin', device: deviceId, ifName: downSvi.name, up: true }, '');
  }

  // Look for a remote switch that owns `destination` and check its SVI / VLAN / trunks
  for (const peer of Object.values(state.devices)) {
    if (peer.id === deviceId || peer.vendor !== 'cisco-ios') continue;
    const ownerSvi = Object.values(peer.interfaces).find(
      (i) => /^Vlan\d+$/i.test(i.name) && i.ipv4?.address === destination
    );
    if (ownerSvi) {
      const vlanId = Number(ownerSvi.name.slice(4));
      if (!ownerSvi.adminUp) {
        return suggestForPredicate(state, { type: 'if.admin', device: peer.id, ifName: ownerSvi.name, up: true }, '');
      }
      if (!peer.vlans[vlanId]?.active) {
        return suggestForPredicate(state, { type: 'vlan.exists', device: peer.id, vlanId }, '');
      }
      if (!dev.vlans[vlanId]?.active) {
        return suggestForPredicate(state, { type: 'vlan.exists', device: deviceId, vlanId }, '');
      }
      // Check trunk links carry vlanId
      const forwarding = deriveVlanForwarding(state);
      for (const link of state.links) {
        const a = state.devices[link.a];
        const b = state.devices[link.b];
        if (!a || !b || a.vendor !== 'cisco-ios' || b.vendor !== 'cisco-ios') continue;
        if (!link.up) {
          return {
            targetDeviceId: a.id,
            reason: `Линк ${a.hostname} (${link.aIf}) ↔ ${b.hostname} (${link.bIf}) выключен (DOWN).`,
            explanation: 'Восстановите кабель кликом по нему на схеме топологии.',
          };
        }
        for (const [sw, port] of [[a, link.aIf], [b, link.bIf]] as const) {
          const iface = sw.interfaces[port];
          if (iface?.switchport?.mode === 'trunk' && iface.switchport.trunkAllowed?.includes(vlanId) === false) {
            return suggestAddingTrunkVlans(sw, port, [vlanId]);
          }
        }
      }
      if (!forwarding.localSviPortUp(deviceId, vlanId)) {
        return {
          targetDeviceId: deviceId,
          nextCommand: 'show ip interface brief',
          reason: `На ${dev.hostname} интерфейс ${ownerSvi.name} в статусе down/down — нет активного access/trunk порта с VLAN ${vlanId}.`,
          explanation: 'Проверьте, что хотя бы один поднятый порт (trunk или access) пропускает эту VLAN.',
        };
      }
    }
  }

  return {
    targetDeviceId: deviceId,
    nextCommand: 'show ip interface brief',
    reason: check.detail,
    explanation: 'Проверьте IP-адрес, маску, статус SVI (no shutdown) и транк между коммутаторами.',
  };
}

function suggestForHostReachable(state: NetworkState, fromHost: string, toHost: string): CommandSuggestion {
  const srcHost = state.devices[fromHost];
  const dstHost = state.devices[toHost];
  // Find links attached to hosts to determine which switch & VLAN they connect to
  const findAttachment = (hostId: string) => {
    for (const link of state.links) {
      if (link.a === hostId) return { swId: link.b, swIf: link.bIf, link };
      if (link.b === hostId) return { swId: link.a, swIf: link.aIf, link };
    }
    return null;
  };
  const attA = findAttachment(fromHost);
  const attB = findAttachment(toHost);

  if (attA && !attA.link.up) {
    return {
      targetDeviceId: attA.swId,
      reason: `Кабель к хосту ${srcHost?.hostname ?? fromHost} разорван (DOWN).`,
      explanation: 'Кликните по кабелю на схеме топологии и восстановите линк.',
    };
  }
  if (attB && !attB.link.up) {
    return {
      targetDeviceId: attB.swId,
      reason: `Кабель к хосту ${dstHost?.hostname ?? toHost} разорван (DOWN).`,
      explanation: 'Кликните по кабелю на схеме топологии и восстановите линк.',
    };
  }

  if (attA && attB) {
    const swA = state.devices[attA.swId];
    const swB = state.devices[attB.swId];
    const vlanA = swA?.interfaces[attA.swIf]?.switchport?.accessVlan;
    const vlanB = swB?.interfaces[attB.swIf]?.switchport?.accessVlan;
    if (vlanA && vlanA === vlanB) {
      return suggestForVlanPath(state, vlanA, attA.swId, attA.swIf, attB.swId, attB.swIf);
    }
  }

  const firstSwitch = Object.values(state.devices).find((d) => d.vendor === 'cisco-ios');
  return {
    targetDeviceId: firstSwitch?.id ?? state.activeDeviceId,
    nextCommand: 'show ip route',
    reason: `Между хостами ${srcHost?.hostname ?? fromHost} и ${dstHost?.hostname ?? toHost} пока нет сквозной IPv4-связности.`,
    explanation: 'Проверьте маршруты, интерфейсы шлюза (no shutdown) и VLAN на коммутаторах.',
  };
}

function suggestForPredicate(
  state: NetworkState,
  p: GoalPredicate,
  stepInstruction: string
): CommandSuggestion {
  const dev = 'device' in p ? state.devices[p.device] : undefined;

  switch (p.type) {
    case 'eltex.hostProbe':
      return { targetDeviceId: p.fromHost, reason: 'Нужен успешный обмен трафиком между ПК.', explanation: '' };
    case 'privilege': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      return {
        targetDeviceId: dev.id,
        nextCommand: 'enable',
        alternativeCommand: 'en',
        reason: `Нужен привилегированный режим (уровень ≥ ${p.min}).`,
        explanation: 'Переводит консоль из Switch> в Switch#.',
      };
    }

    case 'mode': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const targetMode = p.modes[0];
      if (targetMode === 'privileged') {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Готово: вы окажетесь в режиме Privileged EXEC (#).');
        return nav ?? { targetDeviceId: dev.id, reason: 'Режим уже достигнут.', explanation: '' };
      }
      if (targetMode === 'config') {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Готово: вы окажетесь в глобальной конфигурации (config)#.');
        return nav ?? { targetDeviceId: dev.id, reason: 'Режим уже достигнут.', explanation: '' };
      }
      if (targetMode === 'config-if') {
        const ifName = pickInterfaceFromInstruction(dev, stepInstruction);
        const nav = navigateToContext(
          dev,
          { mode: 'config-if', ifName },
          `Готово: приглашение изменится на (config-if)# для ${ifName}.`
        );
        return nav ?? { targetDeviceId: dev.id, reason: 'Режим интерфейса уже открыт.', explanation: '' };
      }
      return {
        targetDeviceId: dev.id,
        nextCommand: 'end',
        reason: `Требуется режим ${p.modes.join(' или ')}.`,
        explanation: 'Переключает режим командной строки IOS.',
      };
    }

    case 'hostname': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем задайте имя: hostname ${p.hostname}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: `hostname ${p.hostname}`,
        reason: `Имя устройства сейчас «${dev.hostname}», по заданию требуется «${p.hostname}».`,
        explanation: `Меняет имя устройства и приглашение командной строки на ${p.hostname}(config)#.`,
      };
    }

    case 'config.saved': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const nav = navigateToContext(
        dev,
        { mode: 'privileged' },
        'Затем сохраните конфигурацию командой copy running-config startup-config (или wr).'
      );
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: 'copy running-config startup-config',
        alternativeCommand: 'wr',
        reason: `В running-config устройства ${dev.hostname} есть несохранённые изменения.`,
        explanation: 'Записывает текущую конфигурацию из ОЗУ в NVRAM (startup-config), чтобы она пережила перезагрузку.',
      };
    }

    case 'vlan.exists': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const vlan = dev.vlans[p.vlanId];
      if (!vlan) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-vlan', vlanId: p.vlanId },
          p.name ? `Затем задайте имя VLAN: name ${p.name}` : `VLAN ${p.vlanId} будет создан в базе коммутатора.`
        );
        if (nav) return nav;
      }
      if (p.name && vlan?.name?.toLowerCase() !== p.name.toLowerCase()) {
        const nav = navigateToContext(dev, { mode: 'config-vlan', vlanId: p.vlanId }, `Затем введите: name ${p.name}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `name ${p.name}`,
          reason: `VLAN ${p.vlanId} создан, но ему нужно присвоить имя ${p.name}.`,
          explanation: `Присваивает читаемое имя «${p.name}» для VLAN ${p.vlanId}.`,
        };
      }
      return {
        targetDeviceId: dev.id,
        nextCommand: `vlan ${p.vlanId}`,
        reason: `Создайте VLAN ${p.vlanId} на ${dev.hostname}.`,
        explanation: `Добавляет VLAN ${p.vlanId} в таблицу VLAN.`,
      };
    }

    case 'if.admin': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = p.up ? 'no shutdown' : 'shutdown';
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        alternativeCommand: p.up ? 'no sh' : 'sh',
        reason: `Интерфейс ${p.ifName} сейчас ${p.up ? 'выключен (admin down)' : 'включён (admin up)'}.`,
        explanation: p.up
          ? `Административно включает интерфейс ${p.ifName}.`
          : `Административно отключает интерфейс ${p.ifName}.`,
      };
    }

    case 'if.switchportMode': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = `switchport mode ${p.mode}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Порт ${p.ifName} сейчас в режиме «${dev.interfaces[p.ifName]?.switchport?.mode ?? 'unset'}», нужен ${p.mode}.`,
        explanation:
          p.mode === 'trunk'
            ? `Переводит порт ${p.ifName} в магистральный режим 802.1Q trunk для передачи нескольких VLAN.`
            : `Переводит порт ${p.ifName} в клиентский режим access (одна VLAN).`,
      };
    }

    case 'if.accessVlan': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const iface = dev.interfaces[p.ifName];
      const needModeAccess = iface?.switchport?.mode !== 'access';
      const cmd = needModeAccess ? 'switchport mode access' : `switchport access vlan ${p.vlanId}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: needModeAccess
          ? `Сначала переведите порт ${p.ifName} в режим access, прежде чем назначать VLAN ${p.vlanId}.`
          : `Порт ${p.ifName} сейчас в VLAN ${iface?.switchport?.accessVlan ?? 1}, требуется VLAN ${p.vlanId}.`,
        explanation: needModeAccess
          ? 'Фиксирует порт в режиме доступа (access).'
          : `Назначает клиентскому порту ${p.ifName} доступ в VLAN ${p.vlanId}.`,
        upcomingNote: needModeAccess ? `Затем назначьте VLAN: switchport access vlan ${p.vlanId}` : undefined,
      };
    }

    case 'if.trunkAllowed': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const iface = dev.interfaces[p.ifName];
      const needTrunk = iface?.switchport?.mode !== 'trunk';
      const vlans = [...p.vlans].sort((a, b) => a - b);
      const current = iface?.switchport?.trunkAllowed;
      if (!needTrunk && current && current.every((vlan) => vlans.includes(vlan))) {
        const missing = vlans.filter((vlan) => !current.includes(vlan));
        if (missing.length) return suggestAddingTrunkVlans(dev, p.ifName, missing);
      }
      const list = vlans.join(',');
      const cmd = needTrunk ? 'switchport mode trunk' : `switchport trunk allowed vlan ${list}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: needTrunk
          ? `Порт ${p.ifName} ещё не в режиме trunk.`
          : `На транке ${p.ifName} нужно разрешить ровно VLAN ${list}.`,
        explanation: needTrunk
          ? 'Включает магистральный режим 802.1Q trunk.'
          : `Заменяет список VLAN на ${list}. Полное задание списка допустимо для нового выделенного транка. Для добавления на рабочем транке используйте add.`,
        upcomingNote: needTrunk ? `Затем задайте список VLAN: switchport trunk allowed vlan ${list}` : undefined,
      };
    }

    case 'if.nativeVlan': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const iface = dev.interfaces[p.ifName];
      const needTrunk = iface?.switchport?.mode !== 'trunk';
      const cmd = needTrunk ? 'switchport mode trunk' : `switchport trunk native vlan ${p.vlanId}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: needTrunk
          ? `Порт ${p.ifName} нужно перевести в trunk.`
          : `Для защиты от VLAN Hopping перенесите Native VLAN на ${p.ifName} в VLAN ${p.vlanId}.`,
        explanation: needTrunk
          ? 'Переводит порт в режим trunk.'
          : `Меняет нетегированный (Native) VLAN на магистрали ${p.ifName} на ${p.vlanId}.`,
      };
    }

    case 'if.ipv4': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const mask = prefixToMask(p.prefix);
      const cmd = `ip address ${p.address} ${mask}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `На интерфейсе ${p.ifName} требуется IPv4-адрес ${p.address}/${p.prefix}.`,
        explanation: `Назначает IPv4-адрес ${p.address} с маской ${mask} на ${p.ifName}.`,
        upcomingNote:
          dev.interfaces[p.ifName] && !dev.interfaces[p.ifName].adminUp
            ? 'Не забудьте затем поднять интерфейс командой: no shutdown'
            : undefined,
      };
    }

    case 'if.description': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const text = p.contains ? `${p.contains}-Port` : 'Managed-Port';
      const cmd = `description ${text}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `У интерфейса ${p.ifName} отсутствует описание${p.contains ? ` со словом «${p.contains}»` : ''}.`,
        explanation: `Записывает документационное описание порта ${p.ifName} в running-config.`,
      };
    }

    case 'if.portSecurity': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const iface = dev.interfaces[p.ifName];
      const ps = iface?.portSecurity;
      let cmd = 'switchport port-security';
      let reason = `Активируйте защиту Port-Security на клиентском порту ${p.ifName}.`;
      let explanation = 'Включает ограничение MAC-адресов на порту доступа.';
      if (iface?.switchport?.mode !== 'access') {
        cmd = 'switchport mode access';
        reason = `Port-Security работает только на статическом access-порту — сначала переведите ${p.ifName} в mode access.`;
        explanation = 'Фиксирует порт в режиме access.';
      } else if (!ps?.enabled) {
        cmd = 'switchport port-security';
      } else if (p.max !== undefined && ps.maximum !== p.max) {
        cmd = `switchport port-security maximum ${p.max}`;
        reason = `Задайте лимит MAC-адресов на порту ${p.ifName} (максимум ${p.max}).`;
        explanation = `Ограничивает количество разрешённых MAC-адресов на порту до ${p.max}.`;
      } else if (p.violation !== undefined && ps.violation !== p.violation) {
        cmd = `switchport port-security violation ${p.violation}`;
        reason = `Задайте реакцию при нарушении Port-Security: ${p.violation}.`;
        explanation = `Устанавливает действие «${p.violation}» при появлении чужого MAC-адреса.`;
      } else if (p.sticky && !ps.sticky) {
        cmd = 'switchport port-security mac-address sticky';
        reason = `Включите динамическое запоминание легитимного MAC (sticky) на ${p.ifName}.`;
        explanation = 'Автоматически запоминает первый подключённый MAC-адрес в running-config.';
      }
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return { targetDeviceId: dev.id, nextCommand: cmd, reason, explanation };
    }

    case 'if.stpEdge': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const iface = dev.interfaces[p.ifName];
      if (p.portfast && iface?.switchport?.mode !== 'access') {
        const cmd = `show interfaces ${p.ifName} switchport`;
        return {
          targetDeviceId: dev.id,
          nextCommand: dev.modeCtx.mode.startsWith('config') ? `do ${cmd}` : cmd,
          reason: `${p.ifName}: PortFast требуется на порту access.`,
          explanation: 'Проверьте, что порт подключён только к конечному хосту, прежде чем менять его режим и включать PortFast с BPDU Guard.',
        };
      }
      const stp = iface?.stp;
      const needPf = Boolean(p.portfast && !stp?.portfast);
      const cmd = needPf ? 'spanning-tree portfast' : 'spanning-tree bpduguard enable';
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: needPf
          ? `Ускорьте переход клиентского порта ${p.ifName} в Forwarding с помощью PortFast.`
          : `Защитите клиентский порт ${p.ifName} от несанкционированных коммутаторов через BPDU Guard.`,
        explanation: needPf
          ? 'Пропускает 30-секундную задержку STP Listening/Learning на порту конечного хоста.'
          : 'Мгновенно переводит порт в err-disabled, если на него придёт чужой STP BPDU.',
      };
    }

    case 'if.channelGroup': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const mode = p.mode ?? 'active';
      const cmd = `channel-group ${p.groupId} mode ${mode}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Объедините физический порт ${p.ifName} в агрегированный канал Port-channel${p.groupId} (${mode}).`,
        explanation: `Добавляет интерфейс ${p.ifName} в EtherChannel #${p.groupId} в режиме LACP ${mode}.`,
      };
    }

    case 'if.dot1q': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = `encapsulation dot1Q ${p.vlanId}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Привяжите субинтерфейс ${p.ifName} к тегу 802.1Q VLAN ${p.vlanId} перед назначением IP.`,
        explanation: `Включает обработку кадров с тегом VLAN ${p.vlanId} на субинтерфейсе ${p.ifName}.`,
      };
    }

    case 'if.accessGroup': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      if (p.requireTelnetOnlyFilter) {
        const filter = checkTelnetOnlyFilter(dev.acls?.[p.aclId] ?? []);
        if (filter === 'missing-deny') {
          return suggestForPredicate(state, { type: 'acl.rule', device: dev.id, aclId: p.aclId, action: 'deny', protocol: 'tcp', eqPort: '23' }, '');
        }
        if (filter === 'missing-permit') {
          return suggestForPredicate(state, { type: 'acl.rule', device: dev.id, aclId: p.aclId, action: 'permit', protocol: 'ip' }, '');
        }
        if (filter === 'wrong-order') {
          return {
            targetDeviceId: dev.id,
            nextCommand: dev.modeCtx.mode.startsWith('config') ? 'do show access-lists' : 'show access-lists',
            reason: `В ACL ${p.aclId} нарушен порядок правил.`,
            explanation: 'Исправьте ACL до привязки: сначала deny tcp any any eq 23, затем permit ip any any. Если ACL уже на интерфейсе, меняйте его через консоль с планом отката.',
          };
        }
      }
      const cmd = `ip access-group ${p.aclId} ${p.direction}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Список доступа ACL ${p.aclId} нужно применить на интерфейс ${p.ifName} в направлении ${p.direction}.`,
        explanation: `Активирует фильтрацию трафика по ACL ${p.aclId} на ${p.direction === 'in' ? 'входе' : 'выходе'} порта ${p.ifName}.`,
      };
    }

    case 'route.exists': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const mask = prefixToMask(p.prefixLen);
      const nextHop = p.nextHop ?? '172.16.0.2';
      const cmd = `ip route ${p.prefix} ${mask} ${nextHop}`;
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем добавьте маршрут: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `В таблице маршрутизации ${dev.hostname} не хватает статического маршрута к ${p.prefix}/${p.prefixLen}.`,
        explanation: `Направляет трафик для сети ${p.prefix}/${p.prefixLen} через шлюз ${nextHop}.`,
      };
    }

    case 'link.physicalDown':
      return { reason: 'Выберите кабель основного пути и разорвите его в схеме.', explanation: '' };
    case 'lacp.pilotPath':
      return { reason: 'Сверьте согласование группы на обоих концах и связь ПК.', explanation: '' };
    case 'stp.failover':
      return { reason: 'Проверьте роли резервного транка и сквозной путь VLAN между ПК.', explanation: '' };
    case 'stp.bridgePriority': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = `spanning-tree vlan 1 priority ${p.priority}`;
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Задайте приоритет моста STP ${p.priority} на ${dev.hostname}, чтобы управлять выбором Root Bridge.`,
        explanation: `Снижает Bridge Priority до ${p.priority} (меньше = выше приоритет при выборе корня STP).`,
      };
    }

    case 'device.banner': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = 'banner motd #Authorized Access Only#';
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `На ${dev.hostname} ещё не настроен юридический баннер при входе (MOTD).`,
        explanation: 'Показывает предупреждение каждому, кто подключается к консоли или по SSH.',
      };
    }

    case 'device.enableSecret': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = 'enable secret NetOps2026';
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Привилегированный режим ${dev.hostname} пока не защищён паролем enable secret.`,
        explanation: 'Задаёт хешированный пароль для входа в режим enable (#).',
      };
    }

    case 'device.passwordEncryption': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = 'service password-encryption';
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Включите обфускацию поддерживаемых паролей в running-config на ${dev.hostname}.`,
        explanation: 'Заменяет открытое представление поддерживаемых паролей обратимой обфускацией.',
      };
    }

    case 'device.defaultGateway': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = `ip default-gateway ${p.gateway}`;
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `L2-коммутатору ${dev.hostname} нужен шлюз по умолчанию ${p.gateway} для удалённого управления из других подсетей.`,
        explanation: `Указывает маршрутизатор ${p.gateway} для исходящего трафика управления коммутатора.`,
      };
    }

    case 'device.ipRouting': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = 'ip routing';
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `На L3-коммутаторе ${dev.hostname} ещё не активирована маршрутизация между VLAN.`,
        explanation: 'Включает CEF/IPv4-маршрутизацию между всеми локальными SVI и маршрутизируемыми портами.',
      };
    }

    case 'device.sshReady': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const domainName = p.domainName ?? 'netops.local';
      const username = p.username ?? 'admin';
      if (!dev.domainName || (p.domainName && dev.domainName.toLowerCase() !== p.domainName.toLowerCase())) {
        const cmd = `ip domain-name ${domainName}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Для генерации RSA-ключей SSH сначала нужно задать доменное имя (${domainName}).`,
          explanation: `Назначает домен ${domainName}, необходимый для работы криптографии SSH.`,
        };
      }
      const user = dev.users?.[username];
      const missingUser = !user && (!dev.users || Object.keys(dev.users).length === 0 || p.username);
      if (missingUser || (p.userPrivilege !== undefined && user?.privilege !== p.userPrivilege)) {
        const privilege = p.userPrivilege ?? 15;
        const cmd = `username ${username} privilege ${privilege} secret NetOps2026`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Создайте локальную учётную запись «${username}» для входа по SSH.`,
          explanation: `Добавляет администратора «${username}» с уровнем привилегий ${privilege} и заданным секретом.`,
        };
      }
      if (p.requireRsa && !dev.sshRsaKeyBits) {
        const cmd = 'crypto key generate rsa modulus 2048';
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: 'Сгенерируйте ключи RSA для SSH.',
          explanation: 'В модели сохраняется информация о созданной паре ключей.',
        };
      }
      if (dev.sshVersion !== 2) {
        const cmd = 'ip ssh version 2';
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите защищённую версию протокола SSHv2 на ${dev.hostname}.`,
          explanation: 'Настраивает SSH версии 2 и отключает устаревший SSHv1.',
        };
      }
      const vty = dev.lines?.['vty 0 4'];
      if (!vty?.loginLocal) {
        const nav = navigateToContext(dev, { mode: 'config-line', lineName: 'vty 0 4' }, 'Затем введите: login local');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'login local',
          reason: 'На линиях VTY 0 4 включите аутентификацию по локальной базе пользователей.',
          explanation: 'Заставляет SSH проверять созданный username/secret при подключении.',
        };
      }
      if (vty.transportInput?.length === 1 && vty.transportInput[0] === 'ssh' &&
        p.execTimeoutMinutes !== undefined &&
        (vty.execTimeout !== p.execTimeoutMinutes || (vty.execTimeoutSeconds ?? 0) !== 0)) {
        const cmd = `exec-timeout ${p.execTimeoutMinutes} 0`;
        const nav = navigateToContext(dev, { mode: 'config-line', lineName: 'vty 0 4' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Установите тайм-аут неактивности на ${p.execTimeoutMinutes} мин. на линиях VTY 0 4.`,
          explanation: 'Неактивный сеанс закрывается по истечении заданного времени.',
        };
      }
      const nav = navigateToContext(dev, { mode: 'config-line', lineName: 'vty 0 4' }, 'Затем введите: transport input ssh');
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: 'transport input ssh',
        reason: 'Разрешите на VTY 0 4 только SSH, полностью заблокировав незашифрованный Telnet.',
        explanation: 'Закрывает порт Telnet (23) и оставляет удалённый доступ только по SSH (22).',
      };
    }

    case 'ospf.configured': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const ospf = dev.ospf;
      if (!ospf || ospf.processId !== p.processId) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-router', processId: p.processId },
          p.routerId ? `Затем задайте: router-id ${p.routerId}` : `Затем анонсируйте сети командой network ... area ${p.area ?? 0}`
        );
        if (nav) return nav;
      }
      if (p.routerId && ospf?.routerId !== p.routerId) {
        const nav = navigateToContext(dev, { mode: 'config-router', processId: p.processId }, `Затем введите: router-id ${p.routerId}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `router-id ${p.routerId}`,
          reason: `Задайте фиксированный идентификатор маршрутизатора OSPF (${p.routerId}).`,
          explanation: `Присваивает стабильный Router-ID ${p.routerId} в процессе OSPF ${p.processId}.`,
        };
      }
      const area = p.area ?? 0;
      const areaNets = ospf?.networks.filter((n) => n.area === area) ?? [];
      const linkedIfNames = new Set(
        state.links
          .filter((l) => l.up && (l.a === dev.id || l.b === dev.id))
          .map((l) => (l.a === dev.id ? l.aIf : l.bIf))
      );
      const candidates = Object.values(dev.interfaces)
        .filter((i) => i.ipv4)
        .sort((a, b) => {
          const linkDiff = Number(linkedIfNames.has(b.name)) - Number(linkedIfNames.has(a.name));
          if (linkDiff !== 0) return linkDiff;
          return Number(b.adminUp) - Number(a.adminUp);
        });
      const uncoveredLinkedIf = candidates.find((i) => {
        if (!linkedIfNames.has(i.name)) return false;
        const net = networkOf(i.ipv4!.address, i.ipv4!.prefix);
        return !areaNets.some((n) => n.network === net);
      });
      if (areaNets.length < (p.minNetworks ?? 1) || ((p.minNeighbors ?? 0) > 0 && uncoveredLinkedIf)) {
        // Prefer active linked IPv4 interfaces not yet covered by OSPF networks so adjacency forms
        const missingIf =
          uncoveredLinkedIf ??
          candidates.find((i) => {
            const net = networkOf(i.ipv4!.address, i.ipv4!.prefix);
            return !areaNets.some((n) => n.network === net);
          }) ??
          candidates[0];
        const netStr = missingIf?.ipv4 ? networkOf(missingIf.ipv4.address, missingIf.ipv4.prefix) : '10.0.0.0';
        const wildStr = missingIf?.ipv4 ? prefixToWildcard(missingIf.ipv4.prefix) : '0.0.0.255';
        const cmd = `network ${netStr} ${wildStr} area ${area}`;
        const nav = navigateToContext(dev, { mode: 'config-router', processId: p.processId }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `В OSPF Area ${area} объявлено ${areaNets.length} из ${p.minNetworks ?? 1} сетей — добавьте подсеть ${missingIf ? `интерфейса ${missingIf.name}` : netStr}.`,
          explanation: `Включает OSPF на интерфейсах подсети ${netStr} (wildcard ${wildStr}) в области ${area}.`,
        };
      }
      if (p.passiveIf && !ospf?.passiveInterfaces.some((i) => i.toLowerCase() === p.passiveIf!.toLowerCase())) {
        const cmd = `passive-interface ${p.passiveIf}`;
        const nav = navigateToContext(dev, { mode: 'config-router', processId: p.processId }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Запретите рассылку OSPF Hello в клиентскую сеть на ${p.passiveIf}.`,
          explanation: `Помечает ${p.passiveIf} как passive-interface: сеть анонсируется, но соседство на этом порту не строится.`,
        };
      }
      const downIpv4If = Object.values(dev.interfaces).find((i) => i.ipv4 && !i.adminUp);
      if (downIpv4If) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: downIpv4If.name }, 'Затем введите: no shutdown');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          reason: `Интерфейс ${downIpv4If.name} административно выключен — OSPF не активируется на down-интерфейсе.`,
          explanation: `Включает интерфейс ${downIpv4If.name}, чтобы он участвовал в OSPF Area ${area}.`,
        };
      }
      const navPriv = navigateToContext(dev, { mode: 'privileged' }, 'Затем проверьте: show ip ospf neighbor');
      if (navPriv) return navPriv;
      return {
        targetDeviceId: dev.id,
        nextCommand: 'show ip ospf neighbor',
        reason: 'Проверьте состояние соседства OSPF.',
        explanation: 'Показывает список активных соседей OSPF.',
      };
    }

    case 'acl.rule': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const proto = p.protocol ?? 'ip';
      const cmd =
        p.aclId < 100
          ? `access-list ${p.aclId} ${p.action} any`
          : `access-list ${p.aclId} ${p.action} ${proto} any any${p.eqPort ? ` eq ${p.eqPort}` : ''}`;
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем добавьте правило: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `В списке доступа ACL ${p.aclId} не хватает правила ${p.action} ${proto}${p.eqPort ? ` eq ${p.eqPort}` : ''}.`,
        explanation:
          p.action === 'deny'
            ? `Блокирует трафик ${proto.toUpperCase()}${p.eqPort ? ` на порт ${p.eqPort}` : ''} в ACL ${p.aclId}.`
            : `Разрешает остальной легитимный трафик (${proto}) в ACL ${p.aclId}, чтобы не сработал неявный deny any.`,
      };
    }

    case 'dhcp.pool': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const needExStart = p.excludedRange?.start ?? p.defaultRouter ?? '192.168.10.1';
      const needExEnd =
        p.excludedRange?.end ??
        (() => {
          const octets = needExStart.split('.');
          return octets.length === 4 ? `${octets[0]}.${octets[1]}.${octets[2]}.20` : needExStart;
        })();
      const hasRequiredExcluded = Boolean(
        dev.dhcpExcluded?.some((raw) => raw.includes(needExStart) && raw.includes(needExEnd))
      );
      if ((p.excludedRange || p.requireExcluded) && !hasRequiredExcluded) {
        const cmd = `ip dhcp excluded-address ${needExStart} ${needExEnd}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем исключите статические адреса: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Исключите адрес шлюза (${needExStart}) и резервный диапазон (${needExStart}–${needExEnd}) из автоматической выдачи DHCP.`,
          explanation: `Гарантирует, что DHCP-сервер не выдаст клиентам статические IP ${needExStart}–${needExEnd}.`,
        };
      }
      const pool = dev.dhcpPools?.[p.poolName];
      if (!pool || (p.network && pool.network !== p.network) || (p.mask && pool.mask !== p.mask) || !pool.network) {
        const net = p.network ?? '192.168.10.0';
        const mask = p.mask ?? '255.255.255.0';
        const cmd = `network ${net} ${mask}`;
        const nav = navigateToContext(dev, { mode: 'config-dhcp', poolName: p.poolName }, `Затем задайте подсеть: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Укажите выдаваемую подсеть для DHCP-пула ${p.poolName}.`,
          explanation: `Задаёт диапазон адресов ${net} ${mask} для автоматической выдачи клиентам.`,
        };
      }
      if ((p.defaultRouter && pool.defaultRouter !== p.defaultRouter) || !pool.defaultRouter) {
        const gw = p.defaultRouter ?? '192.168.10.1';
        const cmd = `default-router ${gw}`;
        const nav = navigateToContext(dev, { mode: 'config-dhcp', poolName: p.poolName }, `Затем задайте шлюз: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Укажите основной шлюз (default-router) для клиентов пула ${p.poolName}.`,
          explanation: `Передаёт клиентам IP-адрес шлюза по умолчанию ${gw} (Option 3).`,
        };
      }
      if (p.dnsServer && pool.dnsServer !== p.dnsServer) {
        const cmd = `dns-server ${p.dnsServer}`;
        const nav = navigateToContext(dev, { mode: 'config-dhcp', poolName: p.poolName }, `Затем укажите DNS: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте DNS-сервер ${p.dnsServer} в параметрах пула ${p.poolName}.`,
          explanation: `Передаёт клиентам адрес DNS-сервера ${p.dnsServer} (Option 6).`,
        };
      }
      return {
        targetDeviceId: dev.id,
        nextCommand: 'show ip dhcp pool',
        reason: p.requireAvailableAddress && !evaluatePredicate(state, p).passed
          ? 'Проверьте исключения. Для выдачи должен остаться хотя бы один адрес.'
          : 'Пул DHCP настроен.',
        explanation: p.requireAvailableAddress
          ? 'Лишние исключения можно удалить командой no ip dhcp excluded-address с теми же адресами.'
          : 'Проверьте параметры пула командой show ip dhcp pool.',
      };
    }

    case 'hsrp.group': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const h = dev.interfaces[p.ifName]?.hsrp?.[p.group];
      let cmd = `standby ${p.group} ip ${p.vip}`;
      let reason = `Назначьте виртуальный шлюз HSRP VIP ${p.vip} в группе ${p.group} на ${p.ifName}.`;
      let explanation = `Создаёт отказоустойчивый виртуальный IP ${p.vip} для клиентов сети.`;
      if (h?.vip !== p.vip) {
        cmd = `standby ${p.group} ip ${p.vip}`;
      } else if (p.priority !== undefined && (h.priority ?? 100) !== p.priority) {
        cmd = `standby ${p.group} priority ${p.priority}`;
        reason = `Восстановите приоритет HSRP ${p.priority} на ${dev.hostname}.`;
        explanation = 'Коммутатор с меньшим приоритетом остаётся резервным при доступном соседе.';
      } else if (p.minPriority !== undefined && (h.priority ?? 100) < p.minPriority) {
        cmd = `standby ${p.group} priority ${p.minPriority}`;
        reason = `Повысьте приоритет HSRP на ${dev.hostname} до ${p.minPriority}, чтобы он стал Active-шлюзом.`;
        explanation = `Устанавливает приоритет ${p.minPriority} (выше стандартного 100), обеспечивая роль Active.`;
      } else if (p.preempt && !h.preempt) {
        cmd = `standby ${p.group} preempt`;
        reason = `Включите preempt в группе HSRP ${p.group}, чтобы ${dev.hostname} возвращал роль Active после сбоя.`;
        explanation = 'Разрешает маршрутизатору с более высоким приоритетом автоматически перехватывать роль Active.';
      }
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return { targetDeviceId: dev.id, nextCommand: cmd, reason, explanation };
    }

    case 'aaa.tacacs': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const aaa = dev.aaa;
      const srvName = p.serverName ?? 'ISE-TACACS';
      const srvIp = p.serverIp ?? '10.255.1.10';
      if (!aaa?.newModel) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: aaa new-model');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'aaa new-model',
          reason: 'Включите подсистему AAA на коммутаторе.',
          explanation: 'Активирует архитектуру централизованной аутентификации, авторизации и аудита.',
        };
      }
      if (!aaa.tacacsServer || aaa.tacacsServer.name !== srvName || !aaa.tacacsServer.address) {
        const nav = navigateToContext(dev, { mode: 'config-tacacs', serverName: srvName }, `Затем задайте IP: address ipv4 ${srvIp}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `address ipv4 ${srvIp}`,
          reason: `Укажите IPv4-адрес сервера TACACS+ (${srvIp}).`,
          explanation: `Привязывает профиль ${srvName} к серверу Cisco ISE ${srvIp}.`,
        };
      }
      if (!aaa.tacacsServer.key) {
        const nav = navigateToContext(dev, { mode: 'config-tacacs', serverName: srvName }, 'Затем задайте общий ключ: key CiscoISE2026');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'key CiscoISE2026',
          reason: 'Задайте общий секретный ключ шифрования TACACS+.',
          explanation: 'Шифрует весь обмен между коммутатором и сервером TACACS+.',
        };
      }
      if (!aaa.authLoginTacacs) {
        const cmd = 'aaa authentication login default group tacacs+ local';
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: 'Настройте вход администраторов через TACACS+ с резервом на локальную базу.',
          explanation: 'Проверяет логин через ISE и оставляет local fallback на случай недоступности сервера.',
        };
      }
      if (!aaa.authzExecTacacs) {
        const cmd = 'aaa authorization exec default group tacacs+ local';
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: 'Включите разграничение привилегий CLI через TACACS+.',
          explanation: 'Авторизует уровень доступа пользователя при запуске сессии EXEC.',
        };
      }
      const cmd = 'aaa accounting commands 15 default start-stop group tacacs+';
      const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: 'Включите полный аудит всех вводимых команд 15 уровня привилегий.',
        explanation: 'Отправляет в TACACS+/SIEM каждую команду администратора для расследования инцидентов.',
      };
    }

    case 'nac.dot1x': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      if (!dev.dot1xSystemAuth) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: dot1x system-auth-control');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'dot1x system-auth-control',
          reason: 'Активируйте глобальный движок 802.1X NAC на коммутаторе.',
          explanation: 'Разрешает запуск аутентификации 802.1X на портах доступа.',
        };
      }
      const d = dev.interfaces[p.ifName]?.dot1x;
      let cmd = 'authentication port-control auto';
      let reason = `Переведите порт ${p.ifName} в режим управляемого доступа 802.1X (auto).`;
      let explanation = 'Блокирует клиентский трафик до успешной проверки через Cisco ISE.';
      if (d?.portControl !== 'auto') {
        cmd = 'authentication port-control auto';
      } else if (p.hostMode && d.hostMode !== p.hostMode) {
        cmd = `authentication host-mode ${p.hostMode}`;
        reason = `Разрешите одновременную аутентификацию ПК и IP-телефона на порту ${p.ifName} (${p.hostMode}).`;
        explanation = `Режим ${p.hostMode} отдельно авторизует голосовой и пользовательский домены на одном порту.`;
      } else if (p.accessMode === 'closed' && d.accessMode !== 'closed') {
        cmd = 'authentication closed';
        reason = `Переведите порт ${p.ifName} в строгий боевой режим Closed Mode.`;
        explanation = 'Запрещает любой трафик (кроме EAP/MAB) до получения решения от ISE.';
      } else if (!d.paeAuthenticator) {
        cmd = 'dot1x pae authenticator';
        reason = `Назначьте порт ${p.ifName} ролью 802.1X PAE Authenticator.`;
        explanation = 'Включает обмен EAPOL-кадрами с supplicant на рабочей станции.';
      } else if (p.requireMab && !d.mab) {
        cmd = 'mab';
        reason = `Добавьте резервную аутентификацию по MAC (MAB) для устройств без 802.1X.`;
        explanation = 'Позволяет ISE авторизовать принтеры, камеры и телефоны по MAC-адресу.';
      }
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return { targetDeviceId: dev.id, nextCommand: cmd, reason, explanation };
    }

    case 'eem.applet': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const app = dev.eemApplets?.[p.appletName];
      const pat = p.patternContains ?? 'AUTHFAIL';
      if (!app || !app.syslogPattern || !app.syslogPattern.toLowerCase().includes(pat.toLowerCase())) {
        const cmd = `event syslog pattern ${pat}`;
        const nav = navigateToContext(dev, { mode: 'config-applet', appletName: p.appletName }, `Затем задайте триггер: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте триггер syslog-события («${pat}») для EEM-апплета ${p.appletName}.`,
          explanation: `Автоматически запускает скрипт при появлении «${pat}» в журнале коммутатора.`,
        };
      }
      const cmd = 'action 1.0 syslog msg NAC-Quarantine-Triggered';
      const nav = navigateToContext(dev, { mode: 'config-applet', appletName: p.appletName }, `Затем добавьте действие: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Добавьте автоматическое действие (action) внутри EEM-апплета ${p.appletName}.`,
        explanation: 'Регистрирует инцидент и выполняет автоматическую реакцию без участия инженера.',
      };
    }

    case 'vrf.configured': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const vrf = dev.vrfs?.[p.vrfName];
      if (!vrf || (p.rd && vrf.rd !== p.rd) || !vrf.rd) {
        const rd = p.rd ?? '65001:10';
        const nav = navigateToContext(dev, { mode: 'config-vrf', vrfName: p.vrfName }, `Затем задайте: rd ${rd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `rd ${rd}`,
          reason: `Присвойте уникальный Route Distinguisher (${rd}) для VRF ${p.vrfName}.`,
          explanation: `Делает префиксы внутри VRF ${p.vrfName} уникальными в BGP/MPLS.`,
        };
      }
      if (p.requireAfIpv4 && !vrf.ipv4Af) {
        const nav = navigateToContext(dev, { mode: 'config-vrf', vrfName: p.vrfName }, 'Затем активируйте: address-family ipv4');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'address-family ipv4',
          reason: `Активируйте таблицу маршрутизации IPv4 внутри VRF ${p.vrfName}.`,
          explanation: 'Включает маршрутизацию IPv4 для данного экземпляра VRF.',
        };
      }
      if (p.ifName && dev.interfaces[p.ifName]?.vrfForwarding !== p.vrfName) {
        const cmd = `vrf forwarding ${p.vrfName}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем привяжите интерфейс: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Перенесите интерфейс ${p.ifName} в изолированную таблицу VRF ${p.vrfName}.`,
          explanation: `Изолирует весь трафик ${p.ifName} внутри VRF ${p.vrfName}.`,
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show vrf', reason: 'VRF настроен.', explanation: 'Проверьте show vrf.' };
    }

    case 'bgp.configured': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const bgp = dev.bgp;
      const hasNbr = p.neighborIp
        ? Boolean(bgp?.neighbors.some((n) => n.ip === p.neighborIp && (!p.remoteAs || n.remoteAs === p.remoteAs)))
        : true;
      if (!bgp || bgp.asn !== p.asn || !hasNbr) {
        const cmd = `neighbor ${p.neighborIp ?? '172.16.100.2'} remote-as ${p.remoteAs ?? 65100}`;
        const nav = navigateToContext(dev, { mode: 'config-bgp', asn: p.asn }, `Затем добавьте пира: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Настройте eBGP-соседство с маршрутизатором ${p.neighborIp} (AS ${p.remoteAs}).`,
          explanation: `Поднимает BGP-сессию с удалённой автономной системой ${p.remoteAs}.`,
        };
      }
      if (p.vrfRedistribute && !bgp.vrfFamilies[p.vrfRedistribute]?.redistributeConnected) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-router-af', asn: p.asn, vrfName: p.vrfRedistribute },
          'Затем введите: redistribute connected'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'redistribute connected',
          reason: `Анонсируйте локальные подсети VRF ${p.vrfRedistribute} в BGP для Route Leaking / WAN.`,
          explanation: `Экспортирует подключённые интерфейсы VRF ${p.vrfRedistribute} в таблицу BGP.`,
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show ip bgp summary', reason: 'BGP настроен.', explanation: 'Проверьте show ip bgp summary.' };
    }

    case 'multicast.pim': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const mc = dev.multicast;
      if (!mc?.routing) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: ip multicast-routing');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip multicast-routing',
          reason: 'Включите маршрутизацию мультикаста на L3-ядре.',
          explanation: 'Активирует таблицу mroute и протокол PIM на устройстве.',
        };
      }
      if (p.requireIgmpSnooping && !mc.igmpSnooping) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: ip igmp snooping');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip igmp snooping',
          reason: 'Включите IGMP Snooping, чтобы мультикаст не заливал все порты как broadcast.',
          explanation: 'Направляет мультикаст-потоки только на порты с активными подписчиками.',
        };
      }
      if (mc.rpAddress !== p.rpAddress) {
        const cmd = `ip pim rp-address ${p.rpAddress}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Назначьте точку рандеву (Rendezvous Point) PIM: ${p.rpAddress}.`,
          explanation: `Указывает общий корень дерева распределения PIM-SM (${p.rpAddress}).`,
        };
      }
      if (p.pimIfName && dev.interfaces[p.pimIfName]?.pimMode !== 'sparse-mode') {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.pimIfName }, 'Затем введите: ip pim sparse-mode');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip pim sparse-mode',
          reason: `Активируйте PIM Sparse-Mode на интерфейсе ${p.pimIfName}.`,
          explanation: 'Включает отправку мультикаст-потоков только по явному запросу (PIM Join).',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show ip pim rp mapping', reason: 'Multicast готов.', explanation: 'Проверьте RP mapping.' };
    }

    case 'qos.classMap': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = `match dscp ${p.dscp}`;
      const nav = navigateToContext(dev, { mode: 'config-cmap', classMapName: p.name }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Укажите критерий классификации DSCP ${p.dscp.toUpperCase()} внутри class-map ${p.name}.`,
        explanation: `Выделяет пакеты с меткой DSCP ${p.dscp.toUpperCase()} в отдельный класс QoS.`,
      };
    }

    case 'qos.policyMap': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cls = dev.qos?.policyMaps?.[p.name]?.classes?.[p.className];
      let cmd = '';
      let reason = '';
      let explanation = '';
      if (p.priorityPercent !== undefined && cls?.priorityPercent !== p.priorityPercent) {
        cmd = `priority percent ${p.priorityPercent}`;
        reason = `Назначьте строгую низколатентную очередь LLQ (${p.priorityPercent}%) для класса ${p.className}.`;
        explanation = `Отправляет пакеты ${p.className} вне очереди с минимальным джиттером.`;
      } else if (p.bandwidthPercent !== undefined && cls?.bandwidthPercent !== p.bandwidthPercent) {
        cmd = `bandwidth percent ${p.bandwidthPercent}`;
        reason = `Задайте гарантированную полосу пропускания ${p.bandwidthPercent}% для класса ${p.className}.`;
        explanation = `Гарантирует классу ${p.className} минимум ${p.bandwidthPercent}% пропускной способности при перегрузке.`;
      } else if (p.requireWred && !cls?.randomDetectDscp) {
        cmd = 'random-detect dscp-based';
        reason = `Включите WRED для предотвращения глобальной синхронизации TCP в классе ${p.className}.`;
        explanation = 'Плавно отбрасывает менее приоритетные пакеты до полного переполнения очереди.';
      } else if (p.minQueueLimit !== undefined && (cls?.queueLimit ?? 0) < p.minQueueLimit) {
        cmd = `queue-limit ${p.minQueueLimit}`;
        reason = `Увеличьте глубину буфера очереди до ${p.minQueueLimit} пакетов для защиты от микроберстов 10G→1G.`;
        explanation = 'Поглощает кратковременные всплески трафика при переходе с быстрого порта на медленный.';
      } else if (p.setDscp && cls?.setDscp?.toLowerCase() !== p.setDscp.toLowerCase()) {
        cmd = `set dscp ${p.setDscp}`;
        reason = `Выполните маркировку DSCP ${p.setDscp} для класса ${p.className}.`;
        explanation = `Переписывает поле DSCP в IP-заголовке на ${p.setDscp}.`;
      }
      const nav = navigateToContext(
        dev,
        { mode: 'config-pmap-c', policyMapName: p.name, className: p.className },
        `Затем введите: ${cmd}`
      );
      if (nav) return nav;
      return { targetDeviceId: dev.id, nextCommand: cmd, reason, explanation };
    }

    case 'if.servicePolicy': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const cmd = `service-policy ${p.direction} ${p.policyName}`;
      const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
      if (nav) return nav;
      return {
        targetDeviceId: dev.id,
        nextCommand: cmd,
        reason: `Примените политику QoS «${p.policyName}» на порт ${p.ifName} (${p.direction}).`,
        explanation: `Активирует очереди и политики QoS на ${p.direction === 'output' ? 'выходе' : 'входе'} интерфейса ${p.ifName}.`,
      };
    }

    case 'ot.industrial': {
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const ot = dev.ot;
      if (p.ptpMode && ot?.ptpMode !== p.ptpMode) {
        const cmd = `ptp mode ${p.ptpMode}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите режим IEEE 1588v2 PTP (${p.ptpMode}) для синхронизации времени в OT-сети.`,
          explanation: 'Настраивает аппаратные часы коммутатора для точной синхронизации релейной защиты и приводов.',
        };
      }
      if (p.ptpProfile && ot?.ptpProfile !== p.ptpProfile) {
        const cmd = `ptp profile ${p.ptpProfile}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Активируйте отраслевой профиль PTP «${p.ptpProfile}» (энергетика IEC 61850).`,
          explanation: 'Применяет таймеры и допуски профиля Power Utility (IEEE C37.238).',
        };
      }
      const ptpPriority = p.ptpPriority1 ?? p.maxPtpPriority1;
      if (ptpPriority !== undefined && (p.ptpPriority1 !== undefined
        ? ot?.ptpPriority1 !== ptpPriority
        : (ot?.ptpPriority1 ?? 255) > ptpPriority)) {
        const cmd = `ptp priority1 ${ptpPriority}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте высокий приоритет часов BMCA (ptp priority1 ${ptpPriority}).`,
          explanation: 'Управляет выбором Grandmaster Clock в промышленном домене PTP.',
        };
      }
      if (p.prpIfNames) {
        const missingPrpIf = p.prpIfNames.find((name) => {
          const group = dev.interfaces[name]?.prpGroup;
          return p.prpGroupId === undefined ? group === undefined : group !== p.prpGroupId;
        });
        if (missingPrpIf) {
          const cmd = `prp-channel-group ${p.prpGroupId ?? 1}`;
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: missingPrpIf }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Добавьте порт ${missingPrpIf} в указанную группу PRP.`,
            explanation: 'Дублирует промышленные кадры одновременно по независимым сетям LAN-A и LAN-B.',
          };
        }
      }
      if (p.macsecIfName && !dev.interfaces[p.macsecIfName]?.macsec) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.macsecIfName }, 'Затем введите: macsec');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'macsec',
          reason: `Включите аппаратное шифрование MACsec (802.1AE) на границе IT/OT DMZ (${p.macsecIfName}).`,
          explanation: 'Шифрует L2-кадры на скорости порта без деградации задержек.',
        };
      }
      if (p.requireCyberVision && !ot?.cyberVisionSensor) {
        const cmd = 'cybervision sensor enable';
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: 'Включите встроенный DPI-сенсор Cisco Cyber Vision для инвентаризации ПЛК и промтрафика.',
          explanation: 'Пассивно анализирует протоколы IEC 61850 / Modbus / Profinet без влияния на технологический процесс.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show ptp clock', reason: 'OT настроен.', explanation: 'Проверьте show ptp clock.' };
    }

    case 'dc.vpc': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const dc = dev.dcFabric;
      const v = dc?.vpcDomain;
      if (!dc?.features.includes('vpc')) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: feature vpc');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'feature vpc',
          reason: 'Включите функционал Virtual Port Channel (vPC) на коммутаторе Nexus.',
          explanation: 'Активирует процесс vPC для отказоустойчивого active-active подключения без блокировок STP.',
        };
      }
      const kaDst = p.peerKeepaliveDst ?? '10.255.255.2';
      if (v?.id !== p.domainId || v?.peerKeepaliveDst !== kaDst) {
        const nav = navigateToContext(dev, { mode: 'config-vpc-domain', domainId: p.domainId }, `Затем введите: peer-keepalive destination ${kaDst}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `peer-keepalive destination ${kaDst}`,
          reason: `Укажите out-of-band keepalive-адрес соседа vPC (${kaDst}) для защиты от split-brain.`,
          explanation: 'Канал keepalive проверяет состояние peer-коммутатора при падении peer-link.',
        };
      }
      if (p.requirePeerGateway && !v?.peerGateway) {
        const nav = navigateToContext(dev, { mode: 'config-vpc-domain', domainId: p.domainId }, 'Затем введите: peer-gateway');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'peer-gateway',
          reason: 'Включите peer-gateway, чтобы локальный Leaf мог маршрутизировать трафик, адресованный MAC соседа vPC.',
          explanation: 'Исключает лишний трафик через peer-link и оптимизирует работу L3-кластеров и СХД.',
        };
      }
      if (!v?.autoRecovery) {
        const nav = navigateToContext(dev, { mode: 'config-vpc-domain', domainId: p.domainId }, 'Затем введите: auto-recovery');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'auto-recovery',
          reason: 'Включите auto-recovery для автоматического восстановления портов vPC после перезагрузки одного из узлов.',
          explanation: 'Гарантирует выход в строй оставшегося коммутатора без ручного вмешательства.',
        };
      }
      if (p.requireFabricPeering && !v?.fabricPeering) {
        const nav = navigateToContext(dev, { mode: 'config-vpc-domain', domainId: p.domainId }, 'Затем введите: fabric-peering');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'fabric-peering',
          reason: 'Включите vPC Fabric Peering для построения виртуального peer-link через Spine-фабрику.',
          explanation: 'Освобождает дорогие 100G-порты между Leaf-коммутаторами в VXLAN-фабрике.',
        };
      }
      if (p.peerLinkIf && !dev.interfaces[p.peerLinkIf]?.vpcPeerLink) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.peerLinkIf }, 'Затем введите: vpc peer-link');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'vpc peer-link',
          reason: `Назначьте ${p.peerLinkIf} каналом vPC Peer-Link для синхронизации MAC/ARP и CFS.`,
          explanation: 'Формирует контрольную и data-plane связку между парой vPC Leaf.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show vpc', reason: 'vPC настроен.', explanation: 'Проверьте show vpc.' };
    }

    case 'dc.vxlanEvpn': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const dc = dev.dcFabric;
      const reqFeats = ['nv-overlay', 'bgp', 'vn-segment-vlan-based'];
      const missingFeat = reqFeats.find((f) => !dc?.features.includes(f));
      if (missingFeat) {
        const cmd = `feature ${missingFeat}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите модуль Nexus «${missingFeat}» для запуска VXLAN BGP EVPN.`,
          explanation: 'Активирует нужную подсистему NX-OS перед настройкой фабрики.',
        };
      }
      if (!dc?.nvOverlayEvpn) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: nv overlay evpn');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'nv overlay evpn',
          reason: 'Активируйте EVPN Control Plane для VXLAN Overlay.',
          explanation: 'Заменяет flood-and-learn на масштабируемое распространение MAC/IP через MP-BGP EVPN.',
        };
      }
      if (p.requireMultisite && dc?.multisiteBorderGateway === undefined) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: evpn multisite border-gateway 100');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'evpn multisite border-gateway 100',
          reason: 'Включите роль Multi-Site Border Gateway (Site-ID 100) для объединения геораспределённых ЦОД.',
          explanation: 'Изолирует домены отказов между ЦОДами, сохраняя бесшовную миграцию ВМ.',
        };
      }
      const gwMac = p.anycastMac ?? '0000.2222.3333';
      if (!dc?.anycastGatewayMac || dc.anycastGatewayMac.toLowerCase() !== gwMac.toLowerCase()) {
        const cmd = `fabric forwarding anycast-gateway-mac ${gwMac}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте единый виртуальный MAC шлюза (${gwMac}) на всех Leaf-узлах фабрики.`,
          explanation: 'Позволяет каждой ВМ использовать ближайший Leaf как локальный шлюз без HSRP/VRRP.',
        };
      }
      if (dev.vlans[p.vlanId]?.vnSegment !== p.vni) {
        const nav = navigateToContext(dev, { mode: 'config-vlan', vlanId: p.vlanId }, `Затем введите: vn-segment ${p.vni}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `vn-segment ${p.vni}`,
          reason: `Отобразите локальный VLAN ${p.vlanId} в глобальный 24-битный VXLAN VNI ${p.vni}.`,
          explanation: 'Снимает ограничение 4094 VLAN и связывает сегмент с туннелем NVE1.',
        };
      }
      if (p.sviIfName && !dev.interfaces[p.sviIfName]?.anycastGateway) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.sviIfName }, 'Затем введите: fabric forwarding mode anycast-gateway');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'fabric forwarding mode anycast-gateway',
          reason: `Включите распределённый Distributed Anycast Gateway на ${p.sviIfName}.`,
          explanation: 'Активирует локальную маршрутизацию L3 для серверов прямо на границе Leaf.',
        };
      }
      const nve = dev.interfaces['nve1']?.nve;
      const vniCfg = nve?.vnis?.[p.vni];
      if (!nve?.hostReachabilityBgp) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: 'nve1' }, 'Затем введите: host-reachability protocol bgp');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'host-reachability protocol bgp',
          reason: 'Переведите VTEP-интерфейс nve1 в режим Control-Plane learning через MP-BGP EVPN.',
          explanation: 'Изучает MAC и IP хостов по BGP EVPN вместо лавинной рассылки.',
        };
      }
      if (!nve?.sourceInterface) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: 'nve1' }, 'Затем введите: source-interface Loopback0');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'source-interface Loopback0',
          reason: 'Привяжите VTEP-туннель nve1 к отказоустойчивому Underlay-адресу Loopback0.',
          explanation: 'Гарантирует стабильность VXLAN-инкапсуляции при отказе любого физического аплинка.',
        };
      }
      if (!vniCfg) {
        const cmd = `member vni ${p.vni} mcast-group 239.1.1.100`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: 'nve1' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Добавьте VNI ${p.vni} в VTEP nve1 с Underlay-группой мультикаста для BUM-трафика.`,
          explanation: 'Запускает инкапсуляцию VXLAN для сегмента VNI 10100.',
        };
      }
      if (p.requireSuppressArp && !vniCfg.suppressArp) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: 'nve1' }, 'Затем введите: suppress-arp');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'suppress-arp',
          reason: 'Включите ARP Suppression, чтобы Leaf отвечал на ARP локально из кэша EVPN Type-2.',
          explanation: 'Резко снижает широковещательный шум (ARP flooding) в крупном ЦОД.',
        };
      }
      if (p.requireMultisite && !vniCfg.multisiteIngressReplication) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: 'nve1' }, 'Затем введите: multisite ingress-replication');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'multisite ingress-replication',
          reason: 'Включите Multi-Site Ingress Replication для репликации BUM-трафика между разными ЦОДами.',
          explanation: 'Не требует протягивания мультикаста через WAN/DCI между площадками.',
        };
      }
      if (p.requireEvpnAf) {
        const asn = dev.bgp?.asn ?? 65000;
        const peerIp = dev.bgp?.neighbors[0]?.ip ?? '10.255.0.101';
        if (!dev.bgp?.evpnAf?.activatedNeighbors.includes(peerIp)) {
          const nav = navigateToContext(dev, { mode: 'config-bgp-evpn', asn }, `Затем введите: neighbor ${peerIp} activate`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `neighbor ${peerIp} activate`,
            reason: `Активируйте Spine Route-Reflector ${peerIp} в семействе address-family l2vpn evpn.`,
            explanation: 'Устанавливает сессию обмена EVPN-маршрутами со Spine.',
          };
        }
        if (!dev.bgp?.evpnAf?.sendCommunityExtended) {
          const nav = navigateToContext(dev, { mode: 'config-bgp-evpn', asn }, 'Затем введите: send-community extended');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'send-community extended',
            reason: 'Включите передачу Extended Communities (Route-Targets и Encapsulation VXLAN).',
            explanation: 'Без extended community EVPN-маршруты не импортируются на удалённых Leaf.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show nve vni', reason: 'VXLAN EVPN настроен.', explanation: 'Проверьте show nve vni.' };
    }

    case 'sda.lisp': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const l = dev.sdAccess?.lisp;
      const iid = p.instanceId ?? 4099;
      if (l?.instanceId !== iid) {
        const cmd = `eid-table vrf CAMPUS-VN instance-id ${iid}`;
        const nav = navigateToContext(dev, { mode: 'config-lisp' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Свяжите Virtual Network CAMPUS-VN с LISP Instance-ID ${iid}.`,
          explanation: 'Создаёт виртуальную таблицу EID для макросегментации кампусной фабрики SD-Access.',
        };
      }
      const prefix = p.databasePrefix ?? '10.40.0.0/24';
      if (l?.databaseMapping !== prefix) {
        const cmd = `database-mapping ${prefix} locator-set RLOC_FABRIC`;
        const nav = navigateToContext(dev, { mode: 'config-lisp' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Зарегистрируйте префикс конечных устройств ${prefix} за локальным RLOC Edge-узла.`,
          explanation: 'Отображает локальные хосты (EID) в маршрутизируемый Underlay-адрес коммутатора (RLOC).',
        };
      }
      const msIp = p.mapServerIp ?? '10.255.10.10';
      if (l?.mapServer !== msIp) {
        const cmd = `ipv4 map-server ${msIp} key SDA-LISP-KEY`;
        const nav = navigateToContext(dev, { mode: 'config-lisp' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Укажите Control-Plane узел LISP Map-Server (${msIp}) для регистрации EID-хостов.`,
          explanation: 'Edge-узел отправляет Map-Register на Control-Plane узел SD-Access.',
        };
      }
      if (l?.mapResolver !== msIp) {
        const cmd = `ipv4 map-resolver ${msIp}`;
        const nav = navigateToContext(dev, { mode: 'config-lisp' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Укажите LISP Map-Resolver (${msIp}) для разрешения местоположения удалённых хостов.`,
          explanation: 'Позволяет Edge-узлу запрашивать RLOC назначения по требованию (Map-Request).',
        };
      }
      if (p.requireItrEtr && !l?.itr) {
        const nav = navigateToContext(dev, { mode: 'config-lisp' }, 'Затем введите: ipv4 itr');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ipv4 itr',
          reason: 'Включите роль Ingress Tunnel Router (ITR) для инкапсуляции исходящего трафика в VXLAN/LISP.',
          explanation: 'Edge-узел инкапсулирует пакеты пользователей в сторону удалённых RLOC.',
        };
      }
      if (p.requireItrEtr && !l?.etr) {
        const nav = navigateToContext(dev, { mode: 'config-lisp' }, 'Затем введите: ipv4 etr');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ipv4 etr',
          reason: 'Включите роль Egress Tunnel Router (ETR) для декапсуляции входящего фабричного трафика.',
          explanation: 'Завершает настройку роли Fabric Edge в LISP Control Plane.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show lisp site', reason: 'LISP настроен.', explanation: 'Проверьте show lisp site.' };
    }

    case 'sda.trustsec': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const sda = dev.sdAccess;
      if (p.requireEnforcement && !sda?.ctsEnforcement) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: cts role-based enforcement');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'cts role-based enforcement',
          reason: 'Активируйте аппаратное применение политик TrustSec SGACL на коммутаторе.',
          explanation: 'Переводит фильтрацию с громоздких IP ACL на матрицу ролевых тегов SGT.',
        };
      }
      const mappings = p.sgtMappings ?? [
        { prefix: '10.40.0.0/24', sgt: 10 },
        ...((p.minSgtMaps ?? 1) >= 2 ? [{ prefix: '10.50.0.0/24', sgt: 20 }] : []),
      ];
      const missingMap = mappings.find(({ prefix, sgt }) =>
        !sda?.sgtMaps.some((m) => m.sgt === sgt && (!p.sgtMappings || m.prefix === prefix))
      );
      if (missingMap) {
        const { prefix, sgt } = missingMap;
        const cmd = `cts role-based sgt-map ${prefix} sgt ${sgt}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Привяжите подсеть ${prefix} к тегу SGT ${sgt}.`,
          explanation: 'Привязка определяет группу безопасности для трафика этой подсети.',
        };
      }
      if (
        p.policyFromSgt !== undefined &&
        p.policyToSgt !== undefined &&
        !sda?.sgtPolicies.some((pol) =>
          pol.srcSgt === p.policyFromSgt && pol.dstSgt === p.policyToSgt &&
          (!p.policyAction || sda.sgacls?.[pol.sgacl] === p.policyAction)
        )
      ) {
        const cmd = `cts role-based permissions from ${p.policyFromSgt} to ${p.policyToSgt} DENY-IOT-TO-CORP`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте ячейку матрицы TrustSec: запретите доступ из SGT ${p.policyFromSgt} в SGT ${p.policyToSgt}.`,
          explanation: 'Реализует микросегментацию Zero-Trust вне зависимости от того, в каком VLAN или здании находится хост.',
        };
      }
      if (p.staticSgtIf && dev.interfaces[p.staticSgtIf]?.ctsSgtStatic !== (p.staticSgtId ?? 10)) {
        const sgt = p.staticSgtId ?? 10;
        const cmd = `policy static sgt ${sgt} trusted`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.staticSgtIf }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Назначьте статический доверенный тег SGT ${sgt} на порту ${p.staticSgtIf}.`,
          explanation: 'Классифицирует порт на входе в фабрику с поддержкой inline-тегирования TrustSec.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show cts role-based permissions', reason: 'TrustSec настроен.', explanation: 'Проверьте show cts role-based permissions.' };
    }

    case 'sdwan.control': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const sw = dev.sdWan;
      const sysIp = p.systemIp ?? '10.255.20.1';
      if (sw?.systemIp !== sysIp) {
        const nav = navigateToContext(dev, { mode: 'config-system' }, `Затем введите: system-ip ${sysIp}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `system-ip ${sysIp}`,
          reason: `Задайте уникальный идентификатор маршрутизатора cEdge (system-ip ${sysIp}).`,
          explanation: 'Работает как Router-ID для OMP и сертификатов DTLS между cEdge и vSmart/vManage.',
        };
      }
      const siteId = p.siteId ?? 101;
      if (sw?.siteId !== siteId) {
        const nav = navigateToContext(dev, { mode: 'config-system' }, `Затем введите: site-id ${siteId}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `site-id ${siteId}`,
          reason: `Присвойте площадке идентификатор Site-ID ${siteId} для предотвращения петель OMP.`,
          explanation: 'Узлы с одинаковым site-id не строят IPsec-туннели друг с другом внутри одного филиала.',
        };
      }
      if (!sw?.orgName) {
        const nav = navigateToContext(dev, { mode: 'config-system' }, 'Затем введите: organization-name NETOPS-ENT');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'organization-name NETOPS-ENT',
          reason: 'Укажите имя организации NETOPS-ENT для проверки сертификатов контроллеров SD-WAN.',
          explanation: 'Должно совпадать на vManage, vBond, vSmart и всех cEdge.',
        };
      }
      const vbond = p.vbond ?? '198.51.100.10';
      if (sw?.vbond !== vbond) {
        const nav = navigateToContext(dev, { mode: 'config-system' }, `Затем введите: vbond ${vbond}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `vbond ${vbond}`,
          reason: `Укажите адрес оркестратора vBond (${vbond}) для Zero-Touch Provisioning (ZTP).`,
          explanation: 'vBond аутентифицирует cEdge и выдаёт ему адреса контроллеров vSmart и vManage.',
        };
      }
      const slaName = p.slaClassName ?? 'VOICE-SLA';
      const sla = sw?.slaClasses[slaName];
      const { latency, jitter, loss } = p.slaThresholds ?? { latency: 100, jitter: 20, loss: 1 };
      if (!sla || (p.slaThresholds && (sla.latency !== latency || sla.jitter !== jitter || sla.loss !== loss))) {
        const cmd = `sla-class ${slaName} latency ${latency} jitter ${jitter} loss ${loss}`;
        const nav = navigateToContext(dev, { mode: 'config-sdwan' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Создайте SLA-класс «${slaName}» с порогами latency 100ms, jitter 20ms и loss 1%.`,
          explanation: 'Определяет критерии качества канала, измеряемые BFD-пробами поверх туннелей SD-WAN.',
        };
      }
      const prefColor = p.appRouteColor ?? 'mpls';
      if (!sw?.appRoutePolicies.some((a) =>
        a.preferredColor === prefColor && (!p.slaThresholds || a.slaClass === slaName)
      )) {
        const cmd = `app-route-policy CORP-AAR sla-class ${slaName} preferred-color ${prefColor} backup-color biz-internet`;
        const nav = navigateToContext(dev, { mode: 'config-sdwan' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Настройте политику Application-Aware Routing (AAR) с основным транспортом ${prefColor} и резервом biz-internet.`,
          explanation: 'Мгновенно переключает чувствительный трафик при деградации latency/jitter/loss на канале.',
        };
      }
      if (p.tunnelIfName && !dev.interfaces[p.tunnelIfName]?.sdwanColor) {
        const cmd = `tunnel-interface color ${prefColor}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.tunnelIfName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Пометьте WAN-интерфейс ${p.tunnelIfName} цветом транспорта ${prefColor}.`,
          explanation: 'Активирует построение управляемых IPsec/BFD-туннелей поверх данного WAN-линка.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show sdwan control connections', reason: 'SD-WAN настроен.', explanation: 'Проверьте show sdwan control connections.' };
    }

    case 'wan.crypto': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const g = dev.sdWan?.gdoiGroup;
      const gName = p.gdoiGroup ?? 'GETVPN-MPLS';
      if (!g || g.name !== gName || g.identityNumber === undefined) {
        const nav = navigateToContext(dev, { mode: 'config-gdoi', groupName: gName }, 'Затем введите: identity number 6501');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'identity number 6501',
          reason: `Задайте идентификатор группы GETVPN (6501) внутри ${gName}.`,
          explanation: 'Объединяет Group Members в единую MPLS-доменную группу с общими ключами KEK/TEK.',
        };
      }
      const ksIp = p.gdoiServerIp ?? '198.51.100.20';
      if (g.keyServerIp !== ksIp) {
        const nav = navigateToContext(dev, { mode: 'config-gdoi', groupName: gName }, `Затем введите: server address ipv4 ${ksIp}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `server address ipv4 ${ksIp}`,
          reason: `Укажите Key Server (${ksIp}) для получения групповых ключей шифрования GETVPN.`,
          explanation: 'Обеспечивает full-mesh IPsec поверх MPLS с сохранением исходного IP-заголовка и QoS.',
        };
      }
      if (p.cryptoMapIf && !dev.interfaces[p.cryptoMapIf]?.cryptoMap) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.cryptoMapIf }, 'Затем введите: crypto map GETVPN-MAP');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'crypto map GETVPN-MAP',
          reason: `Примените криптокарту GETVPN-MAP на MPLS-интерфейс ${p.cryptoMapIf}.`,
          explanation: 'Включает шифрование группового трафика на границе MPLS WAN.',
        };
      }
      if (p.macsecWanIf && !dev.interfaces[p.macsecWanIf]?.macsecNetworkLink) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.macsecWanIf }, 'Затем введите: macsec network-link');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'macsec network-link',
          reason: `Включите аппаратное шифрование MACsec WAN (802.1AE) на скоростном линке ${p.macsecWanIf}.`,
          explanation: 'Шифрует трафик на линейной скорости 10G/100G с минимальной субмикросекундной задержкой.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show crypto gdoi', reason: 'Шифрование WAN настроено.', explanation: 'Проверьте show crypto gdoi.' };
    }

    case 'netdevops.programmability': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const nd = dev.netDevOps;
      if (p.requireNetconf && !nd?.netconfYang) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: netconf-yang');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'netconf-yang',
          reason: 'Включите сервер NETCONF поверх SSH (TCP/830) для транзакционного управления по YANG-моделям.',
          explanation: 'Позволяет Ansible/Nornir применять конфиги атомарно с проверкой схемы и candidate datastore.',
        };
      }
      if (p.requireRestconf && !nd?.restconf) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: restconf');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'restconf',
          reason: 'Включите RESTCONF API (JSON/XML по HTTPS) для интеграции с NetBox и CI/CD-пайплайнами.',
          explanation: 'Открывает современный RESTful интерфейс к тем же YANG-моделям, что и NETCONF.',
        };
      }
      if (p.requireHttps && !nd?.httpSecureServer) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: ip http secure-server');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip http secure-server',
          reason: 'Запустите HTTPS-сервер — обязательный транспортный слой для RESTCONF.',
          explanation: 'Без ip http secure-server запросы RESTCONF по TCP/443 не обслуживаются.',
        };
      }
      if (p.subscriptionId !== undefined) {
        const subId = p.subscriptionId;
        const sub = nd?.telemetrySubscriptions[subId];
        if (!sub?.encoding) {
          const nav = navigateToContext(dev, { mode: 'config-mdt-subs', subId }, 'Затем введите: encoding encode-kvgpb');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'encoding encode-kvgpb',
            reason: 'Выберите компактное бинарное кодирование Key-Value GPB (Protobuf) для Streaming Telemetry.',
            explanation: 'В разы экономичнее и быстрее классического SNMP polling.',
          };
        }
        if (!sub.filterXpath) {
          const cmd = 'filter xpath /interfaces-ios-xe-oper:interfaces/interface/statistics';
          const nav = navigateToContext(dev, { mode: 'config-mdt-subs', subId }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: 'Укажите YANG XPath-фильтр счётчиков интерфейсов для потоковой выгрузки метрик.',
            explanation: 'Определяет точный узел операционной модели YANG, который отправляется коллектору.',
          };
        }
        if (!sub.stream) {
          const nav = navigateToContext(dev, { mode: 'config-mdt-subs', subId }, 'Затем введите: stream yang-push');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'stream yang-push',
            reason: 'Назначьте поток yang-push для периодической отправки метрик.',
            explanation: 'Активирует стандартный IETF YANG-Push механизм телеметрии.',
          };
        }
        if (!sub.periodCsec || (p.periodCsec !== undefined && sub.periodCsec !== p.periodCsec)) {
          const cmd = `update-policy periodic ${p.periodCsec ?? 500}`;
          const nav = navigateToContext(dev, { mode: 'config-mdt-subs', subId }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: 'Задайте интервал публикации метрик 500 сотых секунды (каждые 5 секунд).',
            explanation: 'Обеспечивает почти реальное время видимости пиков нагрузки без перегрузки CPU.',
          };
        }
        const recIp = p.receiverIp ?? '10.255.30.50';
        const recPort = p.receiverPort ?? 57500;
        if (sub.receiverIp !== recIp || (p.receiverPort !== undefined && sub.receiverPort !== recPort)) {
          const cmd = `receiver ip address ${recIp} ${recPort} protocol grpc-tcp`;
          const nav = navigateToContext(dev, { mode: 'config-mdt-subs', subId }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Направьте поток телеметрии на коллектор ${recIp}:57500 по протоколу gRPC.`,
            explanation: 'Завершает настройку Dial-Out Streaming Telemetry в стек Prometheus/Grafana/Telegraf.',
          };
        }
      }
      if (p.requireArchive) {
        if (!nd?.archivePath) {
          const nav = navigateToContext(dev, { mode: 'config-archive' }, 'Затем введите: path flash:iac-backup');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'path flash:iac-backup',
            reason: 'Укажите путь архивации конфигураций flash:iac-backup для автоматического отката (configure replace).',
            explanation: 'Ключевой элемент DR и безопасного CI/CD-деплоя в NetDevOps.',
          };
        }
        if (!nd?.archiveMax || (p.archiveMax !== undefined && nd.archiveMax !== p.archiveMax)) {
          const cmd = `maximum ${p.archiveMax ?? 10}`;
          const nav = navigateToContext(dev, { mode: 'config-archive' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: 'Задайте глубину хранения архива — 10 последних ревизий конфигурации.',
            explanation: 'Позволяет откатиться к любому из 10 последних проверенных состояний сети.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show telemetry ietf subscription all', reason: 'NetDevOps готов.', explanation: 'Проверьте show telemetry ietf subscription all.' };
    }

    case 'vrrp.group': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      if (p.trackObject !== undefined && !dev.haCore?.tracks[p.trackObject]) {
        const uplink = Object.keys(dev.interfaces).find((k) => k.startsWith('GigabitEthernet')) ?? 'GigabitEthernet0/0';
        const cmd = `track ${p.trackObject} interface ${uplink} line-protocol`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Создайте объект трекинга #${p.trackObject} для контроля состояния аплинка ${uplink}.`,
          explanation: 'Позволяет VRRP мгновенно снижать приоритет и отдавать роль Master резервному ядру при падении аплинка.',
        };
      }
      const v = dev.interfaces[p.ifName]?.vrrp?.[p.group];
      if (v?.vip !== p.vip) {
        const cmd = `vrrp ${p.group} ip ${p.vip}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте виртуальный IP-шлюз VRRP #${p.group} (${p.vip}) на ${p.ifName}.`,
          explanation: 'Создаёт единый отказоустойчивый шлюз по стандарту RFC 5798.',
        };
      }
      if (p.minPriority !== undefined && (v?.priority ?? 100) < p.minPriority) {
        const cmd = `vrrp ${p.group} priority ${p.minPriority}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Поднимите приоритет VRRP #${p.group} до ${p.minPriority}, чтобы этот узел ядра стал Master.`,
          explanation: 'Узел с наивысшим приоритетом берёт на себя обслуживание виртуального шлюза.',
        };
      }
      if (p.preempt && !v?.preempt) {
        const cmd = `vrrp ${p.group} preempt`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите preempt на VRRP #${p.group} для детерминированного возврата роли Master после восстановления.`,
          explanation: 'Предотвращает асимметричную маршрутизацию после плановых работ на ядре.',
        };
      }
      if (p.trackObject !== undefined && (
        v?.trackObject !== p.trackObject || (p.trackDecrement !== undefined && v.trackDecrement !== p.trackDecrement)
      )) {
        const cmd = `vrrp ${p.group} track ${p.trackObject} decrement ${p.trackDecrement ?? 40}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Привяжите трекер #${p.trackObject} к VRRP #${p.group} с понижением приоритета на 40 при обрыве аплинка.`,
          explanation: 'Обеспечивает бесшовное переключение шлюза без blackhole-трафика.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show vrrp brief', reason: 'VRRP настроен.', explanation: 'Проверьте show vrrp brief.' };
    }

    case 'ha.bfdNsf': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const timers = p.bfdTimers ?? { interval: 50, minRx: 50, multiplier: 3 };
      const bfd = p.bfdIfName ? dev.interfaces[p.bfdIfName]?.bfd : undefined;
      if (p.bfdIfName && (!bfd || (p.bfdTimers &&
        (bfd.interval !== timers.interval || bfd.minRx !== timers.minRx || bfd.multiplier !== timers.multiplier)
      ))) {
        const cmd = `bfd interval ${timers.interval} min_rx ${timers.minRx} multiplier ${timers.multiplier}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.bfdIfName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите субсекундный детектор отказов BFD (50 мс × 3 = 150 мс) на аплинке ${p.bfdIfName}.`,
          explanation: 'Настраивает локальные интервалы BFD и число пропусков для обнаружения отказа.',
        };
      }
      const ospfPid = dev.ospf?.processId ?? 1;
      if (p.requireOspfBfd && !dev.ospf?.bfdAllInterfaces) {
        const nav = navigateToContext(dev, { mode: 'config-router', processId: ospfPid }, 'Затем введите: bfd all-interfaces');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'bfd all-interfaces',
          reason: 'Свяжите процесс OSPF с сессиями BFD на всех активных интерфейсах.',
          explanation: 'Позволяет OSPF мгновенно пересчитывать SPF при срабатывании BFD.',
        };
      }
      if (p.requireOspfNsf && !dev.ospf?.nsfCisco) {
        const nav = navigateToContext(dev, { mode: 'config-router', processId: ospfPid }, 'Затем введите: nsf cisco');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'nsf cisco',
          reason: 'Включите Non-Stop Forwarding (Graceful Restart) в OSPF для переключения супервизоров без флапа соседств.',
          explanation: 'Data-plane продолжает пересылать пакеты по CEF-таблице во время перезапуска Control-plane.',
        };
      }
      if (p.requireSso && !dev.haCore?.redundancySso) {
        const nav = navigateToContext(dev, { mode: 'config-red' }, 'Затем введите: mode sso');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'mode sso',
          reason: 'Активируйте Stateful Switchover (SSO) для синхронизации состояния между активным и резервным супервизорами.',
          explanation: 'Ключевой механизм zero-downtime ядра в паре с OSPF NSF.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show bfd neighbors', reason: 'HA настроен.', explanation: 'Проверьте show bfd neighbors.' };
    }

    case 'sp.mplsSr': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      if (p.vrfRtName) {
        const vrf = dev.vrfs?.[p.vrfRtName];
        const rt = p.vrfRouteTarget ?? vrf?.rd ?? '65000:101';
        const extraExport = p.vrfRouteTarget && vrf?.routeTargetExport?.find((target) => target !== rt);
        if (extraExport || !vrf?.routeTargetExport?.length) {
          const cmd = extraExport ? `no route-target export ${extraExport}` : `route-target export ${rt}`;
          const nav = navigateToContext(dev, { mode: 'config-vrf-af', vrfName: p.vrfRtName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Настройте экспорт Route-Target ${rt} для VRF ${p.vrfRtName} в MP-BGP VPNv4.`,
            explanation: 'Помечает клиентские маршруты расширенным community для доставки на удалённые PE.',
          };
        }
        const extraImport = p.vrfRouteTarget && vrf?.routeTargetImport?.find((target) => target !== rt);
        if (extraImport || !vrf?.routeTargetImport?.length) {
          const cmd = extraImport ? `no route-target import ${extraImport}` : `route-target import ${rt}`;
          const nav = navigateToContext(dev, { mode: 'config-vrf-af', vrfName: p.vrfRtName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Настройте импорт Route-Target ${rt} в таблицу маршрутизации VRF ${p.vrfRtName}.`,
            explanation: 'Импортирует маршруты того же клиента с удалённых площадок MPLS L3VPN.',
          };
        }
      }
      const sp = dev.spCore;
      if (!sp?.mplsIp) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: mpls ip');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'mpls ip',
          reason: 'Включите глобальную коммутацию по меткам MPLS (Label Switching).',
          explanation: 'Активирует протокол LDP и таблицу меток LFIB.',
        };
      }
      if (p.ldpRouterIdIf && sp.ldpRouterIdIf?.toLowerCase() !== p.ldpRouterIdIf.toLowerCase()) {
        const cmd = `mpls ldp router-id ${p.ldpRouterIdIf} force`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Зафиксируйте LDP Router-ID на отказоустойчивом интерфейсе ${p.ldpRouterIdIf}.`,
          explanation: 'Гарантирует стабильность TCP-сессий LDP при переключениях физических линков.',
        };
      }
      if (p.mplsIfName && !dev.interfaces[p.mplsIfName]?.mplsIp) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.mplsIfName }, 'Затем введите: mpls ip');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'mpls ip',
          reason: `Включите MPLS-инкапсуляцию и обмен метками на магистральном линке ${p.mplsIfName}.`,
          explanation: 'Формирует LDP-соседство с провайдерским ядром.',
        };
      }
      if (p.srgb
        ? sp.srMpls?.srgbMin !== p.srgb.min || sp.srMpls.srgbMax !== p.srgb.max
        : p.requireSrgb && !sp.srMpls?.srgbMin) {
        const cmd = `global-block ${p.srgb?.min ?? 16000} ${p.srgb?.max ?? 23999}`;
        const nav = navigateToContext(dev, { mode: 'config-srmpls' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: 'Задайте единый диапазон глобальных меток Segment Routing (SRGB 16000–23999).',
          explanation: 'Обеспечивает детерминированные метки Node-SID по всему провайдерскому домену.',
        };
      }
      if (p.prefixSid
        ? !sp.srMpls?.prefixSids.some(({ prefix, index }) => prefix === p.prefixSid?.prefix && index === p.prefixSid.index)
        : p.requirePrefixSid && !sp.srMpls?.prefixSids.length) {
        const loIp = dev.interfaces['Loopback0']?.ipv4?.address ?? '10.255.0.1';
        const cmd = `prefix-sid ${p.prefixSid?.prefix ?? loIp + '/32'} index ${p.prefixSid?.index ?? 1}`;
        const nav = navigateToContext(dev, { mode: 'config-srmpls' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Назначьте глобальный Node-SID index 1 для префикса ${loIp}/32 (метка 16001).`,
          explanation: 'Позволяет строить TI-LFA и трафик-инжиниринг без RSVP-TE/LDP state в ядре.',
        };
      }
      if (p.requireVpnv4Af) {
        const asn = dev.bgp?.asn ?? 65000;
        const peerIp = dev.bgp?.neighbors[0]?.ip ?? '10.255.0.2';
        if (!dev.bgp?.vpnv4Af?.activatedNeighbors.includes(peerIp)) {
          const nav = navigateToContext(dev, { mode: 'config-bgp-vpnv4', asn }, `Затем введите: neighbor ${peerIp} activate`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `neighbor ${peerIp} activate`,
            reason: `Активируйте соседа ${peerIp} в семействе MP-BGP VPNv4.`,
            explanation: 'Запускает обмен 96-битными префиксами VPNv4 (RD + IPv4 + VPN Label).',
          };
        }
        if (!dev.bgp?.vpnv4Af?.sendCommunityExtended) {
          const nav = navigateToContext(dev, { mode: 'config-bgp-vpnv4', asn }, 'Затем введите: send-community extended');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'send-community extended',
            reason: 'Включите передачу Extended Communities (Route-Targets) по VPNv4.',
            explanation: 'Без extended communities удалённые PE не смогут сопоставить маршруты с клиентскими VRF.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show bgp vpnv4 unicast all summary', reason: 'MPLS/SR готов.', explanation: 'Проверьте show bgp vpnv4 unicast all summary.' };
    }

    case 'ipv6.ospfv3': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const v6 = dev.ipv6Policy;
      if (p.requireUnicastRouting && !v6?.unicastRouting) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: ipv6 unicast-routing');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ipv6 unicast-routing',
          reason: 'Включите маршрутизацию IPv6 на устройстве (Dual-Stack).',
          explanation: 'По умолчанию маршрутизаторы Cisco не пересылают пакеты IPv6 между интерфейсами.',
        };
      }
      if (p.processId !== undefined && (v6?.ospfv3?.processId !== p.processId || (p.routerId && v6?.ospfv3?.routerId !== p.routerId))) {
        const rid = p.routerId ?? '1.1.1.1';
        const nav = navigateToContext(dev, { mode: 'config-rtr-v6', processId: p.processId }, `Затем введите: router-id ${rid}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `router-id ${rid}`,
          reason: `Задайте 32-битный Router-ID (${rid}) для процесса OSPFv3 #${p.processId}.`,
          explanation: 'OSPFv3 всегда требует 32-битный идентификатор маршрутизатора в формате IPv4.',
        };
      }
      if (p.ifName) {
        const iface = dev.interfaces[p.ifName];
        const targetAddr = p.ipv6Address ?? '2001:db8:10::1/64';
        if (iface?.ipv6Address?.toLowerCase() !== targetAddr.toLowerCase()) {
          const cmd = `ipv6 address ${targetAddr}`;
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Назначьте глобальный IPv6-адрес ${targetAddr} на интерфейсе ${p.ifName}.`,
            explanation: 'Активирует Dual-Stack IPv6 на данном интерфейсе.',
          };
        }
        if (p.area !== undefined && iface?.ipv6OspfArea?.area !== p.area) {
          const pid = p.processId ?? v6?.ospfv3?.processId ?? 1;
          const cmd = `ipv6 ospf ${pid} area ${p.area}`;
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.ifName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Включите OSPFv3 (process ${pid}, area ${p.area}) непосредственно на интерфейсе ${p.ifName}.`,
            explanation: 'В OSPFv3 интерфейсы включаются в процесс напрямую, а не командой network.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show ipv6 interface brief', reason: 'IPv6 настроен.', explanation: 'Проверьте show ipv6 interface brief.' };
    }

    case 'bgp.routePolicy': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const v6 = dev.ipv6Policy;
      const plName = p.prefixListName ?? 'EDGE-OUT';
      const entries = v6?.prefixLists[plName] ?? [];
      const defaultPrefix = p.permittedPrefix ?? (plName === 'PROD-NET' ? '10.200.0.0/24' : '10.10.0.0/16');
      const expectedEntry = entries.find((entry) => entry.prefix === defaultPrefix);
      const extraPermit = p.permittedPrefix && entries.find((entry) => entry.action === 'permit' && entry.prefix !== defaultPrefix);
      if (p.prefixListName && (p.permittedPrefix ? expectedEntry?.action !== 'permit' || extraPermit : !entries.length)) {
        const cmd = extraPermit
          ? `no ip prefix-list ${plName} seq ${extraPermit.seq}`
          : `ip prefix-list ${plName} seq ${expectedEntry?.seq ?? 10} permit ${defaultPrefix}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Создайте префикс-лист «${plName}» для точного отбора корпоративных маршрутов (${defaultPrefix}).`,
          explanation: 'Prefix-List работает быстрее ACL и позволяет точно фильтровать длину маски в BGP.',
        };
      }
      const rmName = p.routeMapName ?? 'ISP-PRIMARY';
      const clauses = v6?.routeMaps[rmName] ?? [];
      const clause10 = clauses.find((c) => c.seq === 10);
      const conflictingClause = p.permittedPrefix && clauses.find((clause) => clause.seq !== 10 || clause.action === 'deny');
      if (conflictingClause) {
        const cmd = `no route-map ${rmName} ${conflictingClause.action} ${conflictingClause.seq}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: 'Удалите секцию, которая меняет действие входящей политики.',
          explanation: 'BGP принимает совпавший префикс через секцию permit.',
        };
      }
      if (p.prefixListName && clause10?.matchPrefixList !== plName) {
        const cmd = `match ip address prefix-list ${plName}`;
        const nav = navigateToContext(dev, { mode: 'config-route-map', name: rmName, seq: 10 }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Привяжите prefix-list «${plName}» как критерий отбора внутри route-map ${rmName}.`,
          explanation: 'Определяет, к каким именно маршрутам будет применяться политика Local-Preference.',
        };
      }
      const targetLp = p.minLocalPref ?? 200;
      if ((clause10?.setLocalPref ?? 0) < targetLp) {
        const cmd = `set local-preference ${targetLp}`;
        const nav = navigateToContext(dev, { mode: 'config-route-map', name: rmName, seq: 10 }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Установите BGP Local-Preference ${targetLp} (выше стандартного 100), чтобы сделать этого провайдера основным для исхода.`,
          explanation: 'Local-Preference распространяется по всей вашей AS (iBGP) и управляет выбором точки выхода.',
        };
      }
      if (p.neighborIp) {
        const asn = dev.bgp?.asn ?? 65010;
        const dir = p.direction ?? 'in';
        const nbr = dev.bgp?.neighbors.find((n) => n.ip === p.neighborIp);
        const applied = dir === 'out' ? nbr?.routeMapOut : nbr?.routeMapIn;
        if (applied !== rmName) {
          const cmd = `neighbor ${p.neighborIp} route-map ${rmName} ${dir}`;
          const nav = navigateToContext(dev, { mode: 'config-bgp', asn }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Примените route-map ${rmName} к BGP-соседу ${p.neighborIp} в направлении ${dir}.`,
            explanation: 'Активирует политику Traffic Engineering на живой eBGP-сессии.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show route-map', reason: 'BGP Route-Policy готова.', explanation: 'Проверьте show route-map.' };
    }

    case 'nat.ipsec': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      if (p.natAclId !== undefined && !(dev.acls?.[p.natAclId]?.length)) {
        const cmd = `access-list ${p.natAclId} permit 10.10.0.0 0.0.0.255`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Определите внутреннюю подсеть для трансляции NAT/PAT в стандартном ACL ${p.natAclId}.`,
          explanation: 'Указывает, какие внутренние адреса подлежат трансляции PAT Overload.',
        };
      }
      if (p.natInsideIf && dev.interfaces[p.natInsideIf]?.natRole !== 'inside') {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.natInsideIf }, 'Затем введите: ip nat inside');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip nat inside',
          reason: `Пометьте LAN-интерфейс ${p.natInsideIf} как внутреннюю зону NAT.`,
          explanation: 'Определяет границу частного адресного пространства.',
        };
      }
      if (p.natOutsideIf && dev.interfaces[p.natOutsideIf]?.natRole !== 'outside') {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.natOutsideIf }, 'Затем введите: ip nat outside');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip nat outside',
          reason: `Пометьте WAN-интерфейс ${p.natOutsideIf} как внешнюю зону NAT.`,
          explanation: 'Определяет интерфейс выхода в Интернет для трансляции адресов.',
        };
      }
      if (
        p.natAclId !== undefined &&
        p.natOutsideIf &&
        (dev.natVpn?.natOverload?.aclId !== p.natAclId || dev.natVpn?.natOverload?.outIf !== p.natOutsideIf)
      ) {
        const cmd = `ip nat inside source list ${p.natAclId} interface ${p.natOutsideIf} overload`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите динамический PAT (NAT Overload) через интерфейс ${p.natOutsideIf}.`,
          explanation: 'Позволяет всей локальной сети выходить в Интернет через один внешний IP-адрес.',
        };
      }
      if (p.ikev2Proposal) {
        const prop = dev.natVpn?.ikev2Proposals[p.ikev2Proposal];
        if (!prop?.encryption) {
          const nav = navigateToContext(dev, { mode: 'config-ikev2-prop', name: p.ikev2Proposal }, 'Затем введите: encryption aes-cbc-256');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'encryption aes-cbc-256',
            reason: 'Задайте алгоритм шифрования AES-256 для канала управления IKEv2.',
            explanation: 'Обеспечивает криптографическую стойкость Phase 1 SA.',
          };
        }
        if (!prop?.integrity) {
          const nav = navigateToContext(dev, { mode: 'config-ikev2-prop', name: p.ikev2Proposal }, 'Затем введите: integrity sha256');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'integrity sha256',
            reason: 'Задайте алгоритм контроля целостности SHA-256.',
            explanation: 'Защищает пакеты IKEv2 от подмены и модификации.',
          };
        }
        if (!prop?.group) {
          const nav = navigateToContext(dev, { mode: 'config-ikev2-prop', name: p.ikev2Proposal }, 'Затем введите: group 14');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'group 14',
            reason: 'Укажите группу Диффи–Хеллмана DH Group 14 (2048-bit MODP).',
            explanation: 'Обеспечивает безопасный обмен ключами с Perfect Forward Secrecy.',
          };
        }
      }
      if (p.ikev2Policy) {
        const targetProp = p.ikev2Proposal ?? 'CORP-PROP';
        if (dev.natVpn?.ikev2Policies[p.ikev2Policy]?.proposal !== targetProp) {
          const cmd = `proposal ${targetProp}`;
          const nav = navigateToContext(dev, { mode: 'config-ikev2-pol', name: p.ikev2Policy }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Привяжите предложение ${targetProp} к политике IKEv2 ${p.ikev2Policy}.`,
            explanation: 'Активирует настроенный набор шифров в политике согласования IKEv2.',
          };
        }
      }
      if (p.transformSet && !dev.natVpn?.transformSets[p.transformSet]) {
        const cmd = `crypto ipsec transform-set ${p.transformSet} esp-aes 256 esp-sha256-hmac`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Создайте transform-set Phase 2 «${p.transformSet}» (ESP AES-256 + SHA256-HMAC).`,
          explanation: 'Определяет шифрование пользовательского трафика внутри IPsec-туннеля.',
        };
      }
      if (p.ipsecProfile) {
        const targetTs = p.transformSet ?? 'CORP-TS';
        if (dev.natVpn?.ipsecProfiles[p.ipsecProfile]?.transformSet !== targetTs) {
          const cmd = `set transform-set ${targetTs}`;
          const nav = navigateToContext(dev, { mode: 'config-crypto-prof', name: p.ipsecProfile }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Привяжите transform-set ${targetTs} внутри IPsec-профиля ${p.ipsecProfile}.`,
            explanation: 'Позволяет наложить IPsec-защиту напрямую на виртуальный интерфейс Tunnel0 (VTI).',
          };
        }
      }
      if (p.tunnelIf) {
        const tun = dev.interfaces[p.tunnelIf];
        if (!tun?.ipv4) {
          const cmd = 'ip address 172.16.255.1 255.255.255.252';
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.tunnelIf }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Назначьте транспортный IP-адрес на интерфейс ${p.tunnelIf}.`,
            explanation: 'Через этот /30-адрес будет ходить маршрутизируемый корпоративный трафик.',
          };
        }
        if (!tun.tunnel?.source) {
          const srcIf = p.natOutsideIf ?? 'GigabitEthernet0/0';
          const cmd = `tunnel source ${srcIf}`;
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.tunnelIf }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Укажите внешний WAN-интерфейс ${srcIf} в качестве источника туннеля.`,
            explanation: 'Задаёт внешний IP-адрес для инкапсулированных ESP-пакетов.',
          };
        }
        const dstIp = p.tunnelDst ?? '198.51.100.2';
        if (tun.tunnel?.destination !== dstIp) {
          const cmd = `tunnel destination ${dstIp}`;
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.tunnelIf }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Задайте внешний IP-адрес удалённого VPN-шлюза HQ (${dstIp}).`,
            explanation: 'Определяет конечную точку туннеля IPsec.',
          };
        }
        const prof = p.ipsecProfile ?? 'CORP-PROF';
        if (tun.tunnel?.ipsecProfile !== prof) {
          const cmd = `tunnel protection ipsec profile ${prof}`;
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.tunnelIf }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Активируйте криптографическую защиту профиля ${prof} на ${p.tunnelIf}.`,
            explanation: 'Шифрует весь трафик туннеля и поднимает IKEv2/IPsec SA.',
          };
        }
        if (!tun.adminUp) {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.tunnelIf }, 'Затем введите: no shutdown');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'no shutdown',
            reason: `Поднимите туннельный интерфейс ${p.tunnelIf}.`,
            explanation: 'Переводит VTI-интерфейс в рабочее состояние up/up.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show crypto ikev2 sa', reason: 'NAT/PAT и IPsec готовы.', explanation: 'Проверьте show crypto ikev2 sa.' };
    }

    case 'sec.fhsCopp': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const se = dev.secEdge;
      if (p.requireDhcpSnooping && !se?.dhcpSnooping) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: ip dhcp snooping');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip dhcp snooping',
          reason: 'Включите глобальный механизм DHCP Snooping на коммутаторе.',
          explanation: 'Блокирует нелегитимные (rogue) DHCP-серверы на недоверенных портах и строит таблицу привязок.',
        };
      }
      if (p.snoopingVlans?.length && !p.snoopingVlans.every((v) => se?.dhcpSnoopingVlans?.includes(v))) {
        const cmd = `ip dhcp snooping vlan ${p.snoopingVlans.join(',')}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Активируйте DHCP Snooping в пользовательских VLAN (${p.snoopingVlans.join(',')}).`,
          explanation: 'Начинает фильтрацию DHCP-ответов и сбор таблицы snooping binding в указанных VLAN.',
        };
      }
      if (p.daiVlans?.length && !p.daiVlans.every((v) => se?.daiVlans?.includes(v))) {
        const cmd = `ip arp inspection vlan ${p.daiVlans.join(',')}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите Dynamic ARP Inspection (DAI) для защиты от ARP-спуфинга в VLAN ${p.daiVlans.join(',')}.`,
          explanation: 'Сверяет каждый ARP-пакет с доверенной таблицей DHCP Snooping.',
        };
      }
      if (p.trustIf) {
        const tif = dev.interfaces[p.trustIf];
        if (!tif?.dhcpSnoopingTrust) {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.trustIf }, 'Затем введите: ip dhcp snooping trust');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'ip dhcp snooping trust',
            reason: `Назначьте аплинк ${p.trustIf} доверенным для DHCP Snooping.`,
            explanation: 'Разрешает прохождение DHCP Offer/Ack от корпоративного сервера через магистральный порт.',
          };
        }
        if (!tif?.arpInspectionTrust) {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.trustIf }, 'Затем введите: ip arp inspection trust');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'ip arp inspection trust',
            reason: `Откройте доверие DAI на аплинке ${p.trustIf}.`,
            explanation: 'Исключает ложную блокировку транзитных ARP-ответов со стороны ядра сети.',
          };
        }
      }
      if (p.accessIf) {
        const aif = dev.interfaces[p.accessIf];
        if (p.maxRateLimit !== undefined && (aif?.dhcpSnoopingLimitRate === undefined || aif.dhcpSnoopingLimitRate > p.maxRateLimit)) {
          const cmd = `ip dhcp snooping limit rate ${p.maxRateLimit}`;
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.accessIf }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Ограничьте частоту DHCP-запросов на порту доступа ${p.accessIf} (${p.maxRateLimit} pps).`,
            explanation: 'Защищает от атак DHCP Starvation (исчерпания пула адресов).',
          };
        }
        if (p.requireIpsg && !aif?.ipVerifySource) {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.accessIf }, 'Затем введите: ip verify source');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'ip verify source',
            reason: `Активируйте IP Source Guard (IPSG) на порту ${p.accessIf}.`,
            explanation: 'Аппаратно запрещает хосту отправлять пакеты с поддельным (spoofed) IP-адресом.',
          };
        }
      }
      if (p.coppPolicy && se?.coppInputPolicy !== p.coppPolicy) {
        const cmd = `service-policy input ${p.coppPolicy}`;
        const nav = navigateToContext(dev, { mode: 'config-cp' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Привяжите политику Control Plane Policing (${p.coppPolicy}) к управляющей плоскости.`,
          explanation: 'Защищает CPU коммутатора от перегрузки и DoS-флуда при сохранении приоритета протоколов маршрутизации.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show ip dhcp snooping', reason: 'FHS и CoPP готовы.', explanation: 'Проверьте show ip dhcp snooping.' };
    }

    case 'sec.zbfwUrpf': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const se = dev.secEdge;
      if (p.zones?.length) {
        for (const z of p.zones) {
          if (!se?.zones.includes(z)) {
            const cmd = `zone security ${z}`;
            const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
            if (nav) return nav;
            return {
              targetDeviceId: dev.id,
              nextCommand: cmd,
              reason: `Создайте зону безопасности ZBFW «${z}».`,
              explanation: 'Логически изолирует интерфейсы с одинаковым уровнем доверия.',
            };
          }
        }
      }
      if (p.inspectPolicy) {
        const cmapName = p.inspectClass ?? 'IN-TO-OUT-CMAP';
        const cm = se?.inspectClassMaps[cmapName];
        const protocol = p.inspectProtocols
          ? p.inspectProtocols.find((item) => !cm?.protocols.includes(item))
          : cm?.protocols.length ? undefined : 'tcp';
        if (protocol) {
          const cmd = `match protocol ${protocol}`;
          const nav = navigateToContext(dev, { mode: 'config-cmap-inspect', name: cmapName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Опишите протоколы для Stateful-инспекции внутри class-map ${cmapName} (TCP/UDP/ICMP).`,
            explanation: 'Определяет трафик, для которого ZBFW будет динамически открывать обратный возврат.',
          };
        }
        const pm = se?.inspectPolicyMaps[p.inspectPolicy];
        const hasInspect = p.inspectClass
          ? pm?.classes[p.inspectClass]?.action === 'inspect'
          : pm && Object.values(pm.classes).some((c) => c.action === 'inspect');
        if (!hasInspect) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-pmap-inspect-c', policyMapName: p.inspectPolicy, className: cmapName },
            'Затем введите: inspect'
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'inspect',
            reason: `Назначьте действие inspect для класса ${cmapName} в политике ${p.inspectPolicy}.`,
            explanation: 'Включает отслеживание состояния сессий (Stateful Inspection) для исходящего трафика.',
          };
        }
      }
      if (p.zonePairName) {
        const src = p.srcZone ?? 'INSIDE';
        const dst = p.dstZone ?? 'OUTSIDE';
        const pol = p.inspectPolicy ?? 'IN-TO-OUT-PMAP';
        const zp = se?.zonePairs[p.zonePairName];
        if (!zp || zp.servicePolicy !== pol || (p.inspectClass && (zp.src !== src || zp.dst !== dst))) {
          const cmd = `service-policy type inspect ${pol}`;
          const nav = navigateToContext(
            dev,
            { mode: 'config-sec-zone-pair', name: p.zonePairName, src, dst },
            `Затем введите: ${cmd}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Привяжите политику инспекции ${pol} к паре зон ${src} → ${dst}.`,
            explanation: 'Активирует межсетевое экранирование между внутренней и внешней зонами.',
          };
        }
      }
      if (p.memberMap) {
        for (const [ifName, zone] of Object.entries(p.memberMap)) {
          if (dev.interfaces[ifName]?.zoneMember !== zone) {
            const cmd = `zone-member security ${zone}`;
            const nav = navigateToContext(dev, { mode: 'config-if', ifName }, `Затем введите: ${cmd}`);
            if (nav) return nav;
            return {
              targetDeviceId: dev.id,
              nextCommand: cmd,
              reason: `Включите интерфейс ${ifName} в зону безопасности ${zone}.`,
              explanation: 'Помещает интерфейс под управление правил Zone-Based Firewall.',
            };
          }
        }
      }
      if (p.urpfIf && dev.interfaces[p.urpfIf]?.urpfMode !== 'rx') {
        const cmd = 'ip verify unicast source reachable-via rx';
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.urpfIf }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите строгий Strict uRPF на внешнем интерфейсе ${p.urpfIf}.`,
          explanation: 'Мгновенно отбрасывает входящие пакеты с поддельным исходным IP (IP Spoofing), если обратный маршрут не ведёт через этот интерфейс.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show zone-pair security', reason: 'ZBFW и uRPF готовы.', explanation: 'Проверьте show zone-pair security.' };
    }

    case 'soc.observability': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const obs = dev.observability;
      if (p.ntpServer && !obs?.ntpServers.some((s) =>
        s.ip === p.ntpServer && (p.ntpPrefer === undefined || Boolean(s.prefer) === p.ntpPrefer)
      )) {
        const cmd = `ntp server ${p.ntpServer} prefer`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Настройте первичный NTP-сервер ${p.ntpServer} для точной корреляции логов в SIEM.`,
          explanation: 'Синхронизирует системные часы устройства с эталонным сервером времени.',
        };
      }
      if (p.syslogHost && !obs?.syslogHosts.includes(p.syslogHost)) {
        const cmd = `logging host ${p.syslogHost}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Направьте отправку системных событий Syslog на SIEM-коллектор ${p.syslogHost}.`,
          explanation: 'Обеспечивает централизованный аудит всех инцидентов безопасности и изменений конфигурации.',
        };
      }
      if (p.syslogTrap && obs?.syslogTrap !== p.syslogTrap) {
        const cmd = `logging trap ${p.syslogTrap}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Установите уровень детализации Syslog (${p.syslogTrap}).`,
          explanation: 'Гарантирует отправку всех важных событий безопасности и состояния интерфейсов в SIEM.',
        };
      }
      if (p.syslogSourceIf && obs?.syslogSourceIf?.toLowerCase() !== p.syslogSourceIf.toLowerCase()) {
        const cmd = `logging source-interface ${p.syslogSourceIf}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Выберите ${p.syslogSourceIf} источником Syslog.`,
          explanation: 'Использует IP-адрес этого интерфейса как адрес источника сообщений.',
        };
      }
      if (p.snmpGroup && obs?.snmpGroups[p.snmpGroup]?.level !== 'priv') {
        const cmd = `snmp-server group ${p.snmpGroup} v3 priv`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Создайте защищённую группу SNMPv3 AuthPriv «${p.snmpGroup}».`,
          explanation: 'Требует обязательной аутентификации и шифрования каждого SNMP-запроса.',
        };
      }
      if (p.snmpUser && !obs?.snmpUsers[p.snmpUser]) {
        const grp = p.snmpGroup ?? 'NOC-RO';
        const cmd = `snmp-server user ${p.snmpUser} ${grp} v3 auth sha NetOpsAuth2026 priv aes 128 NetOpsPriv2026`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Создайте пользователя SNMPv3 «${p.snmpUser}» с SHA и AES-128 в группе ${grp}.`,
          explanation: 'Полностью заменяет небезопасные строки community (SNMPv1/v2c).',
        };
      }
      if (p.flowExporter) {
        const exp = obs?.flowExporters[p.flowExporter];
        if (!exp?.destination || (p.flowCollectorIp !== undefined && exp.destination !== p.flowCollectorIp)) {
          const cmd = `destination ${p.flowCollectorIp ?? '10.10.0.30'}`;
          const nav = navigateToContext(dev, { mode: 'config-flow-exp', name: p.flowExporter }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Укажите IP-адрес NetFlow-коллектора SOC внутри экспортёра ${p.flowExporter}.`,
            explanation: 'Направляет записи о сетевых потоках в систему анализа аномалий.',
          };
        }
        if (!exp?.udpPort || (p.flowCollectorPort !== undefined && exp.udpPort !== p.flowCollectorPort)) {
          const cmd = `transport udp ${p.flowCollectorPort ?? 2055}`;
          const nav = navigateToContext(dev, { mode: 'config-flow-exp', name: p.flowExporter }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: 'Задайте стандартный порт экспорта NetFlow (UDP 2055).',
            explanation: 'Указывает транспортный порт приёма телеметрии на коллекторе.',
          };
        }
      }
      if (p.flowMonitor) {
        const mon = obs?.flowMonitors[p.flowMonitor];
        const expName = p.flowExporter ?? 'SOC-EXP';
        if (mon?.exporter !== expName) {
          const cmd = `exporter ${expName}`;
          const nav = navigateToContext(dev, { mode: 'config-flow-mon', name: p.flowMonitor }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Привяжите экспортёр ${expName} к монитору потоков ${p.flowMonitor}.`,
            explanation: 'Соединяет кэш сбора потоков с удалённым коллектором.',
          };
        }
        if (!mon?.record || (p.flowRecord && mon.record !== p.flowRecord)) {
          const cmd = `record ${p.flowRecord ?? 'netflow ipv4 original-input'}`;
          const nav = navigateToContext(dev, { mode: 'config-flow-mon', name: p.flowMonitor }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: 'Выберите шаблон записи потоков (netflow ipv4 original-input).',
            explanation: 'Фиксирует 5-tuple, интерфейсы, объём байт и пакеты для каждого IPv4-потока.',
          };
        }
      }
      if (p.flowIf && p.flowMonitor && dev.interfaces[p.flowIf]?.flowMonitorIn !== p.flowMonitor) {
        const cmd = `ip flow monitor ${p.flowMonitor} input`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.flowIf }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Активируйте сбор Flexible NetFlow (${p.flowMonitor}) на входящем трафике ${p.flowIf}.`,
          explanation: 'Запускает реальный экспорт метаданных сетевых сессий в SOC.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show flow monitor', reason: 'SOC Observability готов.', explanation: 'Проверьте show flow monitor.' };
    }

    case 'ops.liveLogs': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const rt = dev.syslogRuntime;
      if (p.requireTerminalMonitor && !rt?.terminalMonitor) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Затем введите: terminal monitor');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'terminal monitor',
          reason: 'Включите вывод системных логов в реальном времени прямо в текущую консоль.',
          explanation: 'Как на реальном Cisco по SSH/VTY: без terminal monitor логи копятся только в буфере.',
        };
      }
      if (p.requireShowLogging && !rt?.inspectedLogging) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Затем введите: show logging');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'show logging',
          reason: 'Прочитайте буфер системных событий, чтобы увидеть все аварийные мнемоники (%FACILITY-SEV-MNEMONIC).',
          explanation: 'Показывает накопленные ошибки, предупреждения и статус мониторинга.',
        };
      }
      if (p.requireDebugCleared && (rt?.activeDebugs.length ?? 0) > 0) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Затем введите: undebug all');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'undebug all',
          alternativeCommand: 'u all',
          reason: 'Отключите активную отладку debug, чтобы не нагружать CPU маршрутизатора в продакшене.',
          explanation: 'Золотое правило сетевого инженера после диагностики — всегда закрывать debug командой u all.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show logging', reason: 'Диагностика по логам выполнена.', explanation: 'Проверьте буфер show logging.' };
    }

    case 'oobm.mgmt': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const vrf = dev.vrfs?.[p.vrfName];
      if (!vrf?.rd || (p.rd && vrf.rd !== p.rd)) {
        const cmd = `rd ${p.rd ?? '65000:999'}`;
        const nav = navigateToContext(dev, { mode: 'config-vrf', vrfName: p.vrfName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте Route Distinguisher для изолированного VRF управления ${p.vrfName}.`,
          explanation: 'Изолирует маршрутизацию OOBM от продуктивных таблиц.',
        };
      }
      if (!vrf.ipv4Af) {
        const nav = navigateToContext(dev, { mode: 'config-vrf', vrfName: p.vrfName }, 'Затем введите: address-family ipv4');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'address-family ipv4',
          reason: `Активируйте IPv4 Address-Family внутри VRF ${p.vrfName}.`,
          explanation: 'Без address-family ipv4 интерфейс нельзя перевести в этот VRF.',
        };
      }
      const iface = dev.interfaces[p.mgmtIf];
      if (iface?.vrfForwarding !== p.vrfName) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.mgmtIf }, `Затем введите: vrf forwarding ${p.vrfName}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `vrf forwarding ${p.vrfName}`,
          reason: `Переведите выделенный порт ${p.mgmtIf} в VRF ${p.vrfName}.`,
          explanation: 'Обязательно делается ДО назначения IP-адреса.',
        };
      }
      if (!iface?.ipv4?.address || (p.mgmtIp && iface.ipv4.address !== p.mgmtIp) ||
        (p.mgmtPrefix !== undefined && iface.ipv4.prefix !== p.mgmtPrefix)) {
        const cmd = `ip address ${p.mgmtIp ?? '10.254.0.10'} ${prefixToMask(p.mgmtPrefix ?? 24)}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.mgmtIf }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Назначьте OOBM IP-адрес на порт ${p.mgmtIf}.`,
          explanation: 'Задаёт адрес управления в выделенной подсети OOBM.',
        };
      }
      if (!iface?.adminUp) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.mgmtIf }, 'Затем введите: no shutdown');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          alternativeCommand: 'no shut',
          reason: `Поднимите порт управления ${p.mgmtIf}.`,
          explanation: 'Переводит порт OOBM в рабочее состояние UP.',
        };
      }
      if (
        p.defaultNextHop &&
        !dev.oobm?.vrfRoutes.some((r) => r.vrf === p.vrfName && r.prefix === '0.0.0.0' && r.nextHop === p.defaultNextHop)
      ) {
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем добавьте маршрут в VRF ${p.vrfName}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `ip route vrf ${p.vrfName} 0.0.0.0 0.0.0.0 ${p.defaultNextHop}`,
          reason: `Добавьте дефолтный маршрут внутри VRF ${p.vrfName} через шлюз ${p.defaultNextHop}.`,
          explanation: 'Позволяет администраторам подключаться к OOBM из других подсетей.',
        };
      }
      if (p.requireSshSource && dev.oobm?.sshSourceIf !== p.mgmtIf) {
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ip ssh source-interface ${p.mgmtIf}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `ip ssh source-interface ${p.mgmtIf}`,
          reason: `Привяжите SSH-сервис к порту управления ${p.mgmtIf}.`,
          explanation: 'Фиксирует исходящий интерфейс для SSH-управления.',
        };
      }
      if (p.requireSyslogSource && dev.observability?.syslogSourceIf !== p.mgmtIf) {
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: logging source-interface ${p.mgmtIf}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `logging source-interface ${p.mgmtIf}`,
          reason: `Направьте отправку Syslog-сообщений с порта ${p.mgmtIf}.`,
          explanation: 'Гарантирует доставку логов по выделенному OOBM-каналу.',
        };
      }
      if (p.requireTacacsSource && dev.oobm?.tacacsSourceIf !== p.mgmtIf) {
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ip tacacs source-interface ${p.mgmtIf}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `ip tacacs source-interface ${p.mgmtIf}`,
          reason: `Привяжите запросы TACACS+ к порту ${p.mgmtIf}.`,
          explanation: 'Авторизация инженеров не пострадает при аварии в продуктивном VRF.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: `show ip route vrf ${p.vrfName}`, reason: 'OOBM настроен.', explanation: 'Проверьте таблицу маршрутизации VRF.' };
    }

    case 'oobm.terminalServer': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      const hosts = dev.oobm?.terminalHosts ?? [];
      const missingHost = p.terminalHosts?.find(({ name, port, ip }) =>
        !hosts.some((host) => host.name === name && host.port === port && host.ip === ip)
      );
      if (missingHost) {
        const { name, port, ip } = missingHost;
        const cmd = `ip host ${name} ${port} ${ip}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте привязку Reverse SSH для ${name} к ${ip}:${port}.`,
          explanation: 'По этому адресу и TCP-порту консольный сервер выбирает линию TTY.',
        };
      }
      if (p.hostName && !hosts.some((h) => h.name === p.hostName)) {
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем добавьте ip host ${p.hostName} 2001 10.254.0.1`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `ip host ${p.hostName} 2001 10.254.0.1`,
          reason: `Зарегистрируйте консольный порт 2001 для устройства ${p.hostName} на Loopback0.`,
          explanation: 'Позволяет подключаться к RS-232 порту коммутатора по имени.',
        };
      }
      if (p.minHosts && hosts.length < p.minHosts) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем добавьте второй хост EDGE-FW1 на порт 2002');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ip host EDGE-FW1 2002 10.254.0.1',
          reason: 'Добавьте вторую запись Reverse Console для EDGE-FW1 на TCP-порт 2002.',
          explanation: 'Обеспечивает аварийный RS-232 доступ и к межсетевому экрану.',
        };
      }
      if (p.asyncRange) {
        const asyncCfg = dev.oobm?.asyncLines[p.asyncRange];
        const transport = dev.lines?.[p.asyncRange]?.transportInput;
        const needsSsh = p.requireTransportSsh &&
          (!transport?.includes('ssh') || (p.terminalHosts && transport.length !== 1));
        const needLine =
          !asyncCfg ||
          (p.requireNoExec && !asyncCfg.noExec) ||
          (p.requireModemInout && !asyncCfg.modemInout) ||
          needsSsh;
        if (needLine) {
          if (dev.modeCtx.mode !== 'config-line' || dev.modeCtx.lineName !== p.asyncRange) {
            const nav = navigateToContext(dev, { mode: 'config' }, `Затем войдите в line ${p.asyncRange}`);
            if (nav) return nav;
            return {
              targetDeviceId: dev.id,
              nextCommand: `line ${p.asyncRange}`,
              reason: `Откройте конфигурацию асинхронных RS-232 линий (${p.asyncRange}).`,
              explanation: 'Переводит консоль в режим (config-line)# для модуля HWIC-16A.',
            };
          }
          if (p.requireNoExec && !asyncCfg?.noExec) {
            return {
              targetDeviceId: dev.id,
              nextCommand: 'no exec',
              reason: 'Отключите локальный EXEC на RS-232 линиях, чтобы не конфликтовать с консолью соседнего устройства.',
              explanation: 'Обязательная настройка для Cisco Terminal Server.',
            };
          }
          if (p.requireModemInout && !asyncCfg?.modemInout) {
            return {
              targetDeviceId: dev.id,
              nextCommand: 'modem InOut',
              reason: 'Включите двунаправленный асинхронный обмен на RS-232 линиях.',
              explanation: 'Разрешает входящие и исходящие reverse-console сессии.',
            };
          }
          if (needsSsh) {
            return {
              targetDeviceId: dev.id,
              nextCommand: 'transport input ssh',
              reason: 'Разрешите защищённое подключение к консольным линиям только по SSH.',
              explanation: 'Исключает передачу консольных паролей в открытом виде.',
            };
          }
        }
      }
      if (p.clearedLine && !dev.oobm?.clearedLines?.includes(p.clearedLine)) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, `Затем выполните: clear line ${p.clearedLine}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `clear line ${p.clearedLine}`,
          reason: `Сбросьте зависшую сессию на асинхронной линии ${p.clearedLine}.`,
          explanation: 'Освобождает занятый RS-232 порт для нового аварийного подключения.',
        };
      }
      if (p.pduRebootOutlet && dev.oobm?.pduOutlets?.[p.pduRebootOutlet]?.state !== 'rebooted') {
        const nav = navigateToContext(dev, { mode: 'privileged' }, `Затем выполните: pdu power-cycle ${p.pduRebootOutlet}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `pdu power-cycle ${p.pduRebootOutlet}`,
          reason: `Перезагрузите зависшее шасси по питанию через Smart PDU (розетка ${p.pduRebootOutlet}).`,
          explanation: 'Выполняет безопасный цикл OFF -> ON без физического визита в серверную.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show line', reason: 'Terminal Server и Smart PDU готовы.', explanation: 'Проверьте show line и show pdu status.' };
    }

    case 'tshoot.l1l2': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      if (p.requireCountersChecked && !dev.opsTshoot?.inspectedCounters) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Затем введите: show interfaces counters errors');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'show interfaces counters errors',
          reason: 'Просмотрите счётчики CRC, Input-Err и Late-Collisions на всех портах.',
          explanation: 'Выявляет невидимые L1-проблемы на интерфейсах со статусом up/up.',
        };
      }
      if (p.duplexIf) {
        const iface = dev.interfaces[p.duplexIf];
        if (iface?.duplex !== 'full') {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.duplexIf }, 'Затем введите: duplex full');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'duplex full',
            reason: `Исправьте Duplex Mismatch на аплинке ${p.duplexIf}, переведя порт в full-duplex.`,
            explanation: 'Останавливает рост поздних коллизий и CRC-ошибок.',
          };
        }
        if (p.requireSpeed && iface?.speed !== p.requireSpeed) {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.duplexIf }, `Затем введите: speed ${p.requireSpeed}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `speed ${p.requireSpeed}`,
            reason: `Согласуйте гигабитную скорость speed ${p.requireSpeed} на аплинке ${p.duplexIf}.`,
            explanation: 'Устраняет узкое место на магистральном порту.',
          };
        }
      }
      if (p.requireMacMove && !dev.opsTshoot?.macMoveNotification) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: mac address-table notification mac-move');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'mac address-table notification mac-move',
          reason: 'Включите syslog-уведомления при флаппинге MAC-адресов между портами.',
          explanation: 'Помогает мгновенно поймать L2-петлю или подмену MAC.',
        };
      }
      if (p.requireMacChange && !dev.opsTshoot?.macChangeNotification) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: mac address-table notification change');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'mac address-table notification change',
          reason: 'Активируйте отслеживание изменений в таблице MAC-адресов.',
          explanation: 'Фиксирует массовое переобучение MAC при штормах.',
        };
      }
      if (p.stormIf) {
        const stIf = dev.interfaces[p.stormIf];
        if (
          p.maxBroadcastLevel !== undefined &&
          (stIf?.stormControl?.broadcastLevel === undefined || stIf.stormControl.broadcastLevel > p.maxBroadcastLevel)
        ) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-if', ifName: p.stormIf },
            `Затем введите: storm-control broadcast level ${p.maxBroadcastLevel}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `storm-control broadcast level ${p.maxBroadcastLevel}`,
            reason: `Ограничьте широковещательный шторм на порту ${p.stormIf} порогом ${p.maxBroadcastLevel}%.`,
            explanation: 'Не даёт сбойному клиентскому порту положить весь VLAN.',
          };
        }
        if (p.requireStormAction && stIf?.stormControl?.action !== p.requireStormAction) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-if', ifName: p.stormIf },
            `Затем введите: storm-control action ${p.requireStormAction}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `storm-control action ${p.requireStormAction}`,
            reason: `Задайте реакцию Storm-Control (${p.requireStormAction}) на порту ${p.stormIf}.`,
            explanation: 'Автоматически уведомляет NOC при превышении порога шторма.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show storm-control', reason: 'L1/L2 неисправности устранены.', explanation: 'Проверьте show storm-control.' };
    }

    case 'tshoot.mtuNetflow': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: 'Устройство не найдено.', explanation: '' };
      if (p.requireNetflowCacheChecked && !dev.opsTshoot?.inspectedNetflowCache) {
        const monName = Object.keys(dev.observability?.flowMonitors ?? {})[0] ?? 'SOC_MON';
        const nav = navigateToContext(dev, { mode: 'privileged' }, `Затем введите: show flow monitor ${monName} cache`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `show flow monitor ${monName} cache`,
          reason: 'Проверьте живой кэш NetFlow/IPFIX, чтобы выявить IP-источник DDoS-флуда.',
          explanation: 'Отображает top-talkers, протоколы, пакеты и байты в реальном времени.',
        };
      }
      if (p.blockAclId !== undefined && p.blockSrcIp) {
        const rules = dev.acls?.[p.blockAclId] ?? [];
        if (!rules.some((r) => r.action === 'deny' && r.src.includes(p.blockSrcIp!))) {
          const nav = navigateToContext(
            dev,
            { mode: 'config' },
            `Затем введите: access-list ${p.blockAclId} deny ip host ${p.blockSrcIp} any`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `access-list ${p.blockAclId} deny ip host ${p.blockSrcIp} any`,
            reason: `Создайте правило блокировки атакующего IP ${p.blockSrcIp} в ACL ${p.blockAclId}.`,
            explanation: 'Останавливает UDP-флуд на внешнем периметре.',
          };
        }
        if (!rules.some((r) => r.action === 'permit' && r.src === 'any')) {
          const nav = navigateToContext(
            dev,
            { mode: 'config' },
            `Затем введите: access-list ${p.blockAclId} permit ip any any`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `access-list ${p.blockAclId} permit ip any any`,
            reason: `Добавьте разрешающее правило permit ip any any в конец ACL ${p.blockAclId}.`,
            explanation: 'Без явного permit неявный deny в конце ACL заблокирует легитимный трафик.',
          };
        }
        if (p.blockIf && dev.interfaces[p.blockIf]?.accessGroupIn !== p.blockAclId) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-if', ifName: p.blockIf },
            `Затем введите: ip access-group ${p.blockAclId} in`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `ip access-group ${p.blockAclId} in`,
            reason: `Примените защитный ACL ${p.blockAclId} на входящем WAN-интерфейсе ${p.blockIf}.`,
            explanation: 'Сбрасывает вредоносный трафик на входе маршрутизатора.',
          };
        }
      }
      if (p.tunnelIf) {
        const tu = dev.interfaces[p.tunnelIf];
        if (p.maxIpMtu !== undefined && (tu?.ipMtu === undefined || tu.ipMtu > p.maxIpMtu)) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-if', ifName: p.tunnelIf },
            `Затем введите: ip mtu ${p.maxIpMtu}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `ip mtu ${p.maxIpMtu}`,
            reason: `Снизьте IP MTU на ${p.tunnelIf} до ${p.maxIpMtu} байт под IPsec/GRE оверхед.`,
            explanation: 'Устраняет тихий сброс крупных пакетов с флагом DF.',
          };
        }
        if (p.maxTcpMss !== undefined && (tu?.tcpAdjustMss === undefined || tu.tcpAdjustMss > p.maxTcpMss)) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-if', ifName: p.tunnelIf },
            `Затем введите: ip tcp adjust-mss ${p.maxTcpMss}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `ip tcp adjust-mss ${p.maxTcpMss}`,
            reason: `Зажмите TCP MSS на ${p.tunnelIf} до ${p.maxTcpMss} байт (MTU - 40).`,
            explanation: 'Предотвращает зависание HTTPS и SQL-сессий при TCP-рукопожатии.',
          };
        }
      }
      if (p.ospfCostIf && p.minOspfCost !== undefined && (dev.interfaces[p.ospfCostIf]?.ospfCost ?? 0) < p.minOspfCost) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-if', ifName: p.ospfCostIf },
          `Затем введите: ip ospf cost ${p.minOspfCost}`
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: `ip ospf cost ${p.minOspfCost}`,
          reason: `Увеличьте OSPF cost на обходном линке ${p.ospfCostIf} до ${p.minOspfCost}, чтобы устранить асимметричную маршрутизацию.`,
          explanation: 'Возвращает прямой и обратный трафик через единый stateful-фаервол.',
        };
      }
      if (p.requireDfPing && !dev.opsTshoot?.dfPingVerified) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Затем введите: ping 10.200.0.2 size 1400 df-bit');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ping 10.200.0.2 size 1400 df-bit',
          reason: 'Подтвердите Path MTU Discovery без фрагментации через туннель (size 1400 df-bit).',
          explanation: 'Успешный 100% ответ подтверждает отсутствие MTU Blackhole.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show ip ospf interface brief', reason: 'L3/WAN траблшутинг выполнен.', explanation: 'Проверьте OSPF метрики и кэш NetFlow.' };
    }

    case 'fw.zonesNat': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const fw = dev.firewall;
      for (const z of p.zones ?? []) {
        const iface = dev.interfaces[z.ifName];
        if (!iface || iface.nameif !== z.nameif) {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: z.ifName }, `Затем введите: nameif ${z.nameif}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `nameif ${z.nameif}`,
            reason: `Назначьте интерфейсу ${z.ifName} логическое имя зоны безопасности «${z.nameif}».`,
            explanation: 'На Cisco ASA интерфейс участвует в фильтрации и NAT только после задания nameif.',
          };
        }
        if (iface.securityLevel !== z.securityLevel) {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: z.ifName }, `Затем введите: security-level ${z.securityLevel}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `security-level ${z.securityLevel}`,
            reason: `Задайте уровень доверия ${z.securityLevel} для зоны ${z.nameif} (${z.ifName}).`,
            explanation: '100 = доверенная LAN (inside), 50 = буферная DMZ, 0 = недоверенный интернет (outside).',
          };
        }
      }
      if (p.patObject) {
        const obj = fw?.networkObjects?.[p.patObject.name];
        if (obj?.kind !== 'subnet' || obj.ip !== p.patObject.subnet || obj.mask !== p.patObject.mask) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-network-object', name: p.patObject.name },
            `Затем введите: subnet ${p.patObject.subnet} ${p.patObject.mask}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `subnet ${p.patObject.subnet} ${p.patObject.mask}`,
            reason: `Опишите внутреннюю подсеть ${p.patObject.subnet} в объекте ${p.patObject.name}.`,
            explanation: 'Определяет серые адреса, которые будут транслироваться в белый IP провайдера.',
          };
        }
        if (
          obj.nat?.mode !== 'dynamic-interface' ||
          obj.nat.srcZone !== p.patObject.srcZone ||
          obj.nat.dstZone !== p.patObject.dstZone
        ) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-network-object', name: p.patObject.name },
            `Затем введите: nat (${p.patObject.srcZone},${p.patObject.dstZone}) dynamic interface`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `nat (${p.patObject.srcZone},${p.patObject.dstZone}) dynamic interface`,
            reason: `Включите Dynamic PAT Overload для выхода пользователей из ${p.patObject.srcZone} в ${p.patObject.dstZone}.`,
            explanation: 'Транслирует всю локальную сеть в публичный IP-адрес внешнего интерфейса.',
          };
        }
      }
      if (p.staticNatObject) {
        const st = p.staticNatObject;
        const obj = fw?.networkObjects?.[st.name];
        if (obj?.kind !== 'host' || obj.ip !== st.hostIp) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-network-object', name: st.name },
            `Затем введите: host ${st.hostIp}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `host ${st.hostIp}`,
            reason: `Укажите внутренний IP-адрес DMZ-сервера ${st.hostIp} в объекте ${st.name}.`,
            explanation: 'Привязывает сетевой объект к конкретному серверу в буферной зоне DMZ.',
          };
        }
        const natOk =
          obj.nat?.mode === 'static' &&
          obj.nat.srcZone === st.srcZone &&
          obj.nat.dstZone === st.dstZone &&
          obj.nat.mappedIp === st.mappedIp &&
          (!st.serviceProto || obj.nat.serviceProto === st.serviceProto) &&
          (!st.realPort || obj.nat.realPort === st.realPort) &&
          (!st.mappedPort || obj.nat.mappedPort === st.mappedPort);
        if (!natOk) {
          const svc = st.serviceProto && st.realPort && st.mappedPort ? ` service ${st.serviceProto} ${st.realPort} ${st.mappedPort}` : '';
          const cmd = `nat (${st.srcZone},${st.dstZone}) static ${st.mappedIp}${svc}`;
          const nav = navigateToContext(dev, { mode: 'config-network-object', name: st.name }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Опубликуйте сервер ${st.hostIp} наружу через Static NAT / Port Forwarding на ${st.mappedIp}.`,
            explanation: 'Создаёт статическую трансляцию для входящих HTTPS-подключений из интернета.',
          };
        }
      }
      if (p.outsideAcl) {
        const acl = p.outsideAcl;
        const rules = fw?.namedAcls?.[acl.aclName] ?? [];
        const hasRule = rules.some(
          (r) =>
            r.action === 'permit' &&
            (r.protocol === 'tcp' || r.protocol === 'ip') &&
            r.dst === `host ${acl.dstHost}` &&
            (!acl.port || r.eqPort === acl.port)
        );
        if (!hasRule) {
          const cmd = `access-list ${acl.aclName} extended permit tcp any host ${acl.dstHost} eq ${acl.port}`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Разрешите входящий TCP-трафик на порт ${acl.port} реального IP DMZ-сервера (${acl.dstHost}).`,
            explanation: 'На ASA 8.3+ внешний ACL всегда указывает реальный (внутренний) IP сервера после UN-NAT.',
          };
        }
        const ag = fw?.accessGroups?.[acl.appliedZone];
        if (ag?.aclName !== acl.aclName || ag.direction !== 'in') {
          const cmd = `access-group ${acl.aclName} in interface ${acl.appliedZone}`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Примените ACL ${acl.aclName} на входящий трафик зоны ${acl.appliedZone}.`,
            explanation: 'Активирует фильтрацию входящего трафика из интернета к опубликованному серверу.',
          };
        }
      }
      if (p.packetTracerProbe && !hasVerifiedFirewallPacket(dev, p.packetTracerProbe)) {
        const allowed = evaluateFirewallPacket(dev, p.packetTracerProbe).allowed;
        const cmd = allowed ? formatFirewallPacketProbe(p.packetTracerProbe) : 'show access-lists';
        const nav = navigateToContext(dev, { mode: 'privileged' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: allowed ? 'Проверьте сквозное прохождение пакета (UN-NAT → ACL → Flow) через packet-tracer.' : 'Проверьте порядок входящей ACL. Первое правило, совпадающее с HTTPS-пробой, должно её разрешать.',
          explanation: allowed ? 'Встроенная трассировка ASA подтверждает, что фаервол пропустит HTTPS-клиента к DMZ-серверу.' : 'ASA проверяет правила сверху вниз и прекращает поиск на первом совпадении.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show nat', reason: 'Периметр ASA настроен.', explanation: 'Проверьте таблицы show nameif и show nat.' };
    }

    case 'fw.haAnyconnect': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const fo = dev.firewall?.failover;
      const ac = dev.firewall?.anyconnect;
      if (p.failoverUnit && fo?.unit !== p.failoverUnit) {
        const cmd = `failover lan unit ${p.failoverUnit}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Назначьте этому межсетевому экрану роль ${p.failoverUnit} в HA-кластере.`,
          explanation: 'Primary-узел инициирует синхронизацию конфигурации и становится Active по умолчанию.',
        };
      }
      if (p.failoverLanIf && fo?.lanIf !== p.failoverLanIf) {
        const cmd = `failover lan interface FOLAN ${p.failoverLanIf}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Выделите интерфейс ${p.failoverLanIf} под контрольный канал Failover LAN.`,
          explanation: 'По этому линку узлы обмениваются keepalive и реплицируют конфигурацию.',
        };
      }
      if (p.failoverLanIf && (!fo?.lanIp || !fo?.lanStandbyIp)) {
        const lanName = fo?.lanName ?? 'FOLAN';
        const cmd = `failover interface ip ${lanName} 10.254.0.1 255.255.255.252 standby 10.254.0.2`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте Active и Standby IP-адреса для failover-канала ${lanName}.`,
          explanation: 'Обеспечивает IP-связность между Primary и Secondary узлами кластера.',
        };
      }
      if (p.failoverLinkIf && fo?.linkIf !== p.failoverLinkIf) {
        const cmd = `failover link STATEFUL ${p.failoverLinkIf}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Назначьте ${p.failoverLinkIf} каналом Stateful Failover для синхронизации таблицы сессий.`,
          explanation: 'При падении Active-фаервола TCP/VPN-сессии переживают переключение без обрыва.',
        };
      }
      if (p.failoverKey && fo?.key !== p.failoverKey) {
        const cmd = `failover key ${p.failoverKey}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: 'Задайте общий секретный ключ шифрования Failover-трафика.',
          explanation: 'Защищает репликацию паролей, VPN-ключей и таблицы соединений между узлами HA.',
        };
      }
      for (const mz of p.monitoredZones ?? []) {
        if (!fo?.monitoredZones?.includes(mz)) {
          const cmd = `monitor-interface ${mz}`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Добавьте зону «${mz}» в мониторинг Failover.`,
            explanation: 'Если интерфейс зоны упадёт, кластер автоматически переключится на Standby-узел.',
          };
        }
      }
      if (p.requireFailover && !fo?.enabled) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: failover');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'failover',
          reason: 'Активируйте механизм Active/Standby Failover глобальной командой failover.',
          explanation: 'Запускает heartbeat-проверку и синхронизацию состояния со Standby-узлом.',
        };
      }
      if (p.poolName) {
        const pool = ac?.localPools?.[p.poolName];
        const range = p.poolRange ?? '10.250.0.10-10.250.0.200';
        if (!pool) {
          const cmd = `ip local pool ${p.poolName} ${range} mask 255.255.255.0`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Создайте локальный пул IP-адресов «${p.poolName}» для удалённых клиентов AnyConnect.`,
            explanation: 'Из этого диапазона каждому удалённому сотруднику выдаётся внутренний VPN IP.',
          };
        }
      }
      for (const [name, expected, defaultProtocol, defaultIp] of [
        [p.aaaPrimary, p.aaaPrimaryServer, 'radius', '10.10.10.50'],
        [p.aaaSecondary2fa, p.aaaSecondaryServer, 'duo-2fa', '10.10.10.55'],
      ] as const) {
        if (!name) continue;
        const server = ac?.aaaServers?.[name];
        const protocol = expected?.protocol ?? defaultProtocol;
        const hostIp = expected?.hostIp ?? defaultIp;
        const needsProtocol = !server || (expected && server.protocol !== protocol);
        const needsIp = !server?.hostIp || (expected?.hostIp && server.hostIp !== hostIp);
        if (needsProtocol || needsIp) {
          const cmd = `aaa-server ${name} ${needsProtocol ? 'protocol ' + protocol : 'host ' + hostIp}`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: needsProtocol
              ? `Назначьте протокол ${protocol} группе AAA ${name}.`
              : `Задайте адрес ${hostIp} для группы AAA ${name}.`,
            explanation: 'Профиль подключения использует группы AAA для первого и второго факторов.',
          };
        }
      }
      if (p.webvpnZone) {
        if (!ac?.webvpnZones?.includes(p.webvpnZone)) {
          const nav = navigateToContext(dev, { mode: 'config-webvpn' }, `Затем введите: enable ${p.webvpnZone}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `enable ${p.webvpnZone}`,
            reason: `Включите приём WebVPN/SSL-подключений на внешнем интерфейсе ${p.webvpnZone}.`,
            explanation: 'Открывает TCP/UDP 443 для Cisco Secure Client (AnyConnect) на внешнем периметре.',
          };
        }
        if (!ac?.anyconnectEnabled) {
          const nav = navigateToContext(dev, { mode: 'config-webvpn' }, 'Затем введите: anyconnect enable');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'anyconnect enable',
            reason: 'Разрешите подключения клиентов Cisco AnyConnect / Secure Client.',
            explanation: 'Активирует протокол SSL/DTLS-туннелирования для корпоративного VPN-клиента.',
          };
        }
      }
      if (p.groupPolicy) {
        const gp = ac?.groupPolicies?.[p.groupPolicy];
        if (!gp) {
          const cmd = `group-policy ${p.groupPolicy} internal`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Создайте внутреннюю групповую политику «${p.groupPolicy}».`,
            explanation: 'Задаёт параметры сети для подключённых VPN-клиентов (протокол, DNS, split-tunnel).',
          };
        }
        if (!gp.protocol) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-group-policy', name: p.groupPolicy },
            'Затем введите: vpn-tunnel-protocol ssl-client'
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'vpn-tunnel-protocol ssl-client',
            reason: `Разрешите протокол SSL/DTLS-клиента в group-policy ${p.groupPolicy}.`,
            explanation: 'Позволяет подключаться через Cisco AnyConnect / Secure Client.',
          };
        }
        if (!gp.dnsServer) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-group-policy', name: p.groupPolicy },
            'Затем введите: dns-server value 10.10.10.10'
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'dns-server value 10.10.10.10',
            reason: 'Передайте удалённым сотрудникам адрес внутреннего корпоративного DNS-сервера.',
            explanation: 'Позволяет резолвить внутренние домены компании внутри VPN-туннеля.',
          };
        }
        if (!gp.splitTunnelPolicy) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-group-policy', name: p.groupPolicy },
            'Затем введите: split-tunnel-policy tunnelspecified'
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'split-tunnel-policy tunnelspecified',
            reason: 'Включите политику раздельного туннелирования (split-tunnel-policy tunnelspecified).',
            explanation: 'Направляет в VPN только корпоративные подсети, разгружая внешний канал офиса.',
          };
        }
      }
      if (p.tunnelGroup) {
        const tg = ac?.tunnelGroups?.[p.tunnelGroup];
        if (tg?.type !== 'remote-access') {
          const cmd = `tunnel-group ${p.tunnelGroup} type remote-access`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Создайте профиль подключения tunnel-group «${p.tunnelGroup}» типа remote-access.`,
            explanation: 'Связывает пул IP, серверы аутентификации 1FA+2FA и групповую политику в один профиль.',
          };
        }
        if (p.poolName && tg.addressPool !== p.poolName) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-tunnel-general', name: p.tunnelGroup },
            `Затем введите: address-pool ${p.poolName}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `address-pool ${p.poolName}`,
            reason: `Привяжите пул IP-адресов ${p.poolName} к профилю ${p.tunnelGroup}.`,
            explanation: 'Выдаёт адреса клиентам, подключившимся к данному профилю VPN.',
          };
        }
        if (p.aaaPrimary && tg.authServerGroup !== p.aaaPrimary) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-tunnel-general', name: p.tunnelGroup },
            `Затем введите: authentication-server-group ${p.aaaPrimary}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `authentication-server-group ${p.aaaPrimary}`,
            reason: `Назначьте первичную группу аутентификации ${p.aaaPrimary}.`,
            explanation: 'Проверяет доменный логин и пароль сотрудника через RADIUS.',
          };
        }
        if (p.aaaSecondary2fa && tg.secondaryAuthGroup !== p.aaaSecondary2fa) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-tunnel-general', name: p.tunnelGroup },
            `Затем введите: secondary-authentication-server-group ${p.aaaSecondary2fa}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `secondary-authentication-server-group ${p.aaaSecondary2fa}`,
            reason: `Подключите второй фактор (2FA) через группу ${p.aaaSecondary2fa}.`,
            explanation: 'Требует подтверждения входа через OTP-токен или Push-уведомление Duo.',
          };
        }
        if (p.groupPolicy && tg.defaultGroupPolicy !== p.groupPolicy) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-tunnel-general', name: p.tunnelGroup },
            `Затем введите: default-group-policy ${p.groupPolicy}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `default-group-policy ${p.groupPolicy}`,
            reason: `Привяжите групповую политику ${p.groupPolicy} к профилю ${p.tunnelGroup}.`,
            explanation: 'Применяет DNS и настройки туннеля ко всем успешным сессиям.',
          };
        }
      }
      return { targetDeviceId: dev.id, nextCommand: 'show failover', reason: 'HA Failover и AnyConnect 2FA настроены.', explanation: 'Проверьте show failover и show vpn-sessiondb anyconnect.' };
    }

    case 'fw.ngfwFtd': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const pol = dev.firewall?.ngfwPolicies?.[p.policyName];
      if (
        p.intrusionPolicyName &&
        (pol?.intrusionPolicy?.name !== p.intrusionPolicyName ||
          (p.intrusionMode && pol?.intrusionPolicy?.mode !== p.intrusionMode))
      ) {
        const mode = p.intrusionMode ?? 'prevention';
        const cmd = `intrusion-policy ${p.intrusionPolicyName} mode ${mode}`;
        const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.policyName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Подключите сигнатурную политику Snort IPS «${p.intrusionPolicyName}» в режиме ${mode}.`,
          explanation: 'Режим prevention блокирует эксплойты и SQLi/RCE-атаки inline в реальном времени.',
        };
      }
      for (const app of p.blockedApps ?? []) {
        if (!pol?.blockedApps?.includes(app.toLowerCase())) {
          const cmd = `application-control block ${app}`;
          const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.policyName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Заблокируйте L7-приложение «${app}» модулем Application Visibility and Control (AVC).`,
            explanation: 'Глубокая инспекция (DPI) распознаёт приложение независимо от порта.',
          };
        }
      }
      for (const cat of p.blockedUrlCategories ?? []) {
        if (!pol?.blockedUrlCategories?.includes(cat.toLowerCase())) {
          const cmd = `url-filtering block ${cat}`;
          const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.policyName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Включите URL-фильтрацию для категории «${cat}».`,
            explanation: 'Блокирует переходы пользователей на вредоносные и фишинговые ресурсы по базе Talos.',
          };
        }
      }
      if (p.sslTrustpoint && (!pol?.sslDecryption?.enabled || pol.sslDecryption.trustpoint !== p.sslTrustpoint)) {
        const cmd = `ssl-decryption enable trustpoint ${p.sslTrustpoint}`;
        const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.policyName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Активируйте TLS/SSL-дешифрование с корпоративным CA-сертификатом ${p.sslTrustpoint}.`,
          explanation: 'Без TLS-инспекции свыше 90% шифрованного HTTPS-трафика остаётся невидимым для IPS.',
        };
      }
      if (p.defaultAction && pol?.defaultAction !== p.defaultAction) {
        const cmd = `default-action ${p.defaultAction}`;
        const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.policyName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Установите действие по умолчанию (${p.defaultAction}) для политики ${p.policyName}.`,
          explanation: 'Завершает конфигурацию Access Control Policy Firepower.',
        };
      }
      if (p.appliedZone && pol?.appliedZone !== p.appliedZone) {
        const cmd = `apply interface ${p.appliedZone}`;
        const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.policyName }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Примените NGFW-политику ${p.policyName} на периметровой зоне ${p.appliedZone}.`,
          explanation: 'Развёртывает IPS, AVC, URL и TLS-инспекцию на внешнем интерфейсе.',
        };
      }
      if (p.requireThreatAudit && !dev.firewall?.inspectedThreatLogs) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Затем введите: show firepower policy');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'show firepower policy',
          alternativeCommand: 'show ips statistics',
          reason: 'Проверьте статус развёрнутых NGFW-модулей командой show firepower policy.',
          explanation: 'Подтверждает активный статус Snort 3 IPS, AVC, URL Filtering и TLS Decryption.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show firepower policy', reason: 'NGFW-политика Firepower развёрнута.', explanation: 'Проверьте show ips statistics и show ssl-decryption.' };
    }

    case 'fw.perimeterTriage': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const fw = dev.firewall;
      if (p.staticNatObj) {
        const st = p.staticNatObj;
        const obj = fw?.networkObjects?.[st.name];
        const natOk =
          obj?.ip === st.hostIp &&
          obj.nat?.mode === 'static' &&
          obj.nat.mappedIp === st.mappedIp &&
          (!st.realPort || obj.nat.realPort === st.realPort) &&
          (!st.mappedPort || obj.nat.mappedPort === st.mappedPort);
        if (!natOk) {
          const svc = st.realPort && st.mappedPort ? ` service tcp ${st.realPort} ${st.mappedPort}` : '';
          const cmd = `nat (dmz,outside) static ${st.mappedIp}${svc}`;
          const nav = navigateToContext(dev, { mode: 'config-network-object', name: st.name }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Исправьте ошибочный белый IP Static NAT в объекте ${st.name} на ${st.mappedIp}.`,
            explanation: 'Устраняет %ASA-3-305005 (No translation group found) для DMZ-портала.',
          };
        }
      }
      if (p.outsideAcl) {
        const acl = p.outsideAcl;
        const rules = fw?.namedAcls?.[acl.aclName] ?? [];
        const hasPermit = rules.some(
          (r) =>
            r.action === 'permit' &&
            (r.protocol === 'tcp' || r.protocol === 'ip') &&
            r.dst === `host ${acl.dstHost}` &&
            (!acl.port || r.eqPort === acl.port)
        );
        if (!hasPermit) {
          const cmd = `access-list ${acl.aclName} extended permit tcp any host ${acl.dstHost} eq ${acl.port}`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Добавьте разрешающее правило для HTTPS-портала ${acl.dstHost}:${acl.port} в ACL ${acl.aclName}.`,
            explanation: 'Устраняет %ASA-4-106023 (ACL drop на внешнем интерфейсе).',
          };
        }
        const ag = fw?.accessGroups?.[acl.appliedZone];
        if (ag?.aclName !== acl.aclName || ag.direction !== 'in') {
          const cmd = `access-group ${acl.aclName} in interface ${acl.appliedZone}`;
          const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Привяжите ACL ${acl.aclName} на входящий трафик зоны ${acl.appliedZone}.`,
            explanation: 'Без access-group интерфейс outside отбрасывает все входящие подключения.',
          };
        }
      }
      if (p.monitoredZone && !fw?.failover?.monitoredZones?.includes(p.monitoredZone)) {
        const cmd = `monitor-interface ${p.monitoredZone}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите мониторинг внешнего интерфейса «${p.monitoredZone}» в HA-кластере.`,
          explanation: 'Предотвращает зависание активного узла при обрыве канала провайдера.',
        };
      }
      if (p.requireFailoverEnabled && !fw?.failover?.enabled) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: failover');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'failover',
          reason: 'Восстановите работу HA-кластера глобальной командой failover.',
          explanation: 'Устраняет критический %ASA-1-104003 (Failover OFF).',
        };
      }
      if (p.ngfwPolicyName) {
        const pol = fw?.ngfwPolicies?.[p.ngfwPolicyName];
        if (p.requireIpsPrevention && pol?.intrusionPolicy?.mode !== 'prevention') {
          const ipsName = pol?.intrusionPolicy?.name ?? 'BALANCED_SEC';
          const cmd = `intrusion-policy ${ipsName} mode prevention`;
          const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.ngfwPolicyName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Переведите Snort IPS (${ipsName}) из пассивного IDS в активный режим prevention.`,
            explanation: 'Останавливает пропуск эксплойтов CVE-2024-3400 через периметр.',
          };
        }
        if (p.requiredUrlBlock && !pol?.blockedUrlCategories?.includes(p.requiredUrlBlock.toLowerCase())) {
          const cmd = `url-filtering block ${p.requiredUrlBlock}`;
          const nav = navigateToContext(dev, { mode: 'config-ngfw-policy', name: p.ngfwPolicyName }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Заблокируйте вредоносную URL-категорию «${p.requiredUrlBlock}» в политике ${p.ngfwPolicyName}.`,
            explanation: 'Закрывает C2-каналы и загрузку malware по HTTP/HTTPS.',
          };
        }
      }
      if (p.packetTracerProbe && !hasVerifiedFirewallPacket(dev, p.packetTracerProbe)) {
        const allowed = evaluateFirewallPacket(dev, p.packetTracerProbe).allowed;
        const cmd = allowed ? formatFirewallPacketProbe(p.packetTracerProbe) : 'show access-lists';
        const nav = navigateToContext(dev, { mode: 'privileged' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: allowed ? 'Подтвердите восстановление доступа к DMZ-порталу через packet-tracer.' : 'Проверьте порядок входящей ACL. Первое правило, совпадающее с HTTPS-пробой, должно её разрешать.',
          explanation: allowed ? 'Финальная валидация UN-NAT → ACL → Flow = ALLOW.' : 'ASA проверяет правила сверху вниз и прекращает поиск на первом совпадении.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show failover', reason: 'Авария периметра устранена.', explanation: 'Проверьте show nat, show failover и show firepower policy.' };
    }

    case 'wifi.apPortPoe': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const iface = dev.interfaces[p.apIf];
      if (p.requireLldp && !dev.wireless?.lldpRun) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: lldp run');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'lldp run',
          reason: 'Включите глобальный протокол LLDP для согласования мощности PoE+ (802.3at) с точкой доступа.',
          explanation: 'Без LLDP/CDP современные Wi-Fi 6/6E точки доступа часто ограничиваются 15.4W и отключают радиомодули.',
        };
      }
      if (p.requireAccessVlan !== undefined) {
        if (iface?.switchport?.mode !== 'access') {
          const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.apIf }, 'Затем введите: switchport mode access');
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: 'switchport mode access',
            reason: `Переведите порт AP (${p.apIf}) в режим access для Local Mode CAPWAP.`,
            explanation: 'В Local Mode точка доступа инкапсулирует клиентский трафик в CAPWAP и требует один management VLAN.',
          };
        }
        if (iface.switchport.accessVlan !== p.requireAccessVlan) {
          const nav = navigateToContext(
            dev,
            { mode: 'config-if', ifName: p.apIf },
            `Затем введите: switchport access vlan ${p.requireAccessVlan}`
          );
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: `switchport access vlan ${p.requireAccessVlan}`,
            reason: `Назначьте management VLAN ${p.requireAccessVlan} на порт точки доступа ${p.apIf}.`,
            explanation: 'Через этот VLAN точка доступа получит IP по DHCP и поднимет туннель CAPWAP к WLC.',
          };
        }
      }
      if (
        (p.requirePoeAuto && iface?.poe?.mode !== 'auto') ||
        (p.minPoeMw !== undefined && (iface?.poe?.maxMw ?? 0) < p.minPoeMw)
      ) {
        const mw = Math.max(p.minPoeMw ?? 30000, 30000);
        const cmd = `power inline auto max ${mw}`;
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.apIf }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Выделите достаточный PoE+ бюджет (${mw} mW) в режиме auto на порту ${p.apIf}.`,
          explanation: 'Обеспечивает полноценную работу 4x4 MIMO радиомодулей точки доступа Cisco 9130AX.',
        };
      }
      if (p.requireCdp && !iface?.cdpEnabled) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.apIf }, 'Затем введите: cdp enable');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'cdp enable',
          reason: `Включите CDP на порту ${p.apIf} для обнаружения и согласования питания Cisco AP.`,
          explanation: 'Точки доступа Cisco используют TLV-поля CDP/LLDP для запроса мощности выше 15.4 Вт.',
        };
      }
      if (p.requireLldp && !iface?.lldpTransmit) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.apIf }, 'Затем введите: lldp transmit');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'lldp transmit',
          reason: `Разрешите отправку LLDP-MED кадров на порту ${p.apIf}.`,
          explanation: 'Передаёт точке доступа информацию о доступном бюджете PoE+.',
        };
      }
      if (p.requireLldp && !iface?.lldpReceive) {
        const nav = navigateToContext(dev, { mode: 'config-if', ifName: p.apIf }, 'Затем введите: lldp receive');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'lldp receive',
          reason: `Разрешите приём LLDP-запросов мощности от точки доступа на ${p.apIf}.`,
          explanation: 'Позволяет коммутатору принять запрос Class 4 (25.5 Вт) от AP.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show power inline', reason: 'Порт AP настроен.', explanation: 'Проверьте show power inline и show lldp neighbors.' };
    }

    case 'wifi.wlcLocalSsid': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const w = dev.wireless;
      const wl = w?.wlans?.[p.wlanProfile];
      if (!wl || wl.wlanId !== p.wlanId || wl.ssid !== p.ssid) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId: p.wlanId, ssid: p.ssid },
          `Затем настройте шифрование WPA2/WPA3 внутри WLAN`
        );
        if (nav) return nav;
      }
      const targetSec = p.securityMode ?? 'wpa3-psk';
      if (wl?.securityMode !== targetSec) {
        const ver = targetSec.startsWith('wpa3') ? 'wpa3' : 'wpa2';
        const cmd = `security wpa ${ver}`;
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId: p.wlanId, ssid: p.ssid },
          `Затем введите: ${cmd}`
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Включите шифрование ${ver.toUpperCase()} на профиле WLAN ${p.wlanProfile}.`,
          explanation: 'Защищает беспроводной канал современным криптографическим стандартом.',
        };
      }
      if (!wl?.psk) {
        const cmd = 'security wpa psk set-key ascii 0 CorpWifi2026!';
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId: p.wlanId, ssid: p.ssid },
          `Затем введите: ${cmd}`
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте ключ WPA-Personal (PSK) для SSID ${p.ssid}.`,
          explanation: 'Ключ PSK (минимум 8 символов) используется клиентами для подключения к корпоративной сети.',
        };
      }
      if (wl.shutdown) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId: p.wlanId, ssid: p.ssid },
          'Затем введите: no shutdown'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          reason: `Активируйте WLAN-профиль ${p.wlanProfile} командой no shutdown.`,
          explanation: 'По умолчанию новые профили WLAN на Catalyst 9800 создаются выключенными.',
        };
      }
      const pp = w?.policyProfiles?.[p.policyProfile];
      if (!pp || pp.vlanId !== p.vlanId) {
        const cmd = `vlan ${p.vlanId}`;
        const nav = navigateToContext(dev, { mode: 'config-wireless-policy', name: p.policyProfile }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Привяжите клиентский VLAN ${p.vlanId} в Policy Profile ${p.policyProfile}.`,
          explanation: 'Определяет, в какую L2-подсеть попадёт трафик подключённых Wi-Fi клиентов.',
        };
      }
      if (!pp.centralSwitching) {
        const nav = navigateToContext(dev, { mode: 'config-wireless-policy', name: p.policyProfile }, 'Затем введите: central switching');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'central switching',
          reason: 'Включите режим central switching (Local Mode) для централизованной коммутации на WLC.',
          explanation: 'В Local Mode весь трафик клиентов туннелируется по CAPWAP на контроллер 9800.',
        };
      }
      if (pp.shutdown) {
        const nav = navigateToContext(dev, { mode: 'config-wireless-policy', name: p.policyProfile }, 'Затем введите: no shutdown');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          reason: `Активируйте Policy Profile ${p.policyProfile} командой no shutdown.`,
          explanation: 'Без активации Policy Profile точка доступа не начнёт вещать SSID.',
        };
      }
      const tagMap = w?.policyTags?.[p.policyTag];
      if (!tagMap || tagMap[p.wlanProfile] !== p.policyProfile) {
        const cmd = `wlan ${p.wlanProfile} policy ${p.policyProfile}`;
        const nav = navigateToContext(dev, { mode: 'config-wireless-tag', name: p.policyTag }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Свяжите WLAN «${p.wlanProfile}» с политикой «${p.policyProfile}» внутри Policy Tag ${p.policyTag}.`,
          explanation: 'В архитектуре Catalyst 9800 Policy Tag соединяет профиль SSID и сетевую политику для точек доступа.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show wlan summary', reason: 'WLC 9800 Local Mode настроен.', explanation: 'Проверьте show wlan summary и show wireless tag policy summary.' };
    }

    case 'wifi.flexRoamingRrm': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const w = dev.wireless;
      const wl = w?.wlans?.[p.wlanProfile];
      const wlanId = wl?.wlanId ?? p.wlanId ?? 2;
      const ssid = wl?.ssid ?? p.ssid ?? 'CORP-BRANCH';
      const pp = w?.policyProfiles?.[p.policyProfile];

      if (p.requireLocalSwitching && pp?.centralSwitching !== false) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wireless-policy', name: p.policyProfile },
          'Затем введите: no central switching'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no central switching',
          reason: `Переведите Policy Profile ${p.policyProfile} в режим FlexConnect Local Switching.`,
          explanation: 'Трафик филиала коммутируется локально на коммутаторе и не падает при обрыве WAN до ЦОД.',
        };
      }
      if (p.requireLocalDhcp && pp?.centralDhcp !== false) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wireless-policy', name: p.policyProfile },
          'Затем введите: no central dhcp'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no central dhcp',
          reason: `Отключите централизованный DHCP (no central dhcp) в ${p.policyProfile} для автономности филиала.`,
          explanation: 'Позволяет клиентам получать IP от локального маршрутизатора/DHCP-сервера филиала.',
        };
      }
      if (pp?.shutdown) {
        const nav = navigateToContext(dev, { mode: 'config-wireless-policy', name: p.policyProfile }, 'Затем введите: no shutdown');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          reason: `Активируйте FlexConnect Policy Profile ${p.policyProfile}.`,
          explanation: 'Включает применение политики на точках доступа филиала.',
        };
      }
      if (p.flexProfile) {
        const fp = w?.flexProfiles?.[p.flexProfile];
        if (p.flexNativeVlan !== undefined && fp?.nativeVlanId !== p.flexNativeVlan) {
          const cmd = `native-vlan-id ${p.flexNativeVlan}`;
          const nav = navigateToContext(dev, { mode: 'config-wireless-flex', name: p.flexProfile }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Задайте Native VLAN ${p.flexNativeVlan} в Flex-профиле ${p.flexProfile} для CAPWAP-управления AP.`,
            explanation: 'Соответствует Native VLAN на trunk-порту коммутатора филиала.',
          };
        }
        if (p.flexMappedVlan && fp?.vlanMappings?.[p.flexMappedVlan.name] !== p.flexMappedVlan.id) {
          const cmd = `vlan-name ${p.flexMappedVlan.name} vlan-id ${p.flexMappedVlan.id}`;
          const nav = navigateToContext(dev, { mode: 'config-wireless-flex', name: p.flexProfile }, `Затем введите: ${cmd}`);
          if (nav) return nav;
          return {
            targetDeviceId: dev.id,
            nextCommand: cmd,
            reason: `Привяжите локальный филиальный VLAN ${p.flexMappedVlan.id} (${p.flexMappedVlan.name}) в Flex-профиле.`,
            explanation: 'Позволяет AP тегировать локальный Wi-Fi трафик прямо в 802.1Q trunk коммутатора.',
          };
        }
      }
      if (p.require80211r && !wl?.fastTransition80211r) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId, ssid },
          'Затем введите: security ft'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'security ft',
          reason: `Включите 802.11r Fast Transition (security ft) в WLAN ${p.wlanProfile}.`,
          explanation: 'Сокращает время криптографического переподключения при роуминге до <50 мс (без обрыва VoIP).',
        };
      }
      if (p.require80211k && !wl?.dot11k) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId, ssid },
          'Затем введите: radio policy dot11k'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'radio policy dot11k',
          reason: `Включите 802.11k Neighbor Reports (radio policy dot11k) в WLAN ${p.wlanProfile}.`,
          explanation: 'Точка доступа заранее отдаёт клиенту список соседних каналов, ускоряя поиск лучшей AP.',
        };
      }
      if (p.require80211v && !wl?.bssTransition80211v) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId, ssid },
          'Затем введите: bss-transition'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'bss-transition',
          reason: `Включите 802.11v BSS Transition Management (bss-transition) в WLAN ${p.wlanProfile}.`,
          explanation: 'Помогает мягко переводить «липких» клиентов (sticky clients) на ближайшую точку доступа.',
        };
      }
      if (wl?.shutdown) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId, ssid },
          'Затем введите: no shutdown'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          reason: `Активируйте WLAN ${p.wlanProfile} командой no shutdown.`,
          explanation: 'Запускает вещание SSID с новыми параметрами роуминга.',
        };
      }
      if (p.requireRrmDca && !w?.rrm5ghz?.dcaAuto) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: ap dot11 5ghz rrm channel dca');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ap dot11 5ghz rrm channel dca',
          reason: 'Включите автоподбор каналов RRM DCA в диапазоне 5 ГГц.',
          explanation: 'Автоматически разводит соседние точки доступа на непересекающиеся каналы без помех.',
        };
      }
      if (p.requireRrmTpc && !w?.rrm5ghz?.tpcAuto) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: ap dot11 5ghz rrm txpower auto');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'ap dot11 5ghz rrm txpower auto',
          reason: 'Включите авторегулировку мощности передатчиков RRM TPC в 5 ГГц.',
          explanation: 'Формирует ровные соты покрытия и предотвращает перекрытие мощностей.',
        };
      }
      if (p.rrmChannelWidth && w?.rrm5ghz?.channelWidth !== p.rrmChannelWidth) {
        const cmd = `ap dot11 5ghz rrm channel width ${p.rrmChannelWidth}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Задайте ширину канала ${p.rrmChannelWidth} МГц для корпоративного 5 ГГц диапазона.`,
          explanation: 'Ширина 40 МГц — оптимальный баланс скорости и числа непересекающихся каналов в офисе.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show ap dot11 5ghz rrm summary', reason: 'FlexConnect, 802.11r/k/v и RRM настроены.', explanation: 'Проверьте show ap dot11 5ghz rrm summary.' };
    }

    case 'wifi.iseFabricWireless': {
      const dev = state.devices[p.device];
      if (!dev) return { reason: `Устройство ${p.device} не найдено.`, explanation: 'Проверьте топологию.' };
      const w = dev.wireless;
      const wl = w?.wlans?.[p.wlanProfile];
      const wlanId = wl?.wlanId ?? p.wlanId ?? 10;
      const ssid = wl?.ssid ?? p.ssid ?? 'CORP-ENTERPRISE';
      const pp = w?.policyProfiles?.[p.policyProfile];

      if (
        p.iseServerName &&
        (!w?.iseRadiusServer ||
          w.iseRadiusServer.name !== p.iseServerName ||
          (p.iseServerIp && w.iseRadiusServer.ip !== p.iseServerIp) ||
          w.iseRadiusServer.authList !== p.authList)
      ) {
        const cmd = `radius server ${p.iseServerName} address ipv4 ${p.iseServerIp ?? '10.10.10.50'} auth-list ${p.authList}`;
        const nav = navigateToContext(dev, { mode: 'config' }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Зарегистрируйте сервер Cisco ISE (${p.iseServerName}) и список аутентификации 802.1X «${p.authList}».`,
          explanation: 'Связывает WLC 9800 с Cisco ISE для централизованной RADIUS 802.1X аутентификации.',
        };
      }
      if (p.requireFabric && !w?.fabricEnabled) {
        const nav = navigateToContext(dev, { mode: 'config' }, 'Затем введите: wireless fabric enable');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'wireless fabric enable',
          reason: 'Включите интеграцию WLC 9800 в фабрику SD-Access (Fabric-Enabled Wireless).',
          explanation: 'Переводит контроллер в режим работы с LISP Map-Server и VXLAN-инкапсуляцией прямо с точек доступа.',
        };
      }
      if (!wl || wl.authList !== p.authList) {
        const cmd = `security dot1x authentication-list ${p.authList}`;
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId, ssid },
          `Затем введите: ${cmd}`
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Подключите 802.1X-аутентификацию через список ${p.authList} в WLAN ${p.wlanProfile}.`,
          explanation: 'Переводит SSID с общего пароля PSK на корпоративный Enterprise 802.1X (EAP-TLS / PEAP).',
        };
      }
      if (p.requireWpa3Dot1x && wl.securityMode !== 'wpa3-dot1x') {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId, ssid },
          'Затем введите: security wpa wpa3'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'security wpa wpa3',
          reason: `Активируйте стандарт WPA3-Enterprise в профиле ${p.wlanProfile}.`,
          explanation: 'Обеспечивает защищённые управляющие фреймы (PMF) и стойкое шифрование для 802.1X.',
        };
      }
      if (wl.shutdown) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wlan', profileName: p.wlanProfile, wlanId, ssid },
          'Затем введите: no shutdown'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          reason: `Включите корпоративный WLAN ${p.wlanProfile} командой no shutdown.`,
          explanation: 'Активирует вещание Enterprise 802.1X SSID.',
        };
      }
      if (p.requireAaaOverride && !pp?.aaaOverride) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wireless-policy', name: p.policyProfile },
          'Затем введите: aaa-override'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'aaa-override',
          reason: `Включите aaa-override в Policy Profile ${p.policyProfile} для динамической выдачи VLAN и SGT от Cisco ISE.`,
          explanation: 'Позволяет ISE назначать сегмент сети и SGT-тег каждому сотруднику по его роли в Active Directory.',
        };
      }
      if (p.requireRadiusProfiling && !pp?.radiusProfiling) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wireless-policy', name: p.policyProfile },
          'Затем введите: radius-profiling'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'radius-profiling',
          reason: `Включите radius-profiling в ${p.policyProfile} для передачи телеметрии устройств (HTTP/DHCP) в ISE.`,
          explanation: 'Помогает Cisco ISE классифицировать ноутбуки, смартфоны и IoT-датчики в реальном времени.',
        };
      }
      if (p.fabricVn && pp?.fabricVn !== p.fabricVn) {
        const cmd = `fabric vn ${p.fabricVn}`;
        const nav = navigateToContext(dev, { mode: 'config-wireless-policy', name: p.policyProfile }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Привяжите виртуальную сеть фабрики SD-Access (VN «${p.fabricVn}») к профилю ${p.policyProfile}.`,
          explanation: 'Изолирует корпоративных Wi-Fi клиентов внутри выделенной VRF/VN фабрики.',
        };
      }
      if (p.requireDynamicSgt && !pp?.dynamicSgt) {
        const nav = navigateToContext(
          dev,
          { mode: 'config-wireless-policy', name: p.policyProfile },
          'Затем введите: sgt-policy dynamic'
        );
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'sgt-policy dynamic',
          reason: 'Включите динамическое назначение TrustSec SGT-тегов по воздуху (sgt-policy dynamic).',
          explanation: 'Обеспечивает единую микросегментацию между проводной и беспроводной сетью.',
        };
      }
      if (pp?.shutdown) {
        const nav = navigateToContext(dev, { mode: 'config-wireless-policy', name: p.policyProfile }, 'Затем введите: no shutdown');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'no shutdown',
          reason: `Активируйте Policy Profile ${p.policyProfile} командой no shutdown.`,
          explanation: 'Применяет политики ISE и Fabric к беспроводным клиентам.',
        };
      }
      if (p.policyTag && w?.policyTags?.[p.policyTag]?.[p.wlanProfile] !== p.policyProfile) {
        const cmd = `wlan ${p.wlanProfile} policy ${p.policyProfile}`;
        const nav = navigateToContext(dev, { mode: 'config-wireless-tag', name: p.policyTag }, `Затем введите: ${cmd}`);
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: cmd,
          reason: `Привяжите WLAN ${p.wlanProfile} к Policy Profile ${p.policyProfile} в теге ${p.policyTag}.`,
          explanation: 'Завершает публикацию Enterprise Fabric SSID на точках доступа.',
        };
      }
      if (p.requireWirelessAudit && !w?.inspectedWireless) {
        const nav = navigateToContext(dev, { mode: 'privileged' }, 'Затем введите: show wireless fabric summary');
        if (nav) return nav;
        return {
          targetDeviceId: dev.id,
          nextCommand: 'show wireless fabric summary',
          alternativeCommand: 'show wireless client summary',
          reason: 'Проверьте статус Fabric-Enabled Wireless и динамических SGT командой show wireless fabric summary.',
          explanation: 'Подтверждает интеграцию WLC 9800 с Cisco ISE и SD-Access Fabric.',
        };
      }
      return { targetDeviceId: dev.id, nextCommand: 'show wireless fabric summary', reason: 'Enterprise Wi-Fi (ISE + Fabric) настроен.', explanation: 'Проверьте show wireless client summary и show wireless fabric summary.' };
    }

    case 'l2.vlanReachable':
      return suggestForVlanPath(state, p.vlanId, p.fromDevice, p.fromIf, p.toDevice, p.toIf);

    case 'ipv4.sviReachable':
      return suggestForSviReachable(state, p.device, p.destination);

    case 'ipv4.hostReachable':
      return p.viaRouter
        ? { reason: evaluatePredicate(state, p).detail, explanation: 'Проверьте шлюзы ПК и соответствие VLAN сабинтерфейсам маршрутизатора.' }
        : suggestForHostReachable(state, p.fromHost, p.toHost);
  }
}

function diagnoseLastCommandError(
  err: LastCommandError | null | undefined,
  suggestion: CommandSuggestion
): string | undefined {
  if (!err) return undefined;
  const out = err.output.toLowerCase();
  const cmd = err.command.trim();
  if (!cmd) return undefined;

  if (out.includes('incomplete')) {
    return `Команда «${cmd}» неполная — не хватает аргумента. Нажмите Tab или ? в конце строки, либо используйте подсказку ниже.`;
  }
  if (out.includes('ambiguous')) {
    return `Сокращение «${cmd}» неоднозначно — допишите ещё 1–2 буквы команды или нажмите Tab.`;
  }
  if (out.includes('domain-name')) {
    return 'Сначала нужно задать доменное имя (ip domain-name ...), и только потом включать SSH.';
  }
  if (out.includes('invalid') || out.includes('unknown') || out.includes('unrecognized')) {
    if (err.mode === 'exec') {
      return `Команда «${cmd}» недоступна в режиме User EXEC (${err.prompt}) — сначала выполните enable.`;
    }
    if (err.mode === 'privileged' && suggestion.nextCommand === 'configure terminal') {
      return `Команда «${cmd}» относится к настройке — в режиме ${err.prompt} сначала войдите в configure terminal.`;
    }
    if (err.mode !== 'config' && suggestion.nextCommand === 'exit') {
      return `Вы находитесь внутри подрежима (${err.prompt}) — сначала выйдите командой exit.`;
    }
    return `Команда «${cmd}» не распознана в текущем режиме (${err.prompt}). Проверьте режим и синтаксис по подсказке ниже.`;
  }
  return `Последняя команда «${cmd}» вернула ошибку — сверьтесь с подсказкой для текущего этапа.`;
}

/**
 * Computes a single, context-aware dynamic hint showing ONLY where the learner
 * is currently stuck and the exact next command to type right now.
 */
export function computeDynamicCommandHint(
  scenario: Scenario,
  state: NetworkState,
  selectedDeviceId: string,
  completedStepIds: ReadonlySet<string>,
  lastError?: LastCommandError | null
): DynamicCommandHint {
  const steps = resolveSteps(scenario, state);
  const currentDev = state.devices[selectedDeviceId];
  const currentPromptContext = getPrompt(currentDev);

  const firstIncompleteIdx = steps.findIndex((s) => !completedStepIds.has(s.id));
  const completedCount = steps.filter((s) => completedStepIds.has(s.id)).length;

  const stepStatuses: DynamicStepStatus[] = steps.map((s, idx) => ({
    id: s.id,
    index: idx,
    instruction: s.instruction,
    completed: completedStepIds.has(s.id),
    active: idx === firstIncompleteIdx,
    conceptualHint: s.hint,
  }));

  if (firstIncompleteIdx === -1) {
    // Check if there is still any failing scenario-level goal (e.g., if steps finished but a goal was broken)
    const failingGoal = scenario.goals.find((g) => !evaluatePredicate(state, g).passed);
    if (!failingGoal) {
      return {
        allDone: true,
        activeStepIndex: -1,
        totalSteps: steps.length,
        completedSteps: steps.length,
        activeStepInstruction: 'Все этапы сценария выполнены',
        activeStepReason: 'Каждая цель проверена и подтверждена движком GoalEvaluator.',
        needsDeviceSwitch: false,
        currentPromptContext,
        nextCommandExplanation: 'Можно переходить к следующему уроку или проверить конфигурацию через show running-config.',
        steps: stepStatuses,
      };
    }

    const fallback = suggestForPredicate(state, failingGoal, evaluatePredicate(state, failingGoal).detail);
    const targetId = fallback.targetDeviceId ?? selectedDeviceId;
    const targetDev = state.devices[targetId];
    const needsSwitch = Boolean(targetDev && targetId !== selectedDeviceId);
    return {
      allDone: false,
      activeStepIndex: Math.max(0, steps.length - 1),
      totalSteps: steps.length,
      completedSteps: Math.max(0, steps.length - 1),
      activeStepInstruction: evaluatePredicate(state, failingGoal).detail,
      activeStepReason: needsSwitch
        ? `Переключите консоль на устройство ${targetDev?.hostname ?? targetId} — эта настройка относится к нему.`
        : fallback.reason,
      targetDeviceId: targetId,
      targetDeviceHostname: targetDev?.hostname,
      needsDeviceSwitch: needsSwitch,
      currentPromptContext,
      nextCommand: needsSwitch ? undefined : fallback.nextCommand,
      alternativeCommand: needsSwitch ? undefined : fallback.alternativeCommand,
      nextCommandExplanation: needsSwitch
        ? `После переключения на ${targetDev?.hostname} система сразу подскажет нужную команду.`
        : fallback.explanation,
      upcomingNote: needsSwitch ? undefined : fallback.upcomingNote,
      lastErrorAdvice: diagnoseLastCommandError(lastError, fallback),
      steps: stepStatuses,
    };
  }

  const activeStep = steps[firstIncompleteIdx];
  const failingPredicate =
    activeStep.accept.find((p) => !evaluatePredicate(state, p).passed) ?? activeStep.accept[0];

  const suggestion = failingPredicate
    ? suggestForPredicate(state, failingPredicate, activeStep.instruction)
    : {
        reason: activeStep.instruction,
        explanation: activeStep.hint ?? 'Выполните требование текущего этапа.',
      };

  const targetId = suggestion.targetDeviceId ?? selectedDeviceId;
  const targetDev = state.devices[targetId];
  const needsDeviceSwitch = Boolean(targetDev && targetId !== selectedDeviceId);

  return {
    allDone: false,
    activeStepIndex: firstIncompleteIdx,
    totalSteps: steps.length,
    completedSteps: completedCount,
    activeStepInstruction: activeStep.instruction,
    activeStepReason: needsDeviceSwitch
      ? `Сейчас открыта консоль ${currentDev?.hostname ?? selectedDeviceId}, а этот этап выполняется на устройстве ${targetDev?.hostname ?? targetId}.`
      : suggestion.reason,
    targetDeviceId: targetId,
    targetDeviceHostname: targetDev?.hostname,
    needsDeviceSwitch,
    currentPromptContext,
    nextCommand: needsDeviceSwitch ? undefined : suggestion.nextCommand,
    alternativeCommand: needsDeviceSwitch ? undefined : suggestion.alternativeCommand,
    nextCommandExplanation: needsDeviceSwitch
      ? `Нажмите кнопку переключения на ${targetDev?.hostname ?? targetId}, чтобы ввести команду на нужном устройстве.`
      : suggestion.explanation,
    upcomingNote: needsDeviceSwitch ? undefined : suggestion.upcomingNote,
    lastErrorAdvice: needsDeviceSwitch ? undefined : diagnoseLastCommandError(lastError, suggestion),
    steps: stepStatuses,
  };
}
