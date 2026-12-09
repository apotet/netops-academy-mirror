import { derivePilotChannel, pilotMemberFlag } from '../../cli-lab/engine/Lacp';
import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadTopologyPositions, saveTopologyPositions } from '../core/labPersistence';
import { topologyButton, useTopologyEditor } from './TopologyEditor';
import { useTopologyDesktop, type DesktopTopologySize } from './useDesktopTopologySize';
import { useTopologyViewport, type GraphPoint } from './useTopologyViewport';
import type { DeviceState, NetworkState } from '../../cli-lab/engine/types';
import { deriveSpanningTree } from '../../cli-lab/engine/SpanningTree';
import {
  computeGraphBounds,
  computeTopologyLayout,
  placePortLabels,
  shortIf,
  type PortLabelSpec,
  type TopologyGraph,
} from '../../cli-lab/components/topologyLayout';
import type { PacketPathTrace } from '../engines/ciscoBridge';

const LACP_SUSP_STROKE = '#9870c8';

export type TopologyOverlayMode = 'l1' | 'vlan' | 'stp' | 'l3';

interface TopologyCanvasProps {
  readonly state: NetworkState;
  readonly activeDeviceId: string;
  readonly overlay: TopologyOverlayMode;
  readonly selectedLinkIndex: number | null;
  readonly activeTrace: PacketPathTrace | null;
  readonly onSelectDevice: (deviceId: string, fullscreen: boolean) => void;
  readonly onSelectLink: (linkIndex: number) => void;
  readonly compact?: boolean;
  readonly fitContainer?: boolean;
  readonly hideFullscreenButton?: boolean;
  readonly passiveDeviceIds?: readonly string[];
  readonly desktopSize?: DesktopTopologySize;
  readonly onChangeOverlay: (overlay: TopologyOverlayMode) => void;
  readonly onGoToConsole: () => void;
  readonly onGoToTasks: () => void;
  readonly onEdit?: (state: NetworkState, select?: string) => void;
  readonly initialPositions?: Readonly<Record<string, GraphPoint>>;
  readonly positionKey?: string;
  readonly renderGraph?: (graph: TopologyGraph, activeNode: string, selectNode: (id: string) => void, selectLink: (index: number) => void) => React.ReactNode;
}

interface VlanBadgeStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly text: string;
}

function getVlanBadgeStyle(vlanId: number): VlanBadgeStyle {
  const palette: Record<number, VlanBadgeStyle> = {
    1: { fill: '#e7e5e4', stroke: '#a8a29e', text: '#44403c' },
    10: { fill: '#dbeafe', stroke: '#2563eb', text: '#1d4ed8' },
    20: { fill: '#ede9fe', stroke: '#7c3aed', text: '#6d28d9' },
    30: { fill: '#ccfbf1', stroke: '#0d9488', text: '#0f766e' },
    40: { fill: '#fef3c7', stroke: '#d97706', text: '#b45309' },
    50: { fill: '#fce7f3', stroke: '#db2777', text: '#be185d' },
    99: { fill: '#fee2e2', stroke: '#dc2626', text: '#b91c1c' },
  };
  if (palette[vlanId]) return palette[vlanId];
  const cycle = [palette[10], palette[20], palette[30], palette[40], palette[50]];
  return cycle[Math.abs(vlanId) % cycle.length];
}

function getAttachedHostVlan(state: NetworkState, hostId: string): number | null {
  const link = state.links.find((l) => l.a === hostId || l.b === hostId);
  if (!link) return null;
  const peerId = link.a === hostId ? link.b : link.a;
  const peerIfName = link.a === hostId ? link.bIf : link.aIf;
  const peerIf = state.devices[peerId]?.interfaces[peerIfName];
  if (peerIf?.switchport?.mode === 'access') {
    return peerIf.switchport.accessVlan ?? 1;
  }
  return null;
}

function getPrimaryIpLabel(dev: DeviceState): string | undefined {
  const ifaces = Object.values(dev.interfaces);
  const svi = ifaces.find((i) => /^Vlan\d+$/i.test(i.name) && i.ipv4);
  if (svi?.ipv4) return `${svi.ipv4.address}/${svi.ipv4.prefix}`;
  const eth = ifaces.find((i) => !/^Loopback/i.test(i.name) && i.ipv4);
  if (eth?.ipv4) return `${eth.ipv4.address}/${eth.ipv4.prefix}`;
  const anyIp = ifaces.find((i) => i.ipv4);
  if (anyIp?.ipv4) return `${anyIp.ipv4.address}/${anyIp.ipv4.prefix}`;
  return undefined;
}

function getDeviceOsShortCode(device?: DeviceState): string {
  if (!device) return 'IOS';
  switch (device.vendor) {
    case 'eltex-mes': return 'MES';
    case 'huawei-vrp': return 'VRP';
    case 'h3c-comware': return 'CW';
    case 'mikrotik-ros': return 'ROS';
    case 'siemens-scalance': return 'SCAL';
    default:
      if (device.platform === 'nx-os') return 'NX-OS';
      if (device.platform === 'asa') return 'ASA';
      if (device.platform === 'ftd') return 'FTD';
      if (device.platform === 'wlc') return 'WLC';
      return 'IOS';
  }
}

