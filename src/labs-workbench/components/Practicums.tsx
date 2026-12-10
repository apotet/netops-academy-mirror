export const PRACTICUMS = [
  { id: 'vm', path: 'vm-labs/01-systemd', title: 'VM 01 · Первый инцидент Linux', outside: true },
  { id: 'ansible', path: 'automation-labs/01-ansible', title: 'Ansible 01 · Два узла, один конфиг', outside: true },
  { id: 'snmp', path: 'telemetry-pilot/snmp-01', title: 'SNMP · Ошибки порта при живом линке', outside: false },
  { id: 'flow', path: 'telemetry-pilot/flow-01', title: 'NetFlow · Кто забил канал?', outside: false },
] as const;

export function practicumHref(item: (typeof PRACTICUMS)[number], isDark: boolean) {
  return `/netops-academy-mirror/${item.path}/?theme=${isDark ? 'dark' : 'light'}`;
}

export function Practicums({ isDark, onBack }: { readonly isDark: boolean; readonly onBack: () => void }) {
  return (
    <section className="max-w-3xl space-y-4" aria-labelledby="practicums-title">
      <button type="button" onClick={onBack} className="text-sm underline underline-offset-2">← Все стенды</button>
      <h1 id="practicums-title" className="text-2xl font-bold" style={{ fontFamily: 'Source Serif 4, Georgia, serif' }}>Практикумы · 4</h1>
      {[
        { title: 'Linux и автоматизация', items: PRACTICUMS.slice(0, 2) },
        { title: 'Мониторинг и телеметрия', items: PRACTICUMS.slice(2) },
      ].map(({ title, items }) => (
        <section key={title} className="space-y-1.5" aria-label={title}>
          <h2 className="text-xs font-semibold text-[#645b51] dark:text-[#bfb7a9]">{title}</h2>
          <ul className="divide-y divide-[#dcd4c6] dark:divide-[#35312b] rounded-lg border border-[#dcd4c6] dark:border-[#35312b] bg-[#fffdf9] dark:bg-[#1b1916]">
            {items.map((item) => (
              <li key={item.id}>
                <a data-practicum={item.id} href={practicumHref(item, isDark)} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 p-3 text-sm hover:underline">
                  <span className="font-medium">{item.title}</span>
                  <span className="text-xs text-[#645b51] dark:text-[#bfb7a9]">{item.outside ? 'Вне браузера · ZIP' : 'В браузере'}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
