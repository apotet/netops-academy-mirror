import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  buildLinuxSandboxTopology,
  createLinuxSandbox,
  executeLinuxSandboxCommand,
  LINUX_SANDBOX_NODES,
  type LinuxSandboxNodeId,
} from '../engines/linuxSandbox';
import { completeLinuxInput, getInterfaceIpv4List, isLinuxInterfaceOperUp } from '../engines/linuxEngine';
import { MinimalLinuxLabWorkspace, type MinimalLinuxInspectorTab, type MinimalLinuxTermEntry } from './MinimalLinuxLabWorkspace';
import type { TopologyOverlayMode } from './TopologyCanvas';

type TerminalSession = {
  entries: MinimalLinuxTermEntry[];
  history: string[];
  input: string;
  draft: string;
  historyIndex: number;
  lastExitCode: number | null;
};

const blankSession = (): TerminalSession => ({
  entries: [], history: [], input: '', draft: '', historyIndex: -1, lastExitCode: null,
});

function initialSessions(): Record<LinuxSandboxNodeId, TerminalSession> {
  return {
    'client-01': blankSession(),
    'gw-01': blankSession(),
    'app-01': blankSession(),
    'db-01': blankSession(),
  };
}

const noOp = () => {};
const emptyGoals = [] as const;
const nodeIds = new Set<string>(LINUX_SANDBOX_NODES);
const actionButton = 'inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-[11px] font-medium text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap';
const dataRow = 'font-mono text-xs leading-relaxed break-words text-stone-700 dark:text-[#e7e1d6]';
const panelCaption = 'mb-2 text-xs font-semibold text-stone-900 dark:text-[#f5f0e6]';