function getDeviceSubtitle(
  dev: DeviceState,
  kind: 'switch' | 'router' | 'host',
  overlay: TopologyOverlayMode,
  stpTree: ReturnType<typeof deriveSpanningTree>,
  hostOperUp: boolean
): string {
  if (kind === 'host') {
    const ip = getPrimaryIpLabel(dev);
    if (!hostOperUp) return ip ? `${ip} · DOWN` : 'NO-CARRIER';
    return ip ?? 'no IPv4';
  }
  if (overlay === 'l3') {
    return getPrimaryIpLabel(dev) ?? 'L2 only';
  }
  if (overlay === 'stp') {
    const bridge = stpTree.bridges[dev.id];
    if (bridge) {
      return `Pri ${bridge.bridgeId.priority} · Cost ${bridge.rootPathCost}`;
    }
    return getPrimaryIpLabel(dev) ?? 'L3 routed';
  }
  if (overlay === 'vlan') {
    const vlans = Object.keys(dev.vlans)
      .map(Number)
      .filter((v) => v !== 1)
      .sort((a, b) => a - b);
    return vlans.length ? `VLAN ${vlans.slice(0, 4).join(',')}${vlans.length > 4 ? '…' : ''}` : 'VLAN 1';
  }
  // L1
  const phys = Object.values(dev.interfaces).filter((i) => !/^(Vlan|Loopback)/i.test(i.name));
  const upCount = phys.filter((i) => i.adminUp).length;
  return phys.length ? `L1 ${upCount}/${phys.length} UP` : getPrimaryIpLabel(dev) ?? 'UP';
}

