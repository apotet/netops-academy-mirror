import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { computeEui64, sliceIpv6Prefix } from '../engines/ipLabEngine';

const MAC_PRESETS = [
  { label: 'Стандартный OUI', mac: '00:1a:2b:3c:4d:5e' },
  { label: 'Локальный (бит U/L=1)', mac: '02:1c:7e:12:34:56' },
  { label: 'KVM / QEMU', mac: '52:54:00:ab:cd:ef' },
  { label: 'Cisco формат', mac: '000c.294f.1122' },
] as const;

const SLICE_PRESETS = [
  { label: 'Сайт /48 → филиалы /56', base: '2001:db8:abcd::', baseP: 48, targetP: 56 },
  { label: 'Филиал /56 → VLAN /64', base: '2001:db8:abcd:100::', baseP: 56, targetP: 64 },
  { label: 'Сайт /48 → регионы /52', base: '2001:db8:cafe::', baseP: 48, targetP: 52 },
  { label: 'Офис /60 → VLAN /64', base: 'fd12:3456:789a:10::', baseP: 60, targetP: 64 },
] as const;

export const Ipv6ToolsPanel: React.FC = () => {
  const [tool, setTool] = useState<'eui64' | 'slicer'>('eui64');

  // EUI-64 state
  const [macInput, setMacInput] = useState<string>('00:1a:2b:3c:4d:5e');
  const [prefixInput, setPrefixInput] = useState<string>('2001:db8:1234:56::/64');
  const [copiedKey, setCopiedKey] = useState<string>('');

  // Prefix slicer state
  const [baseAddr, setBaseAddr] = useState<string>('2001:db8:abcd::');
  const [basePrefix, setBasePrefix] = useState<number>(48);
  const [targetPrefix, setTargetPrefix] = useState<number>(56);

  const eui = useMemo(() => computeEui64(macInput, prefixInput), [macInput, prefixInput]);
  const sliced = useMemo(
    () => sliceIpv6Prefix(baseAddr, basePrefix, targetPrefix),
    [baseAddr, basePrefix, targetPrefix]
  );

  function copyVal(key: string, val: string) {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((p) => (p === key ? '' : p)), 1400);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
            style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
          >
            {tool === 'eui64' ? 'Калькулятор Modified EUI-64 (MAC → IPv6)' : 'Нарезка префиксов IPv6 (/48 → /56 → /64)'}
          </h2>
          <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
            {tool === 'eui64'
              ? 'Пошаговая сборка 64-битного Interface ID из 48-битного MAC с инверсией 7-го бита U/L.'
              : 'Расчёт числа подсетей и границ nibble (4 бита = 1 hex-символ) для корпоративного плана IPv6.'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Инструмент IPv6"
          className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex gap-1 p-1 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723]"
        >
          <button
            type="button"
            onClick={() => setTool('eui64')}
            aria-pressed={tool === 'eui64'}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              tool === 'eui64'
                ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
            }`}
          >
            MAC → EUI-64
          </button>
          <button
            type="button"
            onClick={() => setTool('slicer')}
            aria-pressed={tool === 'slicer'}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              tool === 'slicer'
                ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
            }`}
          >
            Нарезка /48→/64
          </button>
        </div>
      </div>

      {tool === 'eui64' && (
        <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {MAC_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setMacInput(p.mac)}
                className="px-2.5 py-1.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] text-xs text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2] dark:hover:border-[#344662] transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="eui-mac" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                MAC-адрес интерфейса (48 бит)
              </label>
              <input
                id="eui-mac"
                type="text"
                value={macInput}
                onChange={(e) => setMacInput(e.target.value)}
                placeholder="00:1a:2b:3c:4d:5e"
                className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0]"
              />
            </div>
            <div>
              <label htmlFor="eui-prefix" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                Префикс /64 из Router Advertisement (опционально)
              </label>
              <input
                id="eui-prefix"
                type="text"
                value={prefixInput}
                onChange={(e) => setPrefixInput(e.target.value)}
                placeholder="2001:db8:1234:56::/64"
                className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0]"
              />
            </div>
          </div>

          {!eui.valid ? (
            <div
              role="status"
              className="p-3.5 rounded-lg border border-[#e3c8c8] dark:border-[#512c30] bg-[#f8efef] dark:bg-[#2a181a] text-sm text-[#8a2c2c] dark:text-[#e59898]"
            >
              {eui.error}
            </div>
          ) : (
            <>
              {/* 3-Step Visual Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] space-y-1">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Шаг 1 · Разделить пополам</div>
                  <div className="font-mono text-sm font-semibold text-[#1c1917] dark:text-[#ede9e0] break-all">
                    {eui.oui} | {eui.nic}
                  </div>
                  <div className="text-[11px] text-[#726b64] dark:text-[#78869c]">OUI (24 бита) и NIC (24 бита)</div>
                </div>

                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] space-y-1">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Шаг 2 · Вставить ff:fe</div>
                  <div className="font-mono text-sm font-semibold text-[#1c1917] dark:text-[#ede9e0] break-all">
                    {eui.oui}:<span className="text-[#1e3a8a] dark:text-[#8cb4f0]">ff:fe</span>:{eui.nic}
                  </div>
                  <div className="text-[11px] text-[#726b64] dark:text-[#78869c]">Получаем 64 бита</div>
                </div>

                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] space-y-1.5">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Шаг 3 · Инверсия 7-го бита (U/L)</div>
                  <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                    <span>{eui.firstByteHexBefore}</span>
                    <span className="text-[#726b64]">({eui.firstByteBefore.slice(0, 6)}<strong className="text-[#8a2c2c] dark:text-[#e59898]">{eui.firstByteBefore[6]}</strong>{eui.firstByteBefore[7]})</span>
                    <span>→</span>
                    <strong className="text-[#1f5135] dark:text-[#8fd1a8]">{eui.firstByteHexAfter}</strong>
                  </div>
                  <div className="text-[11px] text-[#726b64] dark:text-[#78869c]">
                    XOR 0x02 → {eui.firstByteAfter.slice(0, 6)}
                    <strong className="text-[#1f5135] dark:text-[#8fd1a8]">{eui.firstByteAfter[6]}</strong>
                    {eui.firstByteAfter[7]}
                  </div>
                </div>
              </div>

              {/* Resulting Addresses */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { key: 'll', label: 'Link-Local (fe80::/64)', val: eui.linkLocal },
                  {
                    key: 'gua',
                    label: 'Глобальный SLAAC (префикс + EUI-64)',
                    val: eui.globalAddress || 'Введите корректный /64 префикс выше',
                    canCopy: Boolean(eui.globalAddress),
                  },
                ].map((item) => (
                  <div
                    key={item.key}
                    className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">{item.label}</div>
                      <div className="font-mono text-sm font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] break-all mt-0.5">
                        {item.val}
                      </div>
                    </div>
                    {(item.canCopy ?? true) && (
                      <button
                        type="button"
                        onClick={() => copyVal(item.key, item.val)}
                        className="shrink-0 p-2 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] text-[#57534e] dark:text-[#a5b1c4]"
                        title="Скопировать"
                      >
                        {copiedKey === item.key ? <Check className="w-4 h-4 text-[#1f5135]" /> : <Copy className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tool === 'slicer' && (
        <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {SLICE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setBaseAddr(p.base);
                  setBasePrefix(p.baseP);
                  setTargetPrefix(p.targetP);
                }}
                className="px-2.5 py-1.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] text-xs text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2] dark:hover:border-[#344662] transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="v6-base" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                Базовый префикс IPv6
              </label>
              <input
                id="v6-base"
                type="text"
                value={baseAddr}
                onChange={(e) => setBaseAddr(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0]"
              />
            </div>
            <div>
              <label htmlFor="v6-bp" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                Исходная маска
              </label>
              <select
                id="v6-bp"
                value={basePrefix}
                onChange={(e) => {
                  const nextBase = Number(e.target.value);
                  setBasePrefix(nextBase);
                  if (targetPrefix <= nextBase) setTargetPrefix(Math.min(64, nextBase + 4));
                }}
                className="w-full px-3 py-2 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-sm text-[#1c1917] dark:text-[#ede9e0]"
              >
                {[32, 40, 44, 48, 52, 56, 60].map((p) => (
                  <option key={p} value={p}>
                    /{p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="v6-tp" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                Целевая подсеть
              </label>
              <select
                id="v6-tp"
                value={targetPrefix}
                onChange={(e) => setTargetPrefix(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-sm text-[#1c1917] dark:text-[#ede9e0]"
              >
                {[48, 52, 56, 60, 64]
                  .filter((p) => p > basePrefix)
                  .map((p) => (
                    <option key={p} value={p}>
                      /{p}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {!sliced.valid ? (
            <div
              role="status"
              className="p-3.5 rounded-lg border border-[#e3c8c8] dark:border-[#512c30] bg-[#f8efef] dark:bg-[#2a181a] text-sm text-[#8a2c2c] dark:text-[#e59898]"
            >
              {sliced.error}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Базовый блок</div>
                  <div className="font-mono text-sm font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] mt-0.5 break-all">
                    {sliced.baseNetwork}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Занято бит подсетей</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5">
                    {sliced.borrowedBits} бит (2^{sliced.borrowedBits})
                  </div>
                </div>
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Итого подсетей /{sliced.targetPrefix}</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#1f5135] dark:text-[#8fd1a8] mt-0.5">
                    {sliced.totalSubnetsText}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {sliced.firstSubnets.map((sub, i) => (
                  <div
                    key={sub}
                    className="px-3 py-2 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] flex items-center justify-between gap-2 text-xs font-mono tabular-nums"
                  >
                    <span className="text-[#726b64] dark:text-[#78869c]">#{i}</span>
                    <span className="text-[#1c1917] dark:text-[#ede9e0] break-all text-right">{sub}</span>
                  </div>
                ))}
              </div>

              <div className="text-xs text-[#57534e] dark:text-[#a5b1c4] font-mono break-all">
                Последняя подсеть в блоке: <strong className="text-[#1c1917] dark:text-[#ede9e0]">{sliced.lastSubnet}</strong>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