export function LinuxSandboxWorkbench({ onReturnToLabs, onToggleFullscreen }: {
  onReturnToLabs?: () => void;
  onToggleFullscreen?: (next: boolean) => void;
}) {
  const [state, setState] = useState(createLinuxSandbox);
  const [activeNode, setActiveNode] = useState<LinuxSandboxNodeId>('client-01');
  const [sessions, setSessions] = useState(initialSessions);
  const [fullscreen, setFullscreen] = useState(false);
  const [overlay, setOverlay] = useState<TopologyOverlayMode>('l3');
  const [selectedLink, setSelectedLink] = useState<number | null>(null);
  const [resetIndex, setResetIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const nextEntryId = useRef(0);
  const host = state.nodes[activeNode];
  const session = sessions[activeNode];
  const prompt = `${host.user}@${host.hostname}:${host.cwd}${host.user === 'root' ? '#' : '$'}`;
  const topology = useMemo(() => buildLinuxSandboxTopology(state), [state]);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const handle = () => setIsMobile(query.matches);
    query.addEventListener('change', handle);
    return () => query.removeEventListener('change', handle);
  }, []);

  const focusInput = () => window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  const selectNode = useCallback((nodeId: string, keepTopologyFocus = false) => {
    if (!nodeIds.has(nodeId)) return;
    setActiveNode(nodeId as LinuxSandboxNodeId);
    if (!keepTopologyFocus && !isMobile) window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, [isMobile]);
  const sandboxConsole = useMemo(() => ({
    nodes: LINUX_SANDBOX_NODES,
    active: activeNode,
    onSelect: (nodeId: string) => selectNode(nodeId, true),
  }), [activeNode, selectNode]);

  function updateSession(updater: (current: TerminalSession) => TerminalSession) {
    setSessions((current) => ({ ...current, [activeNode]: updater(current[activeNode]) }));
  }

  function makeEntry(kind: MinimalLinuxTermEntry['kind'], text: string, cmd?: string): MinimalLinuxTermEntry {
    return { id: ++nextEntryId.current, kind, text, ...(cmd === undefined ? {} : { cmd, prompt }) };
  }

  function execute(line: string) {
    const command = line.trim();
    if (!command) return;
    const { nextState, result } = executeLinuxSandboxCommand(state, activeNode, command);
    setState(nextState);
    const entries = result.cleared ? [] : [
      makeEntry('cmd', '', command),
      ...(result.stdout.length ? [makeEntry('stdout', result.stdout.join('\n'))] : []),
      ...(result.stderr.length ? [makeEntry('stderr', result.stderr.join('\n'))] : []),
    ];
    updateSession((s) => ({
      ...s,
      entries: result.cleared ? [] : [...s.entries, ...entries].slice(-400),
      history: (s.history[0] === command ? s.history : [command, ...s.history]).slice(0, 150),
      input: '', draft: '', historyIndex: -1, lastExitCode: result.exitCode,
    }));
    focusInput();
  }

  function changeInput(input: string) {
    updateSession((s) => ({ ...s, input, draft: input, historyIndex: -1 }));
  }

  function complete() {
    const completion = completeLinuxInput(host, session.input);
    if (completion.line !== session.input) changeInput(completion.line);
    else if (completion.options.length) {
      const entry = makeEntry('info', completion.options.join('  '));
      updateSession((s) => ({ ...s, entries: [...s.entries, entry].slice(-400) }));
    }
    focusInput();
  }

  function navigateHistory(direction: number) {
    updateSession((s) => {
      if (!s.history.length) return s;
      const index = Math.max(-1, Math.min(s.history.length - 1, s.historyIndex + direction));
      return { ...s, historyIndex: index, input: index < 0 ? s.draft : s.history[index] };
    });
    focusInput();
  }

  function clearConsole() { updateSession((s) => ({ ...s, entries: [] })); }
  function cancelInput() {
    const entry = makeEntry('cmd', '', session.input + '^C');
    updateSession((s) => ({ ...s, entries: [...s.entries, entry].slice(-400), input: '', draft: '', historyIndex: -1 }));
    focusInput();
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      complete();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      navigateHistory(event.key === 'ArrowUp' ? 1 : -1);
    } else if (event.ctrlKey && ['c', 'l'].includes(event.key.toLowerCase())) {
      if (event.key.toLowerCase() === 'c' && inputRef.current?.selectionStart !== inputRef.current?.selectionEnd) return;
      event.preventDefault();
      if (event.key.toLowerCase() === 'c') cancelInput();
      else clearConsole();
    }
  }

  function reset() {
    setState(createLinuxSandbox());
    setSessions(initialSessions());
    setActiveNode('client-01');
    setSelectedLink(null);
    setOverlay('l3');
    setResetIndex((idx) => idx + 1);
  }

  function renderInspectorDetail(tab: MinimalLinuxInspectorTab) {
    if (tab === 'vfs') return (
      <section aria-label="Файлы активного узла">
        <h3 className={panelCaption}>Файлы · {host.cwd}</h3>
        <ul className="space-y-1">
          {Object.entries(host.vfs).sort(([a], [b]) => a.localeCompare(b)).map(([path, node]) => (
            <li key={path} className={dataRow}>{node.mode} {node.owner}:{node.group} · {path}{node.kind === 'dir' && path !== '/' ? '/' : ''}</li>
          ))}
        </ul>
      </section>
    );
    if (tab === 'net') return (
      <section aria-label="Сеть активного узла">
        <h3 className={panelCaption}>Интерфейсы</h3>
        <ul className="space-y-1">
          {host.interfaces.map((nic) => (
            <li key={nic.name} className={dataRow}>
              {nic.name} · {isLinuxInterfaceOperUp(nic, host.interfaces) ? 'UP' : 'DOWN'}
              {getInterfaceIpv4List(nic).map(({ address, prefix }) => ` · ${address}/${prefix}`)}
            </li>
          ))}
        </ul>
        <h3 className={panelCaption + ' mt-4'}>Маршруты</h3>
        {host.routes.length ? <ul className="space-y-1">{host.routes.map((route, i) => (
          <li key={i} className={dataRow}>
            {route.destination}{route.gateway ? ' via ' + route.gateway : ''} dev {route.dev}
          </li>
        ))}</ul> : <p className={dataRow}>Маршрутов нет.</p>}
      </section>
    );
    if (tab === 'services') return (
      <section aria-label="Сервисы активного узла">
        <h3 className={panelCaption}>Службы</h3>
        {host.services.length ? <ul className="space-y-1">{host.services.map((service) => (
          <li key={service.name} className={dataRow}>
            {service.name} · {service.status} · {service.description}
            {service.port !== undefined ? ` · ${service.proto ?? 'tcp'}/${service.port}` : ''}
          </li>
        ))}</ul> : <p className={dataRow}>На узле нет настроенных служб.</p>}
      </section>
    );
    return (
      <section aria-label="Состояние Lab Core">
        <h3 className={panelCaption}>Lab Core · Sandbox</h3>
        <dl className={dataRow + ' grid grid-cols-[auto_1fr] gap-x-3 gap-y-1'}>
          <dt>Узел</dt><dd>{host.hostname}</dd>
          <dt>Пользователь</dt><dd>{host.user}</dd>
          <dt>Каталог</dt><dd>{host.cwd}</dd>
          <dt>Код последней команды</dt><dd>{session.lastExitCode ?? '—'}</dd>
          <dt>Режим</dt><dd>Свободный, без зачёта</dd>
        </dl>
      </section>
    );
  }

  return (
    <MinimalLinuxLabWorkspace
      scenarioId="linux-sandbox"
      scenarioTitle="Linux Sandbox"
      brief="Свободная практика на четырёх узлах"
      description="Команды действуют только на выбранном учебном узле."
      hintText=""
      referenceSolution={[]}
      scenarioSelector={(
        <div className="flex items-center gap-2">
          {onReturnToLabs && <button type="button" className={actionButton} onClick={onReturnToLabs} title="К сценариям Linux Lab">
            <ArrowLeft className="w-3.5 h-3.5" /><span>К сценариям</span>
          </button>}
          <span className="text-xs font-semibold text-stone-800 dark:text-[#e7e1d6]">Sandbox</span>
        </div>
      )}
      trackCatalogPanel={null}
      trackCatalogLabel=""
      mode="learn"
      hasGoals={false}
      onModeChange={noOp}
      showLiveGoalStatus={false}
      examPhase="ready"
      examVerdict={null}
      onExamSubmit={noOp}
      onExamRestart={noOp}
      drillFinished={false}
      receiptMsg={null}
      isFullscreen={fullscreen}
      onToggleFullscreen={(next) => {
        setFullscreen(next);
        onToggleFullscreen?.(next);
      }}
      isMobile={isMobile}
      resetIndex={resetIndex}
      onReset={reset}
      hasLinkedSwitch={false}
      activeConsole="linux"
      sandboxConsole={sandboxConsole}
      onSwitchConsole={noOp}
      linuxHostname={host.hostname}
      linuxUser={host.user}
      linuxCwd={host.cwd}
      switchHostname=""
      prompt={prompt}
      entries={session.entries}
      input={session.input}
      terminalLocked={false}
      onInputChange={changeInput}
      onRunLine={execute}
      onInputKeyDown={onKeyDown}
      onClearConsole={clearConsole}
      onQuickTab={complete}
      onQuickHelp={() => execute('?')}
      onQuickUp={() => navigateHistory(1)}
      onQuickDown={() => navigateHistory(-1)}
      onQuickCtrlC={cancelInput}
      inputRef={inputRef}
      scrollContainerRef={scrollContainerRef}
      endRef={endRef}
      goals={emptyGoals}
      passedGoalsCount={0}
      allPassed={false}
      topologyState={topology}
      topologyOverlay={overlay}
      onTopologyOverlayChange={setOverlay}
      selectedLinkIndex={selectedLink}
      onSelectLink={setSelectedLink}
      onSelectTopologyDevice={selectNode}
      cableUp
      onToggleCable={noOp}
      pingTarget=""
      onPingTargetChange={noOp}
      renderInspectorDetail={renderInspectorDetail}
    />
  );
}