function formatPortPlate(
  state: NetworkState,
  stpTree: ReturnType<typeof deriveSpanningTree>,
  deviceId: string,
  ifaceName: string,
  linkUp: boolean,
  peerAdminUp: boolean,
  overlay: TopologyOverlayMode
): { text: string; tone: 'up' | 'down' | 'stp-blk' | 'lacp-susp' | 'trunk' | 'host' } {
  const dev = state.devices[deviceId];
  const iface = dev?.interfaces[ifaceName];
  const short = shortIf(ifaceName);

  if (!dev || !iface) return { text: short, tone: 'up' };

  if (dev.vendor === 'linux-host') {
    const oper = linkUp && iface.adminUp && peerAdminUp;
    if (!iface.adminUp) return { text: `${short} SHUT`, tone: 'down' };
    if (!oper) return { text: `${short} NC`, tone: 'down' };
    return { text: short, tone: 'host' };
  }

  if (!iface.adminUp) {
    return { text: `${short} SHUT`, tone: 'down' };
  }
  if (!linkUp || !peerAdminUp) {
    return { text: `${short} DOWN`, tone: 'down' };
  }

  const member = pilotMemberFlag(state, deviceId, ifaceName);
  if (member === 's') return { text: `${short} SUSP`, tone: 'lacp-susp' };
  if (member === 'P') return { text: `${short} Po${iface.channelGroup?.id}`, tone: 'trunk' };

  const stpPort = stpTree.bridges[deviceId]?.ports[ifaceName];
  if (stpPort?.portState === 'blocking') {
    return {
      text: overlay === 'stp' ? `${short} ND` : `${short} BLK`,
      tone: 'stp-blk',
    };
  }

  if (overlay === 'stp' && stpPort) {
    const roleTag =
      stpPort.portRole === 'root'
        ? 'RP'
        : stpPort.portRole === 'designated'
        ? 'DP'
        : 'ND';
    return { text: `${short} ${roleTag}`, tone: 'up' };
  }

  if (overlay === 'l3') {
    if (iface.ipv4) {
      const lastOctet = iface.ipv4.address.split('.')[3];
      return { text: `${short} .${lastOctet}`, tone: 'up' };
    }
    if (iface.switchport?.mode === 'trunk') return { text: `${short} TRK`, tone: 'trunk' };
    if (iface.switchport?.mode === 'access') {
      return { text: `${short} A:${iface.switchport.accessVlan ?? 1}`, tone: 'up' };
    }
    return { text: short, tone: 'up' };
  }

  if (overlay === 'l1') {
    return { text: `${short} UP`, tone: 'up' };
  }

  // Default / VLAN layer
  if (iface.switchport?.mode === 'trunk') {
    return { text: `${short} TRK`, tone: 'trunk' };
  }
  if (iface.switchport?.mode === 'access') {
    return { text: `${short} A:${iface.switchport.accessVlan ?? 1}`, tone: 'up' };
  }
  if (iface.ipv4) {
    return { text: `${short} L3`, tone: 'up' };
  }
  return { text: short, tone: 'up' };
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  state,
  activeDeviceId,
  overlay,
  selectedLinkIndex,
  activeTrace,
  onSelectDevice,
  onSelectLink,
  compact = false,
  fitContainer = false,
  hideFullscreenButton = false,
  passiveDeviceIds,
  desktopSize,
  onChangeOverlay,
  onGoToConsole,
  onGoToTasks,
  onEdit,
  initialPositions,
  positionKey,
  renderGraph,
}) => {
  const [positions, setPositions] = useState<Record<string, GraphPoint>>(() => loadTopologyPositions(positionKey));
  const [fullscreen, setFullscreen] = useState(false);
  const isDesktop = useTopologyDesktop();
  const showSizeControl = isDesktop && desktopSize;
  const compactDesktop = !fullscreen && showSizeControl && desktopSize.size === 'compact';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const gridId = useId();
  const fitAfterAdd = useRef(false);
  const editor = useTopologyEditor(state, onEdit ? (next, select) => {
    fitAfterAdd.current = Boolean(select && !state.devices[select]);
    const remaining = Object.fromEntries(Object.entries(positions).filter(([id]) => next.devices[id]));
    setPositions(remaining);
    saveTopologyPositions(positionKey, remaining);
    onEdit(next, select);
  } : undefined);
  const pickedId = editor.first ?? activeDeviceId;
  const selectDevice = (id: string) => {
    if (!passiveDeviceIds?.includes(id) && !editor.selectForCable(id)) onSelectDevice(id, fullscreen);
  };
  useLayoutEffect(() => {
    if (fullscreen) dialogRef.current?.showModal();
  }, [fullscreen]);
  function closeFullscreen(destination?: () => void) {
    dialogRef.current?.close();
    setFullscreen(false);
    if (isDesktop) viewport.fit();
    requestAnimationFrame(() => {
      if (destination) destination();
      else fullscreenButton.current?.focus();
    });
  }

  const stpTree = useMemo(() => deriveSpanningTree(state), [state]);
  const channel = useMemo(() => derivePilotChannel(state), [state]);
  const switchCount = useMemo(
    () => Object.values(state.devices).filter((d) => d.vendor === 'cisco-ios' || d.vendor === 'eltex-mes').length,
    [state]
  );

  const { graph, placedLabels, labelTones, fitBox } = useMemo(() => {
    const rawGraph = computeTopologyLayout(state, false, { ...initialPositions, ...positions });
    // Keep sockets flush with card edges; only widen if an unusually long hostname exceeds layout width
    const adjustedNodes = rawGraph.nodes.map((node) => {
      const minW = Math.max(node.width, Math.ceil(node.hostname.length * 9.8 + 56));
      return { ...node, width: minW };
    });
    const adjustedGraph = {
      ...rawGraph,
      nodes: adjustedNodes,
      nodeMap: Object.fromEntries(adjustedNodes.map((n) => [n.id, n])),
    };

    const specs: Record<string, PortLabelSpec> = {};
    const tones: Record<string, 'up' | 'down' | 'stp-blk' | 'lacp-susp' | 'trunk' | 'host'> = {};

    const reservedAreas = [];
    for (const ll of adjustedGraph.links) {
      const link = state.links[ll.index];
      if (!link) continue;
      const ifA = state.devices[link.a]?.interfaces[link.aIf];
      const ifB = state.devices[link.b]?.interfaces[link.bIf];

      const plateA = formatPortPlate(
        state,
        stpTree,
        link.a,
        link.aIf,
        link.up,
        Boolean(ifB?.adminUp),
        overlay
      );
      const plateB = formatPortPlate(
        state,
        stpTree,
        link.b,
        link.bIf,
        link.up,
        Boolean(ifA?.adminUp),
        overlay
      );

      if (!link.up || !ifA?.adminUp || !ifB?.adminUp) {
        // Keep the port captions clear of the PHY Down marker (radius 10 plus stroke).
        const markerRadius = 11;
        reservedAreas.push({
          x0: ll.midX - markerRadius, x1: ll.midX + markerRadius,
          y0: ll.midY - markerRadius, y1: ll.midY + markerRadius,
        });
      }
      specs[ll.a.key] = { text: plateA.text };
      specs[ll.b.key] = { text: plateB.text };
      tones[ll.a.key] = plateA.tone;
      tones[ll.b.key] = plateB.tone;
    }

    const labels = placePortLabels(adjustedGraph, specs, reservedAreas);
    const bounds = computeGraphBounds(adjustedGraph, labels, 16);
    // Keep sensible minimum framing so 1-2 node topologies never blow up awkwardly
    const minW = 540;
    const minH = 260;
    const width = Math.max(bounds.width, minW);
    const height = Math.max(bounds.height, minH);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const box = { x: Math.round(cx - width / 2), y: Math.round(cy - height / 2), width: Math.round(width), height: Math.round(height) };

    return {
      graph: adjustedGraph,
      placedLabels: labels,
      labelTones: tones,
      fitBox: box,
    };
  }, [state, stpTree, overlay, initialPositions, positions]);
  const viewport = useTopologyViewport(
    fitBox, graph.nodeMap, setPositions, selectDevice, onSelectLink,
    (id, point) => {
      const next = { ...positions, [id]: point };
      setPositions(next);
      saveTopologyPositions(positionKey, next);
    },
    () => {
      setPositions({});
      saveTopologyPositions(positionKey, {});
    },
    fullscreen,
    isDesktop ? (fullscreen ? 1.15 : 1.1) : undefined
  );
  useLayoutEffect(() => {
    if (!fitAfterAdd.current) return;
    fitAfterAdd.current = false;
    viewport.fit();
  }, [fitBox, viewport]);
  const { x, y, width, height, zoom } = viewport.view;
  const controls = (
    <>
      <button type="button" className={topologyButton} onClick={viewport.fit}>Вписать</button>
      <button type="button" className={topologyButton} onClick={viewport.reset}>Авторасстановка</button>
    </>
  );
  function openFullscreen() {
    if (isDesktop) viewport.fit();
    setFullscreen(true);
  }

  const sizeControl = showSizeControl ? (
    <div role="group" aria-label="Размер топологии" className="inline-flex shrink-0 rounded-md border border-[#dfd8c8] dark:border-[#35312b] bg-[#ede7da] dark:bg-[#131210] p-0.5">
      {([['compact', 'Компакт'], ['standard', 'Стандарт'], ['fullscreen', 'Во весь экран']] as const).map(([mode, label]) => (
        <button
          key={mode}
          type="button"
          ref={mode === 'fullscreen' && !fullscreen ? fullscreenButton : undefined}
          aria-pressed={mode === (fullscreen ? 'fullscreen' : desktopSize.size)}
          className="px-1.5 py-1 rounded whitespace-nowrap text-xs font-medium text-stone-700 dark:text-[#bfb7a9] hover:text-stone-950 dark:hover:text-[#f5f0e6] aria-pressed:bg-[#fcfaf4] dark:aria-pressed:bg-[#2a2620] aria-pressed:text-stone-950 dark:aria-pressed:text-[#f5f0e6]"
          onClick={() => {
            if (mode === 'fullscreen') {
              if (!fullscreen) openFullscreen();
            } else {
              desktopSize.changeSize(mode);
              viewport.fit();
              if (fullscreen) closeFullscreen();
            }
          }}
        >
          {label}
        </button>
      ))}
    </div>
  ) : null;
  const zoomControls = (
    <div className="ml-auto flex items-center gap-1" role="group" aria-label="Масштаб">
      <button type="button" className={topologyButton} aria-label="Уменьшить масштаб" onClick={() => viewport.zoomBy(1 / 1.2)}>−</button>
      <output className="px-1.5 py-1 text-xs font-mono rounded text-stone-700 dark:text-[#e7e1d6] bg-[#fcfaf4] dark:bg-[#1b1916]">{Math.round(zoom * 100)}%</output>
      <button type="button" className={topologyButton} aria-label="Увеличить масштаб" onClick={() => viewport.zoomBy(1.2)}>+</button>
    </div>
  );
  const layers = [['l1', 'L1'], ['vlan', 'VLAN'], ['stp', 'STP'], ['l3', 'L3 IP']] as const;

  const traceLinkMap = useMemo(() => {
    const map = new Map<number, 'forwarded' | 'blocked'>();
    if (activeTrace) {
      for (const hop of activeTrace.hops) {
        map.set(hop.linkIndex, hop.status);
      }
    }
    return map;
  }, [activeTrace]);

  const singleDevice = fullscreen && isDesktop && graph.nodes.length === 1 ? state.devices[graph.nodes[0].id] : undefined;
  const eltexPorts = Object.values(state.devices)
    .filter((device) => device.vendor === 'eltex-mes')
    .flatMap((device) => Object.values(device.interfaces).filter((port) => /^GigabitEthernet\d/i.test(port.name)));
  const physicalPorts = singleDevice
    ? Object.values(singleDevice.interfaces).filter((port) => /^(FastEthernet|GigabitEthernet|Ethernet|eth)\d/i.test(port.name) && !port.name.includes('.'))
    : [];
  const enabledPorts = physicalPorts.filter((port) => port.adminUp);
  const canvas = (
    <div className={`flex flex-col w-full select-none ${compactDesktop || fitContainer ? 'h-full min-h-0' : 'h-full min-h-[260px]'} ${renderGraph ? 'bg-[#f3eee2]' : 'bg-[#f5f1e6]'} dark:bg-[#131210] rounded-lg border border-[#dfd8c8] dark:border-[#35312b] overflow-hidden`}>
      {fullscreen && (
        <div className="shrink-0 flex flex-wrap items-center gap-1.5 px-3 py-2 bg-[#fcfaf4] dark:bg-[#1b1916] border-b border-[#dfd8c8] dark:border-[#35312b]">
          {layers.map(([id, label]) => (
            <button type="button" key={id} className={topologyButton} aria-pressed={overlay === id} onClick={() => onChangeOverlay(id)}>{label}</button>
          ))}
          {controls}
          {sizeControl}
          <select aria-label="Устройство" className={`${topologyButton} max-w-[10rem] text-base! sm:text-xs!`} value={pickedId} onChange={(event) => selectDevice(event.target.value)}>
            {Object.values(state.devices).filter((device) => !passiveDeviceIds?.includes(device.id)).map((device) => <option key={device.id} value={device.id}>{device.hostname}</option>)}
          </select>
          <button type="button" className={topologyButton} onClick={() => closeFullscreen(onGoToConsole)}>Консоль</button>
          <button type="button" className={topologyButton} onClick={() => closeFullscreen(onGoToTasks)}>Задачи</button>
          <button type="button" autoFocus className={topologyButton} onClick={() => closeFullscreen()}>Выход</button>
          {zoomControls}
        </div>
      )}
      <div className="relative flex-1 min-h-0">

        <svg
          ref={viewport.svgRef}
          {...viewport.pointerHandlers}
          viewBox={`${x} ${y} ${width} ${height}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full block touch-none cursor-grab active:cursor-grabbing"
          role="group"
          aria-label="Интерактивная сетевая топология стенда"
        >
          <defs>
            <pattern id={gridId} width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" className="fill-[#cfc6b4]/75 dark:fill-[#3d372f]/65" />
            </pattern>
          </defs>
          <rect x={x - width * 4} y={y - height * 4} width={width * 9} height={height * 9} fill={`url(#${gridId})`} />

          {renderGraph ? renderGraph(graph, pickedId, selectDevice, onSelectLink) : <>
          {/* Cables & Midpoint Indicators */}
          {graph.links.map((ll) => {
            const link = state.links[ll.index];
            if (!link) return null;

            const devA = state.devices[link.a];
            const devB = state.devices[link.b];
            const ifA = devA?.interfaces[link.aIf];
            const ifB = devB?.interfaces[link.bIf];
            const adminBothUp = Boolean(ifA?.adminUp && ifB?.adminUp);
            const phyUp = link.up && adminBothUp;

            const stpA = stpTree.bridges[link.a]?.ports[link.aIf];
            const stpB = stpTree.bridges[link.b]?.ports[link.bIf];
            const suspended = phyUp && channel?.members.has(link) && !channel.selected.has(link);
            const isStpBlocked = phyUp && (stpA?.portState === 'blocking' || stpB?.portState === 'blocking');

            const traceStatus = traceLinkMap.get(ll.index);
            const isSelected = selectedLinkIndex === ll.index;

            let strokeColor = '#059669'; // PHY Up: solid green
            let strokeDash: string | undefined;
            let strokeWidth = isSelected ? 3.8 : 2.6;

            if (!phyUp) {
              strokeColor = '#e11d48'; // PHY Down: red dashed + (×)
              strokeDash = '7 5';
            } else if (suspended) {
              strokeColor = LACP_SUSP_STROKE; // Physical link up, not selected by the aggregation.
              strokeDash = '3 5';
            } else if (isStpBlocked) {
              strokeColor = '#d97706'; // STP Blocking: orange dashed + (•)
              strokeDash = '6 4';
            } else if (traceStatus === 'forwarded') {
              strokeColor = '#10b981';
              strokeWidth = 4;
            } else if (traceStatus === 'blocked') {
              strokeColor = '#e11d48';
              strokeDash = '6 4';
              strokeWidth = 3.5;
            }

            const socketColorA = !ifA?.adminUp || !link.up
              ? '#e11d48'
              : suspended ? LACP_SUSP_STROKE
              : stpA?.portState === 'blocking'
              ? '#d97706'
              : phyUp
              ? '#10b981'
              : '#e11d48';

            const socketColorB = !ifB?.adminUp || !link.up
              ? '#e11d48'
              : suspended ? LACP_SUSP_STROKE
              : stpB?.portState === 'blocking'
              ? '#d97706'
              : phyUp
              ? '#10b981'
              : '#e11d48';

            return (
              <g
                key={`${link.a}-${link.aIf}-${link.b}-${link.bIf}-${ll.index}`}
                className="cursor-pointer group"
                data-topology-link={ll.index}
                role="button"
                tabIndex={0}
                aria-label={`Кабель ${link.a} ${link.aIf} — ${link.b} ${link.bIf}`}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectLink(ll.index);
                  }
                }}
              >
                {suspended && <title>Линк поднят, порт не вошёл в агрегацию</title>}
                {/* Wide clickable hit area */}
                <path d={ll.pathD} fill="none" stroke="transparent" strokeWidth={18} />

                {/* Selection halo */}
                {isSelected && (
                  <path
                    d={ll.pathD}
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity={0.35}
                    strokeWidth={8}
                    strokeLinecap="round"
                  />
                )}

                {/* Actual Cable */}
                <path
                  d={ll.pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                  strokeDasharray={strokeDash}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Animated Packet Tracer Dot */}
                {traceStatus === 'forwarded' && (
                  <circle r="5" fill="#10b981" stroke="#ffffff" strokeWidth={1.5}>
                    <animateMotion dur="1.25s" repeatCount="indefinite" path={ll.pathD} />
                  </circle>
                )}

                {/* Endpoint Port Status Dots */}
                <circle
                  cx={ll.a.x}
                  cy={ll.a.y}
                  r={4.8}
                  fill={socketColorA}
                  stroke="#ffffff"
                  strokeWidth={1.4}
                />
                <circle
                  cx={ll.b.x}
                  cy={ll.b.y}
                  r={4.8}
                  fill={socketColorB}
                  stroke="#ffffff"
                  strokeWidth={1.4}
                />

                {/* Midpoint (×) for PHY Down */}
                {!phyUp && (
                  <g transform={`translate(${ll.midX}, ${ll.midY})`}>
                    <circle r={10} fill="#fff1f2" stroke="#e11d48" strokeWidth={1.6} />
                    <text
                      y={4}
                      textAnchor="middle"
                      fill="#be123c"
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      ×
                    </text>
                  </g>
                )}

                {/* Midpoint (•) for STP Blocking */}
                {isStpBlocked && (
                  <g transform={`translate(${ll.midX}, ${ll.midY})`}>
                    <circle r={10} fill="#fffbeb" stroke="#d97706" strokeWidth={1.6} />
                    <circle r={3.6} fill="#d97706" />
                  </g>
                )}
              </g>
            );
          })}

          {/* Collision-Free Endpoint Port Plates (Fa0/1 A:10, TRK, SHUT, RP/DP/ND) */}
          {placedLabels.map((lbl) => {
            const tone = labelTones[lbl.key] ?? 'up';
            const boxClass =
              tone === 'down'
                ? 'fill-rose-50 dark:fill-rose-950/95 stroke-rose-400 dark:stroke-rose-700'
                : tone === 'lacp-susp'
                ? 'fill-violet-50 dark:fill-violet-950 stroke-violet-500 dark:stroke-violet-400'
                : tone === 'stp-blk'
                ? 'fill-amber-50 dark:fill-amber-950/95 stroke-amber-400 dark:stroke-amber-600'
                : tone === 'trunk'
                ? 'fill-sky-50 dark:fill-sky-950/95 stroke-sky-400 dark:stroke-sky-600'
                : 'fill-white/95 dark:fill-[#1b1916]/95 stroke-[#bfb5a0] dark:stroke-[#474139]';

            const textClass =
              tone === 'down'
                ? 'fill-rose-800 dark:fill-rose-200'
                : tone === 'lacp-susp'
                ? 'fill-violet-900 dark:fill-violet-200'
                : tone === 'stp-blk'
                ? 'fill-amber-900 dark:fill-amber-200'
                : tone === 'trunk'
                ? 'fill-sky-900 dark:fill-sky-200'
                : 'fill-stone-900 dark:fill-[#f5f0e6]';

            return (
              <g
                key={lbl.key}
                className="cursor-pointer"
                data-topology-link={lbl.linkIndex}
              >
                {lbl.leader && (
                  <line
                    x1={lbl.socketX}
                    y1={lbl.socketY}
                    x2={lbl.x}
                    y2={lbl.y}
                    className="stroke-stone-400/70 dark:stroke-[#575046]/80"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                )}
                <rect
                  x={lbl.x - lbl.width / 2}
                  y={lbl.y - lbl.height / 2}
                  width={lbl.width}
                  height={lbl.height}
                  rx={4.5}
                  className={boxClass}
                  strokeWidth={1.2}
                />
                <text
                  x={lbl.x}
                  y={lbl.y + 4}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                  className={`${textClass} pointer-events-none`}
                >
                  {lbl.text}
                </text>
              </g>
            );
          })}

          {/* Device Cards (Switches, Routers, PC / Linux Hosts) */}
          {graph.nodes.map((node) => {
            const dev = state.devices[node.id];
            if (!dev) return null;
            const isActive = node.id === pickedId;
            const isPassive = Boolean(passiveDeviceIds?.includes(node.id));
            const isHost = node.kind === 'host';
            const isRouter = node.kind === 'router';

            const stpBridge = stpTree.bridges[node.id];
            const isStpRoot = Boolean(stpBridge && stpBridge.rootDevice === node.id && switchCount > 1);
            const hostVlan = isHost ? getAttachedHostVlan(state, node.id) : null;
            const hostVlanStyle = hostVlan !== null ? getVlanBadgeStyle(hostVlan) : null;

            // Compute whether host has active L1 carrier + adminUp
            const hostLink = isHost
              ? state.links.find((l) => l.a === node.id || l.b === node.id)
              : undefined;
            const hostNic = isHost ? Object.values(dev.interfaces)[0] : undefined;
            const peerIf =
              hostLink && isHost
                ? state.devices[hostLink.a === node.id ? hostLink.b : hostLink.a]?.interfaces[
                    hostLink.a === node.id ? hostLink.bIf : hostLink.aIf
                  ]
                : undefined;
            const hostOperUp = !isHost
              ? true
              : Boolean(hostNic?.adminUp && (!hostLink || (hostLink.up && (peerIf?.adminUp ?? true))));

            const subtitle = isPassive ? 'Общий сегмент · без консоли' : getDeviceSubtitle(dev, node.kind, overlay, stpTree, hostOperUp);
            const w = node.width;
            const h = node.height;

            return (
              <g
                key={node.id}
                transform={`translate(${node.x - w / 2}, ${node.y - h / 2})`}
                className={isPassive ? undefined : "cursor-pointer"}
                data-topology-node={isPassive ? undefined : node.id}
                role={isPassive ? "img" : "button"}
                tabIndex={isPassive ? undefined : 0}
                aria-label={isPassive ? `${node.hostname}, пассивный сегмент без консоли` : `Выбрать узел ${node.hostname}`}
                onKeyDown={isPassive ? undefined : (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectDevice(node.id);
                  }
                }}
              >
                {/* Outer Active Glow */}
                {isActive && (
                  <rect
                    x={-3}
                    y={-3}
                    width={w + 6}
                    height={h + 6}
                    rx={isHost ? 13 : 10}
                    fill="none"
                    className={isHost ? 'stroke-emerald-500/40' : 'stroke-[#1e3a8a]/35 dark:stroke-sky-400/40'}
                    strokeWidth={3}
                  />
                )}

                {/* Main Device Card */}
                <rect
                  width={w}
                  height={h}
                  rx={isHost ? 10 : 8}
                  className={
                    isActive
                      ? isHost
                        ? 'fill-[#fcfaf4] dark:fill-[#24211c] stroke-emerald-600 dark:stroke-emerald-400'
                        : 'fill-[#fcfaf4] dark:fill-[#24211c] stroke-[#1e3a8a] dark:stroke-sky-400'
                      : isHost
                      ? 'fill-[#f0ebe0] dark:fill-[#1b1916] stroke-[#c7beab] dark:stroke-[#3d372f] hover:stroke-emerald-600 dark:hover:stroke-emerald-400'
                      : 'fill-[#fcfaf4] dark:fill-[#1b1916] stroke-[#c7beab] dark:stroke-[#3d372f] hover:stroke-[#1e3a8a] dark:hover:stroke-sky-400'
                  }
                  strokeWidth={isActive ? 2.4 : 1.4}
                />

                {/* Top Role Strip inside card (explicit SVG fontSize prevents overlap with right badges) */}
                <text
                  x={10}
                  y={17.5}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                  className={
                    isHost
                      ? 'fill-emerald-700 dark:fill-emerald-400'
                      : isRouter
                      ? 'fill-indigo-700 dark:fill-indigo-300'
                      : 'fill-stone-500 dark:fill-[#a89f91]'
                  }
                >
                  {isPassive
                    ? 'L2-СЕГМЕНТ'
                    : isHost
                    ? isActive && hostVlan !== null
                      ? 'PC'
                      : 'PC / LINUX'
                    : `${isRouter ? (isActive && isStpRoot ? 'RT' : 'ROUTER') : (isActive && isStpRoot ? 'SW' : 'SWITCH')} · ${getDeviceOsShortCode(dev)}`}
                </text>

                {/* Top-Right Contextual Status Badges inside card */}
                {isHost && hostVlan !== null && hostVlanStyle && (
                  <g transform={`translate(${w - 42}, 6)`}>
                    <rect
                      width={34}
                      height={16}
                      rx={4}
                      fill={hostVlanStyle.fill}
                      stroke={hostVlanStyle.stroke}
                      strokeWidth={1}
                    />
                    <text
                      x={17}
                      y={11.5}
                      textAnchor="middle"
                      fill={hostVlanStyle.text}
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      V{hostVlan}
                    </text>
                  </g>
                )}

                {!isHost && isStpRoot && (
                  <g transform={`translate(${w - (isActive ? 104 : 58)}, 6)`}>
                    <rect
                      width={50}
                      height={16}
                      rx={4}
                      fill="#fef3c7"
                      stroke="#d97706"
                      strokeWidth={1}
                    />
                    <text
                      x={25}
                      y={11.5}
                      textAnchor="middle"
                      fill="#92400e"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      ★ ROOT
                    </text>
                  </g>
                )}

                {!isHost && isActive && (
                  <g transform={`translate(${w - 48}, 6)`}>
                    <rect
                      width={40}
                      height={16}
                      rx={4}
                      className="fill-[#1e3a8a] dark:fill-sky-600"
                    />
                    <text
                      x={20}
                      y={11.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      • CLI
                    </text>
                  </g>
                )}

                {isHost && isActive && (
                  <g transform={`translate(${w - (hostVlan !== null ? 88 : 48)}, 6)`}>
                    <rect width={40} height={16} rx={4} fill="#059669" />
                    <text
                      x={20}
                      y={11.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      • CLI
                    </text>
                  </g>
                )}

                {/* Large, Unclipped Device Hostname */}
                <text
                  x={w / 2}
                  y={44}
                  textAnchor="middle"
                  fontSize="15.5"
                  fontWeight="700"
                  className="fill-stone-950 dark:fill-white tracking-tight"
                >
                  {node.hostname}
                </text>

                {/* Bottom Plate: IP/mask plate on PCs, clean metadata bar on Switches/Routers */}
                {isHost ? (
                  <g transform={`translate(9, ${h - 27})`}>
                    <rect
                      width={w - 18}
                      height={19}
                      rx={4}
                      className={
                        hostOperUp
                          ? 'fill-[#fcfaf4] dark:fill-[#131210]/95 stroke-[#d6cebc] dark:stroke-[#3d372f]'
                          : 'fill-rose-50 dark:fill-rose-950/80 stroke-rose-300 dark:stroke-rose-700'
                      }
                      strokeWidth={1}
                    />
                    <text
                      x={(w - 18) / 2}
                      y={13}
                      textAnchor="middle"
                      className={
                        hostOperUp
                          ? 'fill-stone-800 dark:fill-[#e7e1d6] text-[10px] font-mono font-medium'
                          : 'fill-rose-700 dark:fill-rose-300 text-[10px] font-mono font-semibold'
                      }
                    >
                      {subtitle}
                    </text>
                  </g>
                ) : (
                  <text
                    x={w / 2}
                    y={h - 11}
                    textAnchor="middle"
                    className="fill-stone-500 dark:fill-[#bfb7a9] text-[10.5px] font-mono"
                  >
                    {subtitle}
                  </text>
                )}
              </g>
            );
          })}
          </>}
        </svg>
      </div>

      {eltexPorts.length > 0 && (
        <ul aria-label="Порты Eltex" className="shrink-0 flex flex-wrap gap-x-4 gap-y-2 px-3 py-2 border-t border-[#dfd8c8] dark:border-[#35312b] text-xs text-stone-700 dark:text-[#e7e1d6]">
          {eltexPorts.map((port) => (
            <li key={port.name} className="font-mono whitespace-nowrap">
              {port.name.replace(/^GigabitEthernet/i, 'gi')} · admin {port.adminUp ? 'up' : 'down'}
            </li>
          ))}
        </ul>
      )}
      {singleDevice && singleDevice.vendor !== 'eltex-mes' && (
        <aside aria-label="Состояние портов" className="self-center mb-3 mx-3 px-3 py-2 shrink-0 rounded-lg border border-[#dfd8c8] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-xs text-stone-700 dark:text-[#e7e1d6]">
          <p className="font-semibold">{singleDevice.hostname} · Порты включены {enabledPorts.length}/{physicalPorts.length}</p>
          {enabledPorts.length > 0 && (
            <p className="mt-1 font-mono">{enabledPorts.slice(0, 6).map((port) => shortIf(port.name)).join(' · ')}
              {enabledPorts.length > 6 && ` · +${enabledPorts.length - 6}`}
            </p>
          )}
        </aside>
      )}
      {!fullscreen && (
        <div className="shrink-0 flex flex-wrap items-center gap-1.5 px-3 py-2 bg-[#fcfaf4] dark:bg-[#1b1916] border-t border-[#dfd8c8] dark:border-[#35312b]">
          {controls}
          {sizeControl ?? (!hideFullscreenButton && <button type="button" ref={fullscreenButton} className={topologyButton} onClick={openFullscreen}>На весь экран</button>)}
          {zoomControls}
        </div>
      )}
      {editor.toolbar(activeDeviceId, selectedLinkIndex)}
      {/* Unified Link Legend Bar */}
      <div
        className={`shrink-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 ${
          compact ? 'py-1.5 text-[10.5px]' : 'py-2 text-[11px]'
        } bg-[#fcfaf4] dark:bg-[#1b1916] border-t border-[#dfd8c8] dark:border-[#35312b] text-stone-600 dark:text-[#bfb7a9]`}
      >
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="inline-block w-4 h-0.5 bg-emerald-600 rounded-full" />
            <span>PHY Up</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="inline-block w-4 border-t-2 border-dashed border-rose-600" />
            <span className="text-rose-700 dark:text-rose-400 font-semibold">(×)</span>
            <span>PHY Down</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="inline-block w-4 border-t-2 border-dashed border-amber-600" />
            <span className="text-amber-700 dark:text-amber-400 font-semibold">(•)</span>
            <span>STP Blocking</span>
          </span>
          {channel && (
            <span className="inline-flex items-baseline gap-1.5">
              <span aria-hidden="true" className="inline-block w-4 shrink-0 border-t-2 border-dotted" style={{ borderColor: LACP_SUSP_STROKE }} />
              <span><strong>SUSP</strong>: линк есть, порт не вошёл в агрегат</span>
            </span>
          )}
        </div>
        {!compact && !compactDesktop && !renderGraph && (
          <span className="text-[10.5px] text-stone-500 dark:text-[#9e9688] hidden sm:inline">
            Клик по узлу — консоль / Ping из PC · Клик по кабелю — обрыв L1
          </span>
        )}
      </div>
    </div>
  );

  return (
    <>
      {!fullscreen && canvas}
      {fullscreen && createPortal(
        <dialog ref={dialogRef} aria-label="Полноэкранная топология"
          className="fixed inset-0 w-full h-dvh max-w-none max-h-none m-0 p-0 border-0 overflow-hidden"
          onCancel={(event) => { event.preventDefault(); closeFullscreen(); }}>
          {canvas}
        </dialog>,
        document.body
      )}
    </>
  );
};
