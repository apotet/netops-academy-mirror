import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Copy, XCircle } from 'lucide-react';
import {
  evaluateWildcardMatch,
  generateWildcardTask,
  type WildcardEvaluation,
  type WildcardLevel,
  type WildcardTask,
} from '../engines/ipLabEngine';

interface WildcardAclPanelProps {
  readonly onSolved?: (level: WildcardLevel) => void;
}

const WILDCARD_STORAGE_KEY = 'netops_iplab_wildcard_v2';

const LEVEL_ITEMS: readonly { id: WildcardLevel; label: string; desc: string }[] = [
  { id: 1, label: 'Ур. 1 · Маска → Wildcard', desc: 'Перевод /8–/30 в обратную маску' },
  { id: 2, label: 'Ур. 2 · ACL и OSPF Match', desc: 'Попадёт ли пакет в правило' },
  { id: 3, label: 'Ур. 3 · Несмежные Wildcard', desc: 'Шлюзы .1 и чётные/нечётные /24' },
];

const TESTER_PRESETS = [
  { label: 'RFC 1918 /12', net: '172.16.0.0', wc: '0.15.255.255', pkt: '172.31.12.5' },
  { label: 'CGNAT /10', net: '100.64.0.0', wc: '0.63.255.255', pkt: '100.77.12.4' },
  { label: 'Все .1 шлюзы', net: '10.20.0.1', wc: '0.0.255.0', pkt: '10.20.47.1' },
  { label: 'Чётные /24', net: '192.168.0.0', wc: '0.0.254.255', pkt: '192.168.14.8' },
] as const;

function readSavedWildcardProgress(): Record<WildcardLevel, number> {
  try {
    const raw = localStorage.getItem(WILDCARD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        1: Number(parsed[1]) || 0,
        2: Number(parsed[2]) || 0,
        3: Number(parsed[3]) || 0,
      };
    }
  } catch {}
  return { 1: 0, 2: 0, 3: 0 };
}

