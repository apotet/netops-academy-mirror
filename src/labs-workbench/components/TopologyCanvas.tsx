import React, { useMemo } from 'react';
import type { NetworkState } from '../../cli-lab/engine/types';
import { deriveSpanningTree, isStpLinkForwarding } from '../../cli-lab/engine/SpanningTree';
import type { PacketPathTrace } from '../engines/ciscoBridge';

export type TopologyOverlayMode = 'l1' | 'vlan' | 'stp' | 'l3';

interface TopologyCanvasProps {
  readonly state: NetworkState;
  readonly activeDeviceId: string;
  readonly overlay: TopologyOverlayMode;
  readonly selectedLinkIndex: number | null;
  readonly activeTrace: PacketPathTrace | null;
  readonly onSelectDevice: (deviceId: string) => void;
  readonly onSelectLink: (linkIndex: number) => void;
}

interface PositionedNode {
  id: string;
  x: number;
  y: number;
  kind: 'switch' | 'router' | 'host';
  hostname: string;
  ipLabel?: string;
  stpRoot?: boolean;
  vlanSummary?: string;
}

function computeLayout(state: NetworkState): PositionedNode[] {
  const devices = Object.values(state.devices);
  const switches = devices.filter((d) => d.vendor === 'cisco-ios');
  const hosts = devices.filter((d) => d.vendor === 'linux-host');
  const tree = deriveSpanningTree(state);

  const positions = new Map<string, { x: number; y: number }>();

  // Deterministic architectural layout tuned for 1, 2, 3, and 4+ switch topologies
  if (switches.length === 1) {
    positions.set(switches[0].id, { x: 400, y: 170 });
  } else if (switches.length === 2) {
    positions.set(switches[0].id, { x: 240, y: 175 });
    positions.set(switches[1].id, { x: 560, y: 175 });
  } else if (switches.length === 3) {
    positions.set(switches[0].id, { x: 185, y: 195 });
    positions.set(switches[1].id, { x: 400, y: 105 });
    positions.set(switches[2].id, { x: 615, y: 195 });
  } else {
    // 4+ switches in clean ring / grid
    const ringCoords = [
      { x: 255, y: 118 },
      { x: 545, y: 118 },
      { x: 545, y: 262 },
      { x: 255, y: 262 },
    ];
    switches.forEach((sw, i) => {
      if (i < ringCoords.length) {
        positions.set(sw.id, ringCoords[i]);
      } else {
        const angle = (i / switches.length) * Math.PI * 2 - Math.PI / 2;
        positions.set(sw.id, {
          x: Math.round(400 + Math.cos(angle) * 210),
          y: Math.round(190 + Math.sin(angle) * 115),
        });
      }
    });
  }

  // Place hosts radially next to their parent switch
  const hostsPerSwitch = new Map<string, string[]>();
  for (const h of hosts) {
    const link = state.links.find((l) => l.a === h.id || l.b === h.id);
    const swId = link ? (link.a === h.id ? link.b : link.a) : switches[0]?.id ?? '';
    const arr = hostsPerSwitch.get(swId) ?? [];
    arr.push(h.id);
    hostsPerSwitch.set(swId, arr);
  }

  for (const [swId, hIds] of hostsPerSwitch.entries()) {
    const swPos = positions.get(swId) ?? { x: 400, y: 180 };
    const isLeft = swPos.x < 400;
    const isTop = swPos.y < 190;
    hIds.forEach((hId, idx) => {
      if (switches.length === 1) {
        const spread = (idx - (hIds.length - 1) / 2) * 170;
        positions.set(hId, { x: Math.max(95, Math.min(705, swPos.x + spread)), y: 300 });
      } else {
        const dx = isLeft ? -155 : 155;
        const dy = hIds.length > 1 ? (idx === 0 ? -42 : 42) : isTop ? -36 : 36;
        positions.set(hId, {
          x: Math.max(82, Math.min(718, swPos.x + dx)),
          y: Math.max(54, Math.min(326, swPos.y + dy)),
        });
      }
    });
  }

  return devices.map((dev) => {
    const pos = positions.get(dev.id) ?? { x: 400, y: 180 };
    const isRouter = dev.hostname.toUpperCase().startsWith('R') && Object.values(dev.interfaces).some((i) => !i.switchport && i.ipv4);
    const kind = dev.vendor === 'linux-host' ? 'host' : isRouter ? 'router' : 'switch';
    const ipIface = Object.values(dev.interfaces).find((i) => i.ipv4);
    const ipLabel = ipIface?.ipv4 ? `${ipIface.ipv4.address}/${ipIface.ipv4.prefix}` : undefined;
    const vlans = Object.keys(dev.vlans)
      .map(Number)
      .filter((v) => v !== 1)
      .sort((a, b) => a - b);
    const stpBridge = tree.bridges[dev.id];
    const stpRoot = stpBridge ? stpBridge.rootDevice === dev.id && switches.length > 1 : false;

    return {
      id: dev.id,
      x: pos.x,
      y: pos.y,
      kind,
      hostname: dev.hostname,
      ipLabel,
      stpRoot,
      vlanSummary: vlans.length ? `VLAN ${vlans.join(',')}` : undefined,
    };
  });
}

