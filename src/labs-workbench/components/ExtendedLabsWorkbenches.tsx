import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Code2,
  Filter,
  GitBranch,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unplug,
} from 'lucide-react';
import type { Scenario } from '../../cli-lab/engine/types';
import {
  compileBuilderToCliScenario,
  createInitialBuilderTopology,
  createInitialCloudState,
  DEFAULT_INVENTORY_JSON,
  evaluateBuilderStp,
  evaluateCloudArchitecture,
  evaluateDeclarativeInventory,
  filterPacketFrames,
  PACKET_LAB_SCENARIOS,
  type BuilderTopologyState,
  type CloudSegmentId,
} from '../engines/otherLabsEngine';

/* ============================================================================
 * 3. PACKET LAB WORKBENCH
 * ============================================================================ */

export const PacketLabWorkbench: React.FC = () => {
  const [scenarioId, setScenarioId] = useState(PACKET_LAB_SCENARIOS[0].id);
  const scenario = useMemo(
    () => PACKET_LAB_SCENARIOS.find((s) => s.id === scenarioId) ?? PACKET_LAB_SCENARIOS[0],
    [scenarioId]
  );
  const [query, setQuery] = useState('');
  const [selectedFrameId, setSelectedFrameId] = useState<number>(scenario.frames[0].id);
  const [pickedAnswer, setPickedAnswer] = useState<string | null>(null);

  const visibleFrames = useMemo(() => filterPacketFrames(scenario.frames, query), [scenario.frames, query]);
  const activeFrame =
    visibleFrames.find((f) => f.id === selectedFrameId) ?? visibleFrames[0] ?? scenario.frames[0];

  function selectScenario(id: string) {
    setScenarioId(id);
    const next = PACKET_LAB_SCENARIOS.find((s) => s.id === id) ?? PACKET_LAB_SCENARIOS[0];
    setSelectedFrameId(next.frames[0].id);
    setQuery('');
    setPickedAnswer(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8c8] dark:border-slate-800">
        <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-sm text-stone-600 dark:text-slate-300 w-full sm:w-auto min-w-0">
          <span className="font-medium whitespace-nowrap">Захват трафика</span>
          <select
            value={scenarioId}
            onChange={(e) => selectScenario(e.target.value)}
            className="w-full min-w-0 max-w-full sm:w-auto sm:max-w-[440px] truncate rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-stone-900 dark:text-slate-100"
          >
            {PACKET_LAB_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            Кадров: {visibleFrames.length}/{scenario.frames.length}
          </span>
        </div>
      </div>

      {/* Synchronized Hop Path Diagram */}
      <div className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-3">
        <p className="text-xs text-stone-600 dark:text-slate-300">{scenario.summary}</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {scenario.hops.map((hop, idx) => {
            const isActiveHop = activeFrame?.hopNode === hop.id;
            const isDropHere = isActiveHop && activeFrame?.verdict === 'dropped';
            return (
              <div
                key={hop.id}
                className={`p-3 rounded-md border transition-colors ${
                  isDropHere
                    ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/40'
                    : isActiveHop
                    ? 'border-[#1e3a8a] dark:border-sky-400 bg-[#eef1f8] dark:bg-sky-950/40'
                    : 'border-[#dfd8c8] dark:border-slate-800 bg-[#f3eee2] dark:bg-slate-950/40'
                }`}
              >
                <div className="text-[11px] font-mono text-stone-500 dark:text-slate-400">
                  Hop 0{idx + 1} {isActiveHop ? (isDropHere ? '· DROP' : '· ACTIVE') : ''}
                </div>
                <div className="text-xs font-semibold text-stone-900 dark:text-slate-100 mt-0.5">{hop.label}</div>
                <div className="text-[11px] font-mono text-stone-500 dark:text-slate-400 mt-0.5">{hop.role}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Wireshark-Style Display Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[240px] flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900">
          <Filter className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Фильтр захвата: vlan == 10, vlan == 20, proto == arp, ip.dst == 10.10.20.20, drop..."
            className="w-full bg-transparent text-xs font-mono text-stone-900 dark:text-slate-100 placeholder:text-stone-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-stone-500 hover:text-stone-900 dark:hover:text-slate-100"
            >
              Сброс
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {['vlan == 10', 'vlan == 20', 'proto == arp', 'drop'].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setQuery(preset)}
              className="px-2.5 py-1.5 text-[11px] font-mono rounded-md border border-[#dfd8c8] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-800 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-700"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Split: Frame Table + Decoded Header Tree */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-7 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-[11.5px]">
            <thead>
              <tr className="border-b border-[#dfd8c8] dark:border-slate-800 text-stone-500 dark:text-slate-400 bg-[#f3eee2] dark:bg-slate-950/60">
                <th className="py-2 px-3">#</th>
                <th className="py-2 px-2">Точка</th>
                <th className="py-2 px-2">Прот.</th>
                <th className="py-2 px-2">VLAN</th>
                <th className="py-2 px-2">Состояние</th>
                <th className="py-2 px-3">Описание</th>
              </tr>
            </thead>
            <tbody>
              {visibleFrames.map((f) => {
                const isSelected = activeFrame?.id === f.id;
                return (
                  <tr
                    key={f.id}
                    onClick={() => setSelectedFrameId(f.id)}
                    className={`cursor-pointer border-b border-[#ece5d7] dark:border-slate-800/70 transition-colors ${
                      isSelected
                        ? 'bg-[#eef1f8] dark:bg-sky-950/50 text-stone-950 dark:text-white'
                        : 'text-stone-700 dark:text-slate-300 hover:bg-[#f3eee2] dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2 px-3 tabular-nums">{f.id}</td>
                    <td className="py-2 px-2 whitespace-nowrap">{f.observationPoint}</td>
                    <td className="py-2 px-2 font-semibold">{f.proto}</td>
                    <td className="py-2 px-2 tabular-nums">{f.vlanTag ?? 'untagged'}</td>
                    <td className="py-2 px-2">
                      <span
                        className={
                          f.verdict === 'dropped'
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : f.verdict === 'rewritten'
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {f.verdict === 'dropped' ? 'DROP' : f.verdict === 'rewritten' ? 'L3 REWRITE' : 'FWD'}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-sans text-xs">{f.info}</td>
                  </tr>
                );
              })}
              {!visibleFrames.length && (
                <tr>
                  <td colSpan={6} className="py-6 text-center font-sans text-stone-500">
                    По фильтру «{query}» кадры не найдены.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Protocol Header Inspector + Verification Question */}
        <div className="xl:col-span-5 space-y-4">
          {activeFrame && (
            <div className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[#ece5d7] dark:border-slate-800 pb-2">
                <span className="font-semibold text-stone-900 dark:text-slate-100">
                  Декодер кадра #{activeFrame.id} · {activeFrame.observationPoint}
                </span>
                <span className="font-mono text-stone-500 tabular-nums">{activeFrame.timeMs} ms</span>
              </div>

              <div className="space-y-2 font-mono text-[11.5px]">
                <div className="p-2.5 rounded bg-[#f3eee2] dark:bg-slate-950 border border-[#dfd8c8] dark:border-slate-800">
                  <div className="text-stone-500 mb-1">L2 · Ethernet II {activeFrame.vlanTag ? '+ IEEE 802.1Q' : ''}</div>
                  <div>Src MAC: {activeFrame.ethSrc}</div>
                  <div>Dst MAC: {activeFrame.ethDst}</div>
                  <div>EtherType: {activeFrame.ethType}</div>
                  {activeFrame.vlanTag !== undefined && (
                    <div className="text-[#1e3a8a] dark:text-sky-400 font-semibold">802.1Q Tag: VID {activeFrame.vlanTag}</div>
                  )}
                </div>

                {activeFrame.ipSrc && (
                  <div className="p-2.5 rounded bg-[#f3eee2] dark:bg-slate-950 border border-[#dfd8c8] dark:border-slate-800">
                    <div className="text-stone-500 mb-1">L3 · IPv4 Header</div>
                    <div>Src IP: {activeFrame.ipSrc}</div>
                    <div>Dst IP: {activeFrame.ipDst}</div>
                    <div>TTL: {activeFrame.ttl}</div>
                  </div>
                )}
              </div>

              <p className="text-stone-600 dark:text-slate-300 leading-relaxed">{activeFrame.explanation}</p>
            </div>
          )}

          {/* Engineering Diagnosis Check */}
          <div className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2.5 text-xs">
            <div className="font-semibold text-stone-900 dark:text-slate-100">{scenario.question}</div>
            <div className="space-y-1.5">
              {scenario.options.map((opt) => {
                const selected = pickedAnswer === opt.id;
                const isCorrect = opt.id === scenario.correctOptionId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPickedAnswer(opt.id)}
                    className={`w-full text-left px-3 py-2 rounded-md border transition-colors ${
                      selected
                        ? isCorrect
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                          : 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                        : 'border-[#dfd8c8] dark:border-slate-800 hover:border-[#b5ab96] text-stone-700 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {pickedAnswer && (
              <div className="text-xs pt-1 text-stone-600 dark:text-slate-300">
                {pickedAnswer === scenario.correctOptionId
                  ? scenario.solutionNote
                  : 'Проверьте заголовки кадра в декодере выше и попробуйте снова.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. NETWORK BUILDER WORKBENCH (Interactive Topology + Live CST STP + CLI Handoff!)
 * ============================================================================ */

interface NetworkBuilderWorkbenchProps {
  readonly onOpenInCli: (scenario: Scenario) => void;
}

export const NetworkBuilderWorkbench: React.FC<NetworkBuilderWorkbenchProps> = ({ onOpenInCli }) => {
  const [topo, setTopo] = useState<BuilderTopologyState>(() => createInitialBuilderTopology());
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>('Кликните «Соединить узлы» и выберите два устройства, или измените STP Priority и откройте схему в реальном Network CLI.');

  const stpEval = useMemo(() => evaluateBuilderStp(topo), [topo]);

  function addNode(kind: 'switch' | 'host') {
    const count = topo.nodes.filter((n) => n.kind === kind).length + 1;
    const id = kind === 'switch' ? `sw${count}` : `pc${count}`;
    if (topo.nodes.some((n) => n.id === id)) return;
    const x = kind === 'switch' ? 180 + ((count * 130) % 460) : 120 + ((count * 150) % 560);
    const y = kind === 'switch' ? 245 : 310;
    setTopo((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      nodes: [
        ...prev.nodes,
        {
          id,
          hostname: id.toUpperCase(),
          kind,
          x,
          y,
          stpPriority: kind === 'switch' ? 32768 : undefined,
          ip: kind === 'host' ? `10.10.10.${10 + count}` : undefined,
        },
      ],
    }));
    setNotice(`Добавлен узел ${id.toUpperCase()} (топология rev.${topo.revision + 1}).`);
  }

  function handleNodeClick(id: string) {
    if (!connectFrom) {
      setConnectFrom(id);
      setNotice(`Выбран первый конец связи: ${id.toUpperCase()}. Кликните по второму узлу для подключения кабеля.`);
      return;
    }
    if (connectFrom === id) {
      setConnectFrom(null);
      return;
    }
    const exists = topo.links.some((l) => (l.a === connectFrom && l.b === id) || (l.a === id && l.b === connectFrom));
    if (exists) {
      setNotice(`Связь между ${connectFrom.toUpperCase()} и ${id.toUpperCase()} уже существует.`);
      setConnectFrom(null);
      return;
    }
    const nodeA = topo.nodes.find((n) => n.id === connectFrom);
    const nodeB = topo.nodes.find((n) => n.id === id);
    if (!nodeA || !nodeB) return;

    const freePort = (nodeId: string, kind: 'switch' | 'host') => {
      if (kind === 'host') return 'eth0';
      const used = new Set(topo.links.flatMap((l) => (l.a === nodeId ? [l.aPort] : l.b === nodeId ? [l.bPort] : [])));
      return (['FastEthernet0/24', 'FastEthernet0/23', 'FastEthernet0/22', 'FastEthernet0/1', 'FastEthernet0/2'].find(
        (p) => !used.has(p)
      ) ?? 'FastEthernet0/2');
    };

    setTopo((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      links: [
        ...prev.links,
        {
          id: `l-${Date.now().toString(36)}`,
          a: connectFrom,
          aPort: freePort(connectFrom, nodeA.kind),
          b: id,
          bPort: freePort(id, nodeB.kind),
          up: true,
        },
      ],
    }));
    setNotice(`Создан линк ${nodeA.hostname} ↔ ${nodeB.hostname}. STP пересчитан автоматически.`);
    setConnectFrom(null);
  }

  function toggleLinkUp(linkId: string) {
    setTopo((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      links: prev.links.map((l) => (l.id === linkId ? { ...l, up: !l.up } : l)),
    }));
  }

  function removeLink(linkId: string) {
    setTopo((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      links: prev.links.filter((l) => l.id !== linkId),
    }));
  }

  function makeRootSwitch(nodeId: string) {
    setTopo((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      nodes: prev.nodes.map((n) =>
        n.kind === 'switch' ? { ...n, stpPriority: n.id === nodeId ? 4096 : 32768 } : n
      ),
    }));
    setNotice(`${nodeId.toUpperCase()} назначен STP priority 4096 → пересчитан Root Bridge.`);
  }

  const nodeMap = new Map(topo.nodes.map((n) => [n.id, n]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8c8] dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => addNode('switch')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-800 dark:text-slate-100 hover:bg-[#ede7da] dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить Cisco Switch
          </button>
          <button
            type="button"
            onClick={() => addNode('host')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-800 dark:text-slate-100 hover:bg-[#ede7da] dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить Linux Host
          </button>
          <button
            type="button"
            onClick={() => {
              setTopo(createInitialBuilderTopology());
              setConnectFrom(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:bg-[#ede7da] dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сброс
          </button>
        </div>

        <button
          type="button"
          onClick={() => onOpenInCli(compileBuilderToCliScenario(topo))}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#1e3a8a] dark:bg-sky-600 text-white hover:bg-[#1e40af] dark:hover:bg-sky-500 whitespace-nowrap"
        >
          Открыть схему в Network CLI
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8 space-y-2">
          <div className="text-xs text-stone-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <span>{notice}</span>
            <span className="font-mono text-stone-500">
              rev.{topo.revision} · CST Root: <strong className="text-stone-900 dark:text-slate-100">{stpEval.rootDevice.toUpperCase()}</strong>
            </span>
          </div>

          <div className="h-[360px] rounded-lg border border-[#dfd8c8] dark:border-slate-800 bg-[#f3eee2] dark:bg-[#08101d] overflow-hidden">
            <svg viewBox="0 0 800 360" className="w-full h-full block">
              <defs>
                <pattern id="builder-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="1" cy="1" r="1" className="fill-[#cfc6b4]/85 dark:fill-slate-700/50" />
                </pattern>
              </defs>
              <rect width="800" height="360" fill="url(#builder-grid)" />

              {topo.links.map((l) => {
                const a = nodeMap.get(l.a);
                const b = nodeMap.get(l.b);
                if (!a || !b) return null;
                const isBlocked = stpEval.blockedLinkIds.has(l.id);
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                return (
                  <g key={l.id} onClick={() => toggleLinkUp(l.id)} className="cursor-pointer">
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={16} />
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      strokeWidth={2.4}
                      strokeDasharray={!l.up || isBlocked ? '6 4' : undefined}
                      className={
                        !l.up
                          ? 'stroke-rose-500'
                          : isBlocked
                          ? 'stroke-amber-500'
                          : 'stroke-emerald-600 dark:stroke-emerald-400'
                      }
                    />
                    <g transform={`translate(${mx}, ${my})`}>
                      <rect
                        x={-34}
                        y={-9}
                        width={68}
                        height={18}
                        rx={4}
                        className="fill-[#fcfaf4] dark:fill-slate-900 stroke-[#cfc6b4] dark:stroke-slate-700"
                      />
                      <text y={3} textAnchor="middle" className="text-[9px] font-mono fill-stone-700 dark:fill-slate-200">
                        {!l.up ? 'DOWN' : isBlocked ? 'STP BLK' : 'FWD'}
                      </text>
                    </g>
                  </g>
                );
              })}

              {topo.nodes.map((n) => {
                const isPicked = connectFrom === n.id;
                const isRoot = stpEval.rootDevice === n.id;
                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x - 54}, ${n.y - 24})`}
                    className="cursor-pointer"
                    onClick={() => handleNodeClick(n.id)}
                  >
                    <rect
                      width={108}
                      height={48}
                      rx={n.kind === 'host' ? 8 : 5}
                      className={
                        isPicked
                          ? 'fill-[#eef1f8] dark:fill-sky-950 stroke-[#1e3a8a] dark:stroke-sky-400'
                          : 'fill-[#fcfaf4] dark:fill-slate-900 stroke-[#cfc6b4] dark:stroke-slate-700 hover:stroke-[#1e3a8a] dark:hover:stroke-sky-500'
                      }
                      strokeWidth={isPicked ? 2.4 : 1.3}
                    />
                    <text x={10} y={16} className="text-[9px] font-mono fill-stone-500 dark:fill-slate-400">
                      {n.kind === 'host' ? 'LINUX HOST' : `CISCO${isRoot ? ' · ROOT' : ''}`}
                    </text>
                    <text x={10} y={34} className="text-[12.5px] font-semibold fill-stone-900 dark:fill-slate-100">
                      {n.hostname}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Side List: Links & Root Bridge controls */}
        <div className="xl:col-span-4 space-y-3 text-xs">
          <div className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2">
            <div className="font-semibold text-stone-900 dark:text-slate-100 flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-[#1e3a8a] dark:text-sky-400" />
              Выбор CST Root Bridge
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topo.nodes
                .filter((n) => n.kind === 'switch')
                .map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => makeRootSwitch(sw.id)}
                    className={`px-2.5 py-1 rounded border font-mono text-[11px] ${
                      stpEval.rootDevice === sw.id
                        ? 'border-[#1e3a8a] dark:border-sky-600 bg-[#eef1f8] dark:bg-sky-950/60 text-[#1e3a8a] dark:text-sky-200 font-semibold'
                        : 'border-[#dfd8c8] dark:border-slate-700 text-stone-700 dark:text-slate-300'
                    }`}
                  >
                    {sw.hostname} (prio {sw.stpPriority})
                  </button>
                ))}
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2 max-h-[250px] overflow-y-auto">
            <div className="font-semibold text-stone-900 dark:text-slate-100">
              Связи ({topo.links.length})
            </div>
            {topo.links.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between gap-2 py-1.5 border-b border-[#ece5d7] dark:border-slate-800/70 last:border-0 font-mono text-[11px]"
              >
                <span className="truncate text-stone-700 dark:text-slate-300">
                  {l.a.toUpperCase()} ↔ {l.b.toUpperCase()} ({!l.up ? 'DOWN' : stpEval.blockedLinkIds.has(l.id) ? 'BLK' : 'FWD'})
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleLinkUp(l.id)}
                    title="Включить/разорвать линк"
                    className="p-1 rounded hover:bg-[#ede7da] dark:hover:bg-slate-800 text-stone-600 dark:text-slate-400"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeLink(l.id)}
                    title="Удалить связь"
                    className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950 text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. CODE LAB WORKBENCH (Safe Declarative Inventory & IOS Generator — NO eval)
 * ============================================================================ */

export const CodeLabWorkbench: React.FC = () => {
  const [jsonText, setJsonText] = useState(DEFAULT_INVENTORY_JSON);
  const [strictBoolean, setStrictBoolean] = useState(true);
  const [checkSymmetry, setCheckSymmetry] = useState(true);

  const audit = useMemo(
    () => evaluateDeclarativeInventory(jsonText, strictBoolean, checkSymmetry),
    [jsonText, strictBoolean, checkSymmetry]
  );

  function applyCleanFix() {
    setJsonText(
      JSON.stringify(
        {
          site: 'msk-dc1',
          requiredVlans: [10, 20],
          ports: [
            { device: 'SW1', port: 'FastEthernet0/1', role: 'access', vlan: 10, enabled: true },
            { device: 'SW1', port: 'FastEthernet0/2', role: 'access', vlan: 20, enabled: false },
            { device: 'SW1', port: 'FastEthernet0/24', role: 'trunk', vlan: [10, 20], enabled: true },
            { device: 'SW2', port: 'FastEthernet0/24', role: 'trunk', vlan: [10, 20], enabled: true },
          ],
        },
        null,
        2
      )
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8c8] dark:border-slate-800">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-stone-900 dark:text-slate-100 flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[#1e3a8a] dark:text-sky-400" />
            Декларативная инвентаризация и генерация Cisco IOS (без исполнения кода на хосте)
          </div>
          <p className="text-xs text-stone-500 dark:text-slate-400">
            Исправьте строковый тип <code className="font-mono">"false"</code> и недостающую VLAN 20 на <code className="font-mono">SW2 Fa0/24</code> в JSON-инвентаре, чтобы dry-run прошёл аудит.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setJsonText(DEFAULT_INVENTORY_JSON)}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800"
          >
            Исходный JSON
          </button>
          <button
            type="button"
            onClick={applyCleanFix}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#1e3a8a] dark:border-sky-600 bg-[#fcfaf4] dark:bg-slate-900 text-[#1e3a8a] dark:text-sky-300 hover:bg-[#eef1f8] dark:hover:bg-sky-950/50"
          >
            Применить эталонное исправление
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-stone-700 dark:text-slate-300">inventory.json (Source of Truth)</span>
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-stone-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictBoolean}
                  onChange={(e) => setStrictBoolean(e.target.checked)}
                />
                Строгий <code className="font-mono">enabled === true</code>
              </label>
              <label className="inline-flex items-center gap-1.5 text-stone-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkSymmetry}
                  onChange={(e) => setCheckSymmetry(e.target.checked)}
                />
                Аудит VLAN на trunk
              </label>
            </div>
          </div>

          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            rows={15}
            spellCheck={false}
            aria-label="Редактор JSON инвентаря сети"
            className="w-full p-3.5 rounded-lg bg-[#0b1220] text-slate-100 font-mono text-xs leading-relaxed border border-slate-700 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a] dark:focus:ring-sky-500"
          />
        </div>

        <div className="xl:col-span-6 space-y-3">
          <div className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-stone-900 dark:text-slate-100">
                Результат статического аудита (zero-eval)
              </span>
              <span
                className={`font-mono font-semibold ${
                  audit.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {audit.passed ? 'PASS · ГОТОВО К ВЫКАТКЕ' : `ПРЕДУПРЕЖДЕНИЙ: ${audit.warnings.length}`}
              </span>
            </div>

            {audit.warnings.length ? (
              <ul className="space-y-1 text-amber-800 dark:text-amber-300">
                {audit.warnings.map((w, i) => (
                  <li key={i}>• {w}</li>
                ))}
              </ul>
            ) : (
              <div className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Ошибок типов и рассинхронизации trunk VLAN не обнаружено.
              </div>
            )}
          </div>

          <div className="rounded-lg bg-[#0b1220] border border-slate-700 overflow-hidden">
            <div className="px-3.5 py-2 bg-[#10192b] border-b border-slate-800 text-xs font-mono text-slate-300 flex justify-between">
              <span>Dry-run сгенерированного Cisco IOS CLI</span>
              <span className="text-slate-400">Активных портов: {audit.activePortsCount}</span>
            </div>
            <pre className="p-3.5 font-mono text-xs text-slate-200 leading-relaxed max-h-[260px] overflow-y-auto">
              {audit.generatedCli.join('\n') || '! Нет сгенерированной конфигурации'}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. CLOUD LAB WORKBENCH (VPC Segments + Directional Security Groups)
 * ============================================================================ */

const SEGMENTS: readonly { id: CloudSegmentId; title: string; cidr: string; role: string }[] = [
  { id: 'edge', title: 'Ingress Edge', cidr: '10.40.0.0/24', role: 'Публичный вход / LB' },
  { id: 'app', title: 'Application Tier', cidr: '10.40.10.0/24', role: 'Прикладные сервисы' },
  { id: 'data', title: 'Private Data', cidr: '10.40.20.0/24', role: 'БД и диагностика (без прямого входа с Edge)' },
];

export const CloudLabWorkbench: React.FC = () => {
  const [cloud, setCloud] = useState(() => createInitialCloudState());
  const evaluation = useMemo(() => evaluateCloudArchitecture(cloud), [cloud]);

  function moveWorkload(workloadId: string, segment: CloudSegmentId) {
    setCloud((prev) => ({
      ...prev,
      workloads: prev.workloads.map((w) => (w.id === workloadId ? { ...w, segment } : w)),
    }));
  }

  function toggleRule(ruleId: string) {
    setCloud((prev) => ({
      ...prev,
      rules: prev.rules.map((r) =>
        r.id === ruleId ? { ...r, action: r.action === 'allow' ? 'deny' : 'allow' } : r
      ),
    }));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8c8] dark:border-slate-800">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-stone-900 dark:text-slate-100 flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#1e3a8a] dark:text-sky-400" />
            Сегментация VPC и направленные правила Security Groups
          </div>
          <p className="text-xs text-stone-500 dark:text-slate-400">
            Разместите Orders API в Application Tier, Postgres DB в Private Data, разрешите цепочку Edge→App→Data и закройте прямой доступ Edge→Data.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCloud(createInitialCloudState())}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Сброс
        </button>
      </div>

      {/* 3 VPC Segments */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {SEGMENTS.map((seg) => {
          const placed = cloud.workloads.filter((w) => w.segment === seg.id);
          return (
            <div
              key={seg.id}
              className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-3"
            >
              <div>
                <div className="text-xs font-mono text-stone-500">{seg.cidr}</div>
                <div className="text-sm font-semibold text-stone-900 dark:text-slate-100">{seg.title}</div>
                <div className="text-xs text-stone-500 dark:text-slate-400">{seg.role}</div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#ece5d7] dark:border-slate-800">
                {placed.length ? (
                  placed.map((w) => (
                    <div
                      key={w.id}
                      className="p-2.5 rounded-md bg-[#f3eee2] dark:bg-slate-950 border border-[#dfd8c8] dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-stone-900 dark:text-slate-100">{w.name}</div>
                        <div className="font-mono text-[11px] text-stone-500">TCP :{w.port}</div>
                      </div>
                      <select
                        value={w.segment}
                        aria-label={`Сегмент для ${w.name}`}
                        onChange={(e) => moveWorkload(w.id, e.target.value as CloudSegmentId)}
                        className="rounded border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 px-2 py-1 text-[11px]"
                      >
                        <option value="edge">Edge</option>
                        <option value="app">App</option>
                        <option value="data">Data</option>
                      </select>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-stone-400 py-3">Нет размещённых сервисов</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Security Group Rules + Live Reachability Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-6 p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2.5 text-xs">
          <div className="font-semibold text-stone-900 dark:text-slate-100">Направленные правила Security Groups</div>
          {cloud.rules.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-3 py-2 border-b border-[#ece5d7] dark:border-slate-800/70 last:border-0"
            >
              <div>
                <div className="font-medium text-stone-800 dark:text-slate-200">{r.label}</div>
                <div className="font-mono text-[11px] text-stone-500">
                  {r.from} → {r.to} · tcp/{r.port}
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleRule(r.id)}
                className={`px-3 py-1 rounded font-mono text-[11px] font-semibold border transition-colors ${
                  r.action === 'allow'
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                }`}
              >
                {r.action.toUpperCase()}
              </button>
            </div>
          ))}
        </div>

        <div className="xl:col-span-6 p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-900 dark:text-slate-100">Проверка сетевых потоков</span>
            <span
              className={`font-mono font-semibold ${
                evaluation.allPassed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {evaluation.allPassed ? 'АРХИТЕКТУРА КОРРЕКТНА' : 'ТРЕБУЕТСЯ НАСТРОЙКА'}
            </span>
          </div>

          <div className="space-y-2">
            {evaluation.flows.map((flow, i) => {
              const ok = flow.allowed === flow.expectedAllowed;
              return (
                <div
                  key={i}
                  className="p-3 rounded-md border border-[#dfd8c8] dark:border-slate-800 bg-[#f3eee2] dark:bg-slate-950/50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-stone-900 dark:text-slate-100">{flow.label}</span>
                    <span className={`inline-flex items-center gap-1 font-mono font-semibold ${ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {ok ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                      {flow.allowed ? 'ALLOW' : 'DENY'}
                    </span>
                  </div>
                  <div className="text-stone-500 dark:text-slate-400">{flow.reason}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