const BitwiseGrid: React.FC<{ ev: WildcardEvaluation }> = ({ ev }) => {
  if (!ev.valid) return null;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
        <span>Побитовая сверка (в Wildcard: 0 = проверять бит, 1 = любой бит)</span>
        <span className="font-mono tabular-nums">
          {ev.isContiguous ? `Смежная маска · эквивалент /${ev.contiguousPrefix}` : 'Несмежная (non-contiguous) маска'}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {ev.octets.map((oct) => (
          <div
            key={oct.octetIndex}
            className={`p-2.5 rounded-lg border ${
              oct.matched
                ? 'border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]'
                : 'border-[#e3c8c8] dark:border-[#512c30] bg-[#f8efef]/60 dark:bg-[#2a181a]/50'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-[#726b64] dark:text-[#78869c] mb-1.5">
              <span>Октет {oct.octetIndex}</span>
              <span className="font-mono tabular-nums text-[#1c1917] dark:text-[#ede9e0]">
                {oct.netDec} / {oct.wcDec} → {oct.pktDec}
              </span>
            </div>
            <div className="space-y-1 font-mono text-[11px] text-center tabular-nums">
              <div className="grid grid-cols-8 gap-0.5">
                {oct.netBits.split('').map((b, i) => (
                  <span
                    key={`n-${i}`}
                    title="Бит правила"
                    className="py-0.5 rounded-[2px] bg-[#f1ece3] dark:bg-[#1b2535] text-[#57534e] dark:text-[#a5b1c4]"
                  >
                    {b}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-8 gap-0.5">
                {oct.wcBits.split('').map((b, i) => (
                  <span
                    key={`w-${i}`}
                    title={b === '0' ? 'Wildcard 0: обязательное совпадение' : 'Wildcard 1: игнорировать'}
                    className={`py-0.5 rounded-[2px] ${
                      b === '0'
                        ? 'bg-[#ecf0fa] dark:bg-[#19263c] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                        : 'bg-[#faf8f4] dark:bg-[#101723] text-[#a8a29e] dark:text-[#64748b]'
                    }`}
                  >
                    {b}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-8 gap-0.5">
                {oct.pktBits.split('').map((b, i) => {
                  const st = oct.bitStates[i];
                  const cls =
                    st === 'mismatch'
                      ? 'bg-[#f8efef] dark:bg-[#3a1f22] text-[#8a2c2c] dark:text-[#f2a6a6] font-bold ring-1 ring-[#8a2c2c]/40'
                      : st === 'match'
                      ? 'bg-[#eef5f0] dark:bg-[#13251d] text-[#1f5135] dark:text-[#8fd1a8] font-semibold'
                      : 'bg-[#faf8f4] dark:bg-[#101723] text-[#a8a29e] dark:text-[#64748b]';
                  return (
                    <span key={`p-${i}`} className={`py-0.5 rounded-[2px] ${cls}`}>
                      {b}
                    </span>
                  );
                })}
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#726b64] dark:text-[#78869c]">
              <span>Правило · WC · Пакет</span>
              <span className={oct.matched ? 'text-[#1f5135] dark:text-[#8fd1a8]' : 'text-[#8a2c2c] dark:text-[#e59898] font-semibold'}>
                {oct.matched ? 'OK' : 'Мимо'}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const WildcardAclPanel: React.FC<WildcardAclPanelProps> = ({ onSolved }) => {
  const [subMode, setSubMode] = useState<'trainer' | 'tester'>('trainer');
  const [level, setLevel] = useState<WildcardLevel>(1);
  const [task, setTask] = useState<WildcardTask>(() => generateWildcardTask(1));
  const [inputVal, setInputVal] = useState<string>('');
  const [pickedMatch, setPickedMatch] = useState<string>('');
  const [checked, setChecked] = useState<boolean>(false);
  const [isOk, setIsOk] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [solvedByLevel, setSolvedByLevel] = useState<Record<WildcardLevel, number>>(readSavedWildcardProgress);

  // Live tester state
  const [testNet, setTestNet] = useState<string>('172.16.0.0');
  const [testWc, setTestWc] = useState<string>('0.15.255.255');
  const [testPkt, setTestPkt] = useState<string>('172.31.12.5');
  const [copiedKey, setCopiedKey] = useState<string>('');

  const liveEval = useMemo(
    () => evaluateWildcardMatch(testNet, testWc, testPkt),
    [testNet, testWc, testPkt]
  );

  const taskBitwise = useMemo(() => {
    if (task.kind !== 'match-check' || !task.networkIp || !task.wildcardIp || !task.packetIp) return null;
    return evaluateWildcardMatch(task.networkIp, task.wildcardIp, task.packetIp);
  }, [task]);

  function selectLevel(next: WildcardLevel) {
    setLevel(next);
    setTask(generateWildcardTask(next));
    setInputVal('');
    setPickedMatch('');
    setChecked(false);
    setIsOk(false);
    setShowHint(false);
  }

  function handleCheck() {
    if (checked) return;
    const given = task.kind === 'to-wildcard' ? inputVal.trim().replace(/\s+/g, '') : pickedMatch;
    if (!given) return;
    const ok = given.toUpperCase() === task.correctAnswer.toUpperCase();
    setIsOk(ok);
    setChecked(true);
    if (ok) {
      setSolvedByLevel((prev) => {
        const next = { ...prev, [level]: (prev[level] || 0) + 1 };
        try {
          localStorage.setItem(WILDCARD_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
      onSolved?.(level);
    }
  }

  function handleNext() {
    setTask(generateWildcardTask(level, task.question));
    setInputVal('');
    setPickedMatch('');
    setChecked(false);
    setIsOk(false);
    setShowHint(false);
  }

  useEffect(() => {
    if (subMode !== 'trainer' || task.kind !== 'match-check') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!checked) {
        if (e.key === '1') setPickedMatch('MATCH');
        else if (e.key === '2') setPickedMatch('NO MATCH');
        else if (e.key === 'Enter' && pickedMatch) {
          e.preventDefault();
          handleCheck();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function copyText(key: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1400);
  }

  const totalSolved = solvedByLevel[1] + solvedByLevel[2] + solvedByLevel[3];

  return (
    <div className="space-y-4">
      {/* Header & Mode Toggle */}
      <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
              style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
            >
              Wildcard-маски, ACL и OSPF
            </h2>
            <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
              Обратная маска: <code className="font-mono">0</code> — проверять бит,{' '}
              <code className="font-mono">1</code> — игнорировать. Решено:{' '}
              <strong className="font-mono tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">{totalSolved}</strong>
            </p>
          </div>
          <div
            role="group"
            aria-label="Режим работы с Wildcard"
            className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex gap-1 p-1 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723]"
          >
            <button
              type="button"
              onClick={() => setSubMode('trainer')}
              aria-pressed={subMode === 'trainer'}
              className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold text-center sm:whitespace-nowrap transition-colors ${
                subMode === 'trainer'
                  ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                  : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
              }`}
            >
              Тренажёр · 3 уровня
            </button>
            <button
              type="button"
              onClick={() => setSubMode('tester')}
              aria-pressed={subMode === 'tester'}
              className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold text-center sm:whitespace-nowrap transition-colors ${
                subMode === 'tester'
                  ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                  : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
              }`}
            >
              Живой тестер правила
            </button>
          </div>
        </div>

        {subMode === 'trainer' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {LEVEL_ITEMS.map((item) => {
              const active = level === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectLevel(item.id)}
                  aria-pressed={active}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0]'
                      : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#292524] dark:text-[#dad5cb] hover:border-[#cdc4b2] dark:hover:border-[#344662]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span>{item.label}</span>
                    {solvedByLevel[item.id] > 0 && (
                      <span className="font-mono tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">
                        ✓ {solvedByLevel[item.id]}
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-[#726b64] dark:text-[#78869c] mt-0.5">{item.desc}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mode A: 3-Level Trainer */}
      {subMode === 'trainer' && (
        <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
            <span className="font-mono">
              Уровень {level} · {task.kind === 'to-wildcard' ? 'Ручной ввод' : 'Оценка совпадения (клавиши 1–2, Enter)'}
            </span>
            <button
              type="button"
              onClick={() => setShowHint((h) => !h)}
              className="text-[#1e3a8a] dark:text-[#8cb4f0] hover:underline font-medium"
            >
              {showHint ? 'Скрыть подсказку' : 'Показать подсказку'}
            </button>
          </div>

          <h3
            className="text-lg sm:text-xl font-semibold text-[#1c1917] dark:text-[#ede9e0] leading-snug"
            style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
          >
            {task.question}
          </h3>

          {task.iosPreview && (
            <pre className="p-3 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723] font-mono text-xs text-[#1c1917] dark:text-[#ede9e0] whitespace-pre-wrap break-words">
              {task.iosPreview}
            </pre>
          )}

          {showHint && (
            <div className="px-4 py-3 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4]">
              <strong className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">Подсказка:</strong> {task.hint}
            </div>
          )}

          {task.kind === 'to-wildcard' ? (
            <div className="space-y-1.5 max-w-md">
              <label
                htmlFor="iplab-wc-input"
                className="block text-xs font-medium text-[#726b64] dark:text-[#78869c]"
              >
                Введите Wildcard-маску (A.B.C.D) и нажмите Enter
              </label>
              <input
                id="iplab-wc-input"
                type="text"
                value={inputVal}
                disabled={checked}
                onChange={(e) => setInputVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (!checked) handleCheck();
                    else handleNext();
                  }
                }}
                placeholder="Например, 0.0.3.255"
                className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono tabular-nums text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#8cb4f0]"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl">
              {(['MATCH', 'NO MATCH'] as const).map((opt, idx) => {
                const isSelected = pickedMatch === opt;
                const isTarget = opt === task.correctAnswer;
                const hasSelection = Boolean(pickedMatch);
                let cls =
                  'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#1c1917] dark:text-[#ede9e0] hover:bg-[#f2ece0] dark:hover:bg-[#1b1a18] hover:border-[#c6b69d] dark:hover:border-[#635643]';
                let railClass = 'bg-transparent';
                let keycapClass =
                  'border-[#d6cec0] dark:border-[#2c3d57] bg-[#fffdf9] dark:bg-[#141d2c] text-[#726b64] dark:text-[#8a99b0]';
                if (checked) {
                  if (isTarget) {
                    cls =
                      'bg-[#e8f4ec] dark:bg-[#12291f] border-[#2d7a4f] dark:border-[#4ade80] ring-2 ring-[#2d7a4f]/20 dark:ring-[#4ade80]/25 text-[#17422a] dark:text-[#a7f3c4] font-semibold shadow-[0_2px_10px_-3px_rgba(31,81,53,0.18)]';
                    railClass = 'bg-[#1f5135] dark:bg-[#4ade80]';
                    keycapClass =
                      'border-[#1f5135] dark:border-[#4ade80] bg-[#1f5135] dark:bg-[#4ade80] text-[#fffdf9] dark:text-[#081c11] font-bold';
                  } else if (isSelected && !isTarget) {
                    cls =
                      'bg-[#f9ebeb] dark:bg-[#2c171a] border-[#b43c3c] dark:border-[#f87171] ring-2 ring-[#b43c3c]/20 dark:ring-[#f87171]/25 text-[#7f2323] dark:text-[#fecaca] font-medium';
                    railClass = 'bg-[#b43c3c] dark:bg-[#f87171]';
                    keycapClass =
                      'border-[#b43c3c] dark:border-[#f87171] bg-[#b43c3c] dark:bg-[#f87171] text-[#fffdf9] dark:text-[#23090a] font-bold';
                  } else {
                    cls =
                      'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#726b64] dark:text-[#78869c] opacity-55';
                  }
                } else if (isSelected) {
                  cls =
                    'bg-[#efe7d8] dark:bg-[#2c261d] border-[#8c6d46] dark:border-[#c8a97e] ring-2 ring-[#8c6d46]/25 dark:ring-[#c8a97e]/30 text-[#1c1917] dark:text-[#faf5eb] font-semibold shadow-[0_4px_14px_-4px_rgba(120,90,52,0.22)] dark:shadow-[0_4px_16px_-4px_rgba(200,169,126,0.22)]';
                  railClass = 'bg-[#7c5c36] dark:bg-[#c8a97e]';
                  keycapClass =
                    'border-[#7c5c36] dark:border-[#c8a97e] bg-[#7c5c36] dark:bg-[#c8a97e] text-[#fffdf9] dark:text-[#1a150f] font-bold';
                } else if (hasSelection) {
                  cls += ' opacity-80 hover:opacity-100';
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={checked}
                    aria-pressed={isSelected}
                    onClick={() => setPickedMatch(opt)}
                    className={`group relative overflow-hidden pl-4 pr-3.5 py-3.5 rounded-lg border text-left transition-all duration-150 flex items-center justify-between gap-3 min-h-[52px] cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6d46]/50 dark:focus-visible:ring-[#c8a97e]/60 ${cls}`}
                  >
                    <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 transition-colors duration-150 ${railClass}`} />
                    <span className="flex items-center gap-2.5 min-w-0 font-mono text-sm">
                      <span
                        className={`w-6 h-6 rounded-[5px] border font-mono text-xs flex items-center justify-center shrink-0 transition-colors duration-150 ${keycapClass}`}
                      >
                        {idx + 1}
                      </span>
                      <span>{opt === 'MATCH' ? 'MATCH · Попадает под правило' : 'NO MATCH · Не попадает'}</span>
                    </span>
                    {checked ? (
                      isTarget ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1f5135] dark:text-[#4ade80]" />
                      ) : isSelected ? (
                        <XCircle className="w-4 h-4 shrink-0 text-[#b43c3c] dark:text-[#f87171]" />
                      ) : null
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-all duration-150 ${
                          isSelected
                            ? 'border-[#7c5c36] dark:border-[#c8a97e] bg-[#7c5c36] dark:bg-[#c8a97e] text-[#fffdf9] dark:text-[#1a150f] scale-105'
                            : 'border-[#cdc4b2] dark:border-[#364964] group-hover:border-[#a88d67] dark:group-hover:border-[#c8a97e]/70'
                        }`}
                      >
                        {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {checked && (
            <div className="space-y-4">
              <div
                role="status"
                className={`p-4 rounded-lg border space-y-1.5 text-sm leading-relaxed ${
                  isOk
                    ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837] text-[#1f5135] dark:text-[#8fd1a8]'
                    : 'bg-[#f8efef] dark:bg-[#2a181a] border-[#e3c8c8] dark:border-[#512c30] text-[#8a2c2c] dark:text-[#e59898]'
                }`}
              >
                <div className="font-semibold">
                  {isOk ? 'Верно.' : `Неверно. Правильный ответ: ${task.correctAnswer}`}
                </div>
                <p className="text-xs sm:text-sm text-[#292524] dark:text-[#dad5cb]">{task.explanation}</p>
                {task.formula && (
                  <div className="font-mono tabular-nums text-xs text-[#1e3a8a] dark:text-[#8cb4f0] pt-1">
                    {task.formula}
                  </div>
                )}
              </div>
              {taskBitwise && <BitwiseGrid ev={taskBitwise} />}
            </div>
          )}

          <div className="pt-1 flex justify-end">
            {!checked ? (
              <button
                type="button"
                disabled={task.kind === 'to-wildcard' ? !inputVal.trim() : !pickedMatch}
                onClick={handleCheck}
                className="px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default"
              >
                Проверить ответ
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default"
              >
                <span>Следующее задание</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mode B: Live Network + Wildcard Tester */}
      {subMode === 'tester' && (
        <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4]">
              Поддерживаются любые смежные и несмежные (non-contiguous) Wildcard-маски.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {TESTER_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setTestNet(p.net);
                    setTestWc(p.wc);
                    setTestPkt(p.pkt);
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] text-xs text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2] dark:hover:border-[#344662] transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="wc-net" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                Базовый IP правила
              </label>
              <input
                id="wc-net"
                type="text"
                value={testNet}
                onChange={(e) => setTestNet(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono tabular-nums text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0]"
              />
            </div>
            <div>
              <label htmlFor="wc-mask" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                Wildcard-маска
              </label>
              <input
                id="wc-mask"
                type="text"
                value={testWc}
                onChange={(e) => setTestWc(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono tabular-nums text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0]"
              />
            </div>
            <div>
              <label htmlFor="wc-pkt" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                Проверяемый IP пакета
              </label>
              <input
                id="wc-pkt"
                type="text"
                value={testPkt}
                onChange={(e) => setTestPkt(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono tabular-nums text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0]"
              />
            </div>
          </div>

          {!liveEval.valid ? (
            <div
              role="status"
              className="p-3.5 rounded-lg border border-[#e3c8c8] dark:border-[#512c30] bg-[#f8efef] dark:bg-[#2a181a] text-sm text-[#8a2c2c] dark:text-[#e59898]"
            >
              {liveEval.error}
            </div>
          ) : (
            <>
              <div
                role="status"
                className={`p-4 rounded-lg border text-sm font-medium ${
                  liveEval.matched
                    ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837] text-[#1f5135] dark:text-[#8fd1a8]'
                    : 'bg-[#f8efef] dark:bg-[#2a181a] border-[#e3c8c8] dark:border-[#512c30] text-[#8a2c2c] dark:text-[#e59898]'
                }`}
              >
                {liveEval.summary}
              </div>

              <BitwiseGrid ev={liveEval} />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {[
                  { key: 'acl', title: 'Строка Cisco IOS ACL', line: liveEval.iosAclLine },
                  { key: 'ospf', title: 'Строка OSPF network', line: liveEval.ospfLine },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="p-3 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#726b64] dark:text-[#78869c]">{row.title}</div>
                      <div className="font-mono text-xs text-[#1c1917] dark:text-[#ede9e0] truncate mt-0.5">
                        {row.line}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(row.key, row.line)}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] text-xs text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]"
                      title="Скопировать строку"
                    >
                      {copiedKey === row.key ? <Check className="w-3.5 h-3.5 text-[#1f5135]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === row.key ? 'Готово' : 'Копировать'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