function shortPort(name: string): string {
  return name.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi');
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  state,
  activeDeviceId,
  overlay,
  selectedLinkIndex,
  activeTrace,
  onSelectDevice,
  onSelectLink,
}) => {
  const nodes = useMemo(() => computeLayout(state), [state]);
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const stpTree = useMemo(() => deriveSpanningTree(state), [state]);

  const traceLinkMap = useMemo(() => {
    const map = new Map<number, 'forwarded' | 'blocked'>();
    if (activeTrace) {
      for (const hop of activeTrace.hops) {
        map.set(hop.linkIndex, hop.status);
      }
    }
    return map;
  }, [activeTrace]);

  return (
    <div className="relative w-full h-full min-h-[300px] select-none bg-[#f3eee2] dark:bg-[#08101d] rounded-lg border border-[#dfd8c8] dark:border-slate-800 overflow-hidden">
      {/* Subtle engineering blueprint dot grid */}
      <svg
        viewBox="0 0 800 380"
        className="w-full h-full block"
        role="img"
        aria-label="Интерактивная сетевая топология стенда"
      >
        <defs>
          <pattern id="topo-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" className="fill-[#cfc6b4]/80 dark:fill-slate-700/50" />
          </pattern>
        </defs>
        <rect width="800" height="380" fill="url(#topo-grid)" />

        {/* Links */}
        {state.links.map((link, idx) => {
          const a = nodeMap.get(link.a);
          const b = nodeMap.get(link.b);
          if (!a || !b) return null;

          const devA = state.devices[link.a];
          const devB = state.devices[link.b];
          const ifA = devA?.interfaces[link.aIf];
          const ifB = devB?.interfaces[link.bIf];
          const adminBothUp = Boolean(ifA?.adminUp && ifB?.adminUp);
          const linkOperUp = link.up && adminBothUp;

          const stpA = stpTree.bridges[link.a]?.ports[link.aIf];
          const stpB = stpTree.bridges[link.b]?.ports[link.bIf];
          const isStpBlocked = stpA?.portState === 'blocking' || stpB?.portState === 'blocking';
          const isTrunk = ifA?.switchport?.mode === 'trunk' || ifB?.switchport?.mode === 'trunk';
          const traceStatus = traceLinkMap.get(idx);
          const isSelected = selectedLinkIndex === idx;

          // Determine visual stroke strictly paired with text labels (no hue-only signaling!)
          let strokeClass = 'stroke-slate-400 dark:stroke-slate-600';
          let strokeDash: string | undefined;
          let strokeWidth = isSelected ? 3.2 : 2;

          if (!link.up) {
            strokeClass = 'stroke-rose-500 dark:stroke-rose-500';
            strokeDash = '6 5';
          } else if (!adminBothUp) {
            strokeClass = 'stroke-amber-500/80 dark:stroke-amber-400/70';
            strokeDash = '4 4';
          } else if (overlay === 'stp' && isStpBlocked) {
            strokeClass = 'stroke-amber-500 dark:stroke-amber-400';
            strokeDash = '6 4';
          } else if (traceStatus === 'forwarded') {
            strokeClass = 'stroke-emerald-500 dark:stroke-emerald-400';
            strokeWidth = 3.5;
          } else if (traceStatus === 'blocked') {
            strokeClass = 'stroke-rose-500 dark:stroke-rose-400';
            strokeDash = '5 4';
            strokeWidth = 3;
          } else if (isTrunk && linkOperUp) {
            strokeClass = 'stroke-sky-600 dark:stroke-sky-400';
            strokeWidth = isSelected ? 3.2 : 2.5;
          } else if (linkOperUp) {
            strokeClass = 'stroke-emerald-600/80 dark:stroke-emerald-400/75';
          }

          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;

          // Endpoint label positions (24% from each end)
          const ax = a.x + (b.x - a.x) * 0.25;
          const ay = a.y + (b.y - a.y) * 0.25;
          const bx = b.x + (a.x - b.x) * 0.25;
          const by = b.y + (a.y - b.y) * 0.25;

          const midLabel = !link.up
            ? 'DOWN (L1)'
            : !adminBothUp
            ? 'ADMIN DOWN'
            : overlay === 'stp' && isStpBlocked
            ? 'STP BLK'
            : overlay === 'vlan' && isTrunk
            ? `TRUNK ${(ifA?.switchport?.trunkAllowed ?? ifB?.switchport?.trunkAllowed ?? []).join(',') || 'none'}`
            : overlay === 'vlan' && !isTrunk
            ? `V${ifA?.switchport?.accessVlan ?? ifB?.switchport?.accessVlan ?? '1'}`
            : isTrunk
            ? '802.1Q'
            : '';

          const fwdVlan10 = isStpLinkForwarding(state, stpTree, link, 10);

          return (
            <g
              key={`${link.a}-${link.aIf}-${link.b}-${link.bIf}-${idx}`}
              className="cursor-pointer group"
              onClick={() => onSelectLink(idx)}
            >
              {/* Wide invisible hit target for easy clicking on desktop & mobile */}
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={18} />
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                className={`${strokeClass} transition-colors duration-150`}
                strokeWidth={strokeWidth}
                strokeDasharray={strokeDash}
              />

              {/* Animated packet tracer pulse along forwarded path */}
              {traceStatus === 'forwarded' && (
                <circle r="4.5" className="fill-emerald-500 dark:fill-emerald-300">
                  <animateMotion
                    dur="1.3s"
                    repeatCount="indefinite"
                    path={`M${a.x},${a.y} L${b.x},${b.y}`}
                  />
                </circle>
              )}

              {/* Port labels */}
              <text
                x={ax}
                y={ay - 6}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono pointer-events-none"
              >
                {shortPort(link.aIf)}
                {overlay === 'stp' && stpA ? ` · ${stpA.portRole === 'root' ? 'R' : stpA.portRole === 'designated' ? 'D' : stpA.portState === 'blocking' ? 'BLK' : '—'}` : ''}
              </text>
              <text
                x={bx}
                y={by - 6}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono pointer-events-none"
              >
                {shortPort(link.bIf)}
                {overlay === 'stp' && stpB ? ` · ${stpB.portRole === 'root' ? 'R' : stpB.portRole === 'designated' ? 'D' : stpB.portState === 'blocking' ? 'BLK' : '—'}` : ''}
              </text>

              {/* Midpoint state label */}
              {(midLabel || isSelected) && (
                <g transform={`translate(${mx}, ${my})`}>
                  <rect
                    x={-40}
                    y={-10}
                    width={80}
                    height={19}
                    rx={4}
                    className={
                      !link.up || traceStatus === 'blocked'
                        ? 'fill-rose-50 dark:fill-rose-950/90 stroke-rose-400 dark:stroke-rose-700'
                        : isStpBlocked
                        ? 'fill-amber-50 dark:fill-amber-950/90 stroke-amber-400 dark:stroke-amber-700'
                        : isSelected
                        ? 'fill-[#eef2ff] dark:fill-sky-950/90 stroke-[#1e3a8a] dark:stroke-sky-500'
                        : 'fill-[#fcfaf4]/95 dark:fill-slate-900/95 stroke-[#dfd8c8] dark:stroke-slate-700'
                    }
                    strokeWidth={1}
                  />
                  <text
                    y={3}
                    textAnchor="middle"
                    className={
                      !link.up || traceStatus === 'blocked'
                        ? 'fill-rose-700 dark:fill-rose-300 text-[9px] font-mono font-semibold'
                        : isStpBlocked
                        ? 'fill-amber-800 dark:fill-amber-300 text-[9px] font-mono font-semibold'
                        : 'fill-slate-700 dark:fill-slate-200 text-[9px] font-mono font-medium'
                    }
                  >
                    {midLabel || (fwdVlan10 ? 'UP · FWD' : 'UP')}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Devices & Linux Hosts */}
        {nodes.map((node) => {
          const isActive = node.id === activeDeviceId;
          const isHost = node.kind === 'host';
          const width = isHost ? 104 : 118;
          const height = isHost ? 46 : 54;

          return (
            <g
              key={node.id}
              transform={`translate(${node.x - width / 2}, ${node.y - height / 2})`}
              className="cursor-pointer"
              onClick={() => onSelectDevice(node.id)}
              role="button"
              tabIndex={0}
              aria-label={`Выбрать узел ${node.hostname}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectDevice(node.id);
                }
              }}
            >
              <rect
                width={width}
                height={height}
                rx={isHost ? 8 : 6}
                className={
                  isActive
                    ? 'fill-[#fcfaf4] dark:fill-slate-900 stroke-[#1e3a8a] dark:stroke-sky-400'
                    : isHost
                    ? 'fill-[#ede7da] dark:fill-slate-900/85 stroke-[#cfc6b4] dark:stroke-slate-700 hover:stroke-stone-500'
                    : 'fill-[#fcfaf4] dark:fill-slate-900/95 stroke-[#cfc6b4] dark:stroke-slate-700 hover:stroke-[#1e3a8a]'
                }
                strokeWidth={isActive ? 2.2 : 1.2}
              />

              {/* Subtle hardware type header text (clean metadata, no pills) */}
              <text
                x={10}
                y={16}
                className={
                  isActive
                    ? 'fill-sky-700 dark:fill-sky-300 text-[9px] font-mono font-semibold'
                    : 'fill-slate-500 dark:fill-slate-400 text-[9px] font-mono'
                }
              >
                {isHost ? 'LINUX HOST' : node.kind === 'router' ? 'IOS ROUTER' : 'CISCO L2'}
                {node.stpRoot ? ' · ROOT' : ''}
              </text>

              {/* Hostname */}
              <text
                x={10}
                y={33}
                className="fill-slate-900 dark:fill-slate-100 text-[13px] font-semibold"
              >
                {node.hostname}
              </text>

              {/* Bottom contextual readout (L3 IP or VLANs) */}
              <text
                x={10}
                y={height - 7}
                className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono"
              >
                {overlay === 'l3' || isHost
                  ? node.ipLabel ?? 'no ipv4'
                  : node.vlanSummary ?? (node.ipLabel ?? 'VLAN 1')}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Quiet bottom-left canvas hint */}
      <div className="absolute bottom-2.5 left-3 pointer-events-none text-[11px] text-stone-600 dark:text-slate-400 bg-[#fcfaf4]/90 dark:bg-slate-900/85 px-2.5 py-1 rounded border border-[#dfd8c8] dark:border-slate-800/80">
        Клик по узлу — переключить консоль (Cisco IOS / Linux) · Клик по линку — инспектор и отказ L1
      </div>
    </div>
  );
};
