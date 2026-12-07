import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { getLpmDeck, type LpmTask } from '../engines/ipLabEngine';

interface LpmTrainerPanelProps {
  readonly onSolved?: (taskId: string) => void;
}

const LPM_STORAGE_KEY = 'netops_iplab_lpm_v2';

function readSavedLpmCount(): number {
  try {
    return Number(localStorage.getItem(LPM_STORAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}

export const LpmTrainerPanel: React.FC<LpmTrainerPanelProps> = ({ onSolved }) => {
  const [deck, setDeck] = useState<LpmTask[]>(() => getLpmDeck());
  const [idx, setIdx] = useState<number>(0);
  const [selectedId, setSelectedId] = useState<string>('');
  const [checked, setChecked] = useState<boolean>(false);
  const [isOk, setIsOk] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [seriesCorrect, setSeriesCorrect] = useState<number>(0);
  const [seriesDone, setSeriesDone] = useState<boolean>(false);
  const [totalSolved, setTotalSolved] = useState<number>(readSavedLpmCount);

  const task = deck[idx];

  function handleCheck() {
    if (!selectedId || checked || !task) return;
    const ok = selectedId === task.winnerId;
    setIsOk(ok);
    setChecked(true);
    if (ok) {
      setSeriesCorrect((c) => c + 1);
      setTotalSolved((prev) => {
        const next = prev + 1;
        try {
          localStorage.setItem(LPM_STORAGE_KEY, String(next));
        } catch {}
        return next;
      });
      onSolved?.(task.id);
    }
  }

  function handleNext() {
    if (idx + 1 >= deck.length) {
      setSeriesDone(true);
      return;
    }
    setIdx((i) => i + 1);
    setSelectedId('');
    setChecked(false);
    setIsOk(false);
    setShowHint(false);
  }

  function handleRestart() {
    setDeck(getLpmDeck());
    setIdx(0);
    setSelectedId('');
    setChecked(false);
    setIsOk(false);
    setShowHint(false);
    setSeriesCorrect(0);
    setSeriesDone(false);
  }

  useEffect(() => {
    if (seriesDone || !task) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const digit = Number(e.key);
      if (!checked && digit >= 1 && digit <= task.routes.length) {
        setSelectedId(task.routes[digit - 1].id);
      } else if (e.key === 'Enter') {
        if (!checked && selectedId) {
          e.preventDefault();
          handleCheck();
        } else if (checked) {
          e.preventDefault();
          handleNext();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (seriesDone) {
    return (
      <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-6 space-y-4">
        <div className="text-xs font-mono text-[#726b64] dark:text-[#78869c]">Серия LPM завершена</div>
        <h2
          className="text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
          style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
        >
          Результат: {seriesCorrect} из {deck.length}
        </h2>
        <p className="text-sm text-[#57534e] dark:text-[#a5b1c4] max-w-xl leading-relaxed">
          Вы прошли все сценарии выбора маршрута: коллизию Docker и VPN (§ 5.4), защиту от петли через Null0 (§ 5.3),
          приоритет /32 и ловушку административной дистанции. Всего решено задач LPM: {totalSolved}.
        </p>
        <button
          type="button"
          onClick={handleRestart}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Пройти серию заново</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
        <span className="font-mono tabular-nums">
          Сценарий {String(idx + 1).padStart(2, '0')} / {deck.length} · Всего решено: {totalSolved}
        </span>
        <button
          type="button"
          onClick={() => setShowHint((h) => !h)}
          className="text-[#1e3a8a] dark:text-[#8cb4f0] hover:underline font-medium"
        >
          {showHint ? 'Скрыть подсказку' : 'Показать подсказку'}
        </button>
      </div>

      <div className="space-y-1.5">
        <h2
          className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0] leading-snug"
          style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
        >
          {task.title}
        </h2>
        <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">{task.context}</p>
      </div>

      <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723] flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs text-[#57534e] dark:text-[#a5b1c4]">Адрес назначения пакета (Destination IP):</span>
        <span className="font-mono tabular-nums text-lg font-semibold text-[#1e3a8a] dark:text-[#8cb4f0]">
          {task.targetIp}
        </span>
      </div>

      {showHint && (
        <div className="px-4 py-3 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4]">
          <strong className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">Подсказка:</strong> {task.hint}
        </div>
      )}

      {/* Selectable Routing Table (responsive cards on mobile, aligned row on desktop) */}
      <div className="space-y-2" role="radiogroup" aria-label="Таблица маршрутизации: выберите строку-победитель">
        <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-3 text-[11px] font-semibold text-[#726b64] dark:text-[#78869c]">
          <span className="col-span-4">Сеть назначения (Prefix)</span>
          <span className="col-span-3">Next-hop</span>
          <span className="col-span-3">Интерфейс</span>
          <span className="col-span-2 text-right">Источник</span>
        </div>

        {task.routes.map((route, rIdx) => {
          const isSelected = selectedId === route.id;
          const isWinner = route.id === task.winnerId;
          const isOtherMatch = checked && !isWinner && task.matchingIds.includes(route.id);

          const hasSelection = Boolean(selectedId);
          let cls =
            'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#1c1917] dark:text-[#ede9e0] hover:bg-[#f2ece0] dark:hover:bg-[#1b1a18] hover:border-[#c6b69d] dark:hover:border-[#635643]';
          let railClass = 'bg-transparent';
          let keycapClass =
            'border-[#d6cec0] dark:border-[#2c3d57] bg-[#fffdf9] dark:bg-[#141d2c] text-[#726b64] dark:text-[#8a99b0]';
          if (checked) {
            if (isWinner) {
              cls =
                'bg-[#e8f4ec] dark:bg-[#12291f] border-[#2d7a4f] dark:border-[#4ade80] ring-2 ring-[#2d7a4f]/20 dark:ring-[#4ade80]/25 text-[#17422a] dark:text-[#a7f3c4] font-semibold shadow-[0_2px_10px_-3px_rgba(31,81,53,0.18)]';
              railClass = 'bg-[#1f5135] dark:bg-[#4ade80]';
              keycapClass =
                'border-[#1f5135] dark:border-[#4ade80] bg-[#1f5135] dark:bg-[#4ade80] text-[#fffdf9] dark:text-[#081c11] font-bold';
            } else if (isSelected && !isWinner) {
              cls =
                'bg-[#f9ebeb] dark:bg-[#2c171a] border-[#b43c3c] dark:border-[#f87171] ring-2 ring-[#b43c3c]/20 dark:ring-[#f87171]/25 text-[#7f2323] dark:text-[#fecaca] font-medium';
              railClass = 'bg-[#b43c3c] dark:bg-[#f87171]';
              keycapClass =
                'border-[#b43c3c] dark:border-[#f87171] bg-[#b43c3c] dark:bg-[#f87171] text-[#fffdf9] dark:text-[#23090a] font-bold';
            } else {
              cls =
                'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#726b64] dark:text-[#78869c] opacity-60';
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
              key={route.id}
              type="button"
              disabled={checked}
              aria-pressed={isSelected}
              onClick={() => setSelectedId(route.id)}
              className={`group relative overflow-hidden w-full pl-4 pr-3.5 py-3 rounded-lg border text-left transition-all duration-150 cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6d46]/50 dark:focus-visible:ring-[#c8a97e]/60 ${cls}`}
            >
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 transition-colors duration-150 ${railClass}`} />
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-2 items-center text-xs sm:text-sm">
                <div className="sm:col-span-4 font-mono tabular-nums font-semibold flex items-center gap-2.5">
                  <span
                    className={`w-6 h-6 rounded-[5px] border font-mono text-xs flex items-center justify-center shrink-0 transition-colors duration-150 ${keycapClass}`}
                  >
                    {rIdx + 1}
                  </span>
                  <span>{route.cidr}</span>
                </div>
                <div className="sm:col-span-3 font-mono text-xs text-[#57534e] dark:text-[#a5b1c4] truncate">
                  {route.nextHop}
                </div>
                <div className="sm:col-span-3 font-mono text-xs text-[#1c1917] dark:text-[#ede9e0] truncate">
                  {route.iface}
                </div>
                <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
                  <span>{isOtherMatch ? 'Подходит, но короче' : route.proto}</span>
                  {checked ? (
                    isWinner ? (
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
                </div>
              </div>
            </button>
                    );
        })}
      </div>

      {checked && (
        <div
          role="status"
          className={`p-4 rounded-lg border space-y-1.5 text-sm leading-relaxed ${
            isOk
              ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837] text-[#1f5135] dark:text-[#8fd1a8]'
              : 'bg-[#f8efef] dark:bg-[#2a181a] border-[#e3c8c8] dark:border-[#512c30] text-[#8a2c2c] dark:text-[#e59898]'
          }`}
        >
          <div className="font-semibold">
            {isOk
              ? 'Верно — LPM выбран точно.'
              : `Неверно. Победила строка: ${task.routes.find((r) => r.id === task.winnerId)?.cidr} (${
                  task.routes.find((r) => r.id === task.winnerId)?.iface
                })`}
          </div>
          <p className="text-xs sm:text-sm text-[#292524] dark:text-[#dad5cb]">{task.explanation}</p>
        </div>
      )}

      <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-[#726b64] dark:text-[#78869c]">
          Горячие клавиши: 1–{task.routes.length} для выбора строки, Enter для проверки
        </span>
        {!checked ? (
          <button
            type="button"
            disabled={!selectedId}
            onClick={handleCheck}
            className="px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap"
          >
            Проверить маршрут
          </button>
        ) : (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap"
          >
            <span>{idx + 1 >= deck.length ? 'Итоги серии' : 'Следующий сценарий'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
