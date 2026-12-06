// Snapshot of the IANA IPv4 Special-Purpose Address Registry, longest prefix first.
const registry = [
  [
    "0.0.0.0/32",
    "\"This host on this network\"",
    "[RFC 1122, Section 3.2.1.3]",
    "False"
  ],
  [
    "192.0.0.8/32",
    "IPv4 dummy address",
    "[RFC 7600]",
    "False"
  ],
  [
    "192.0.0.9/32",
    "Port Control Protocol Anycast",
    "[RFC 7723]",
    "True"
  ],
  [
    "192.0.0.10/32",
    "Traversal Using Relays around NAT Anycast",
    "[RFC 8155]",
    "True"
  ],
  [
    "192.0.0.170/32",
    "NAT64/DNS64 Discovery",
    "[RFC 8880]; [RFC 7050, Section 2.2]",
    "False"
  ],
  [
    "192.0.0.171/32",
    "NAT64/DNS64 Discovery",
    "[RFC 8880]; [RFC 7050, Section 2.2]",
    "False"
  ],
  [
    "192.88.99.2/32",
    "6a44-relay anycast address",
    "[RFC 6751]",
    "False"
  ],
  [
    "255.255.255.255/32",
    "Limited Broadcast",
    "[RFC 8190]; [RFC 919, Section 7]",
    "False"
  ],
  [
    "192.0.0.0/29",
    "IPv4 Service Continuity Prefix",
    "[RFC 7335]",
    "False"
  ],
  [
    "192.0.0.0/24",
    "IETF Protocol Assignments",
    "[RFC 6890, Section 2.1]",
    "False"
  ],
  [
    "192.0.2.0/24",
    "Documentation (TEST-NET-1)",
    "[RFC 5737]",
    "False"
  ],
  [
    "192.31.196.0/24",
    "AS112-v4",
    "[RFC 7535]",
    "True"
  ],
  [
    "192.52.193.0/24",
    "AMT",
    "[RFC 7450]",
    "True"
  ],
  [
    "192.88.99.0/24",
    "Deprecated (6to4 Relay Anycast)",
    "[RFC 7526]",
    ""
  ],
  [
    "192.175.48.0/24",
    "Direct Delegation AS112 Service",
    "[RFC 7534]",
    "True"
  ],
  [
    "198.51.100.0/24",
    "Documentation (TEST-NET-2)",
    "[RFC 5737]",
    "False"
  ],
  [
    "203.0.113.0/24",
    "Documentation (TEST-NET-3)",
    "[RFC 5737]",
    "False"
  ],
  [
    "169.254.0.0/16",
    "Link Local",
    "[RFC 3927]",
    "False"
  ],
  [
    "192.168.0.0/16",
    "Private-Use",
    "[RFC 1918]",
    "False"
  ],
  [
    "198.18.0.0/15",
    "Benchmarking",
    "[RFC 2544]",
    "False"
  ],
  [
    "172.16.0.0/12",
    "Private-Use",
    "[RFC 1918]",
    "False"
  ],
  [
    "100.64.0.0/10",
    "Shared Address Space",
    "[RFC 6598]",
    "False"
  ],
  [
    "0.0.0.0/8",
    "\"This network\"",
    "[RFC 791, Section 3.2]",
    "False"
  ],
  [
    "10.0.0.0/8",
    "Private-Use",
    "[RFC 1918]",
    "False"
  ],
  [
    "127.0.0.0/8",
    "Loopback",
    "[RFC 1122, Section 3.2.1.3]",
    "False [1]"
  ],
  [
    "240.0.0.0/4",
    "Reserved",
    "[RFC 1112, Section 4]",
    "False"
  ]
];

const byId = id => document.getElementById(id);
const url = new URL(location.href);
function setMode(deep) {
  for (const link of document.querySelectorAll('[data-lab]')) {
    const target = new URL(link.href);
    if (deep) target.searchParams.set('mode','deep');
    else target.searchParams.delete('mode');
    link.href = target.href;
  }
  byId('deep').hidden = !deep;
  byId('basic').hidden = deep;
  byId('basicBtn').setAttribute('aria-pressed', String(!deep));
  byId('deepBtn').setAttribute('aria-pressed', String(deep));
  byId('notes').textContent = deep
    ? 'Forwardable описывает пересылку пакета с данным назначением. Для реального пути дополнительно нужны маршрут, политика и обратная достижимость.'
    : 'NAT ведёт таблицу соответствий соединений. Для разбора адреса сначала запишите интерфейс, на котором вы его увидели.';
  const outline = byId('outlineList');
  outline.replaceChildren();
  for (const section of byId(deep ? 'deep' : 'basic').querySelectorAll('section')) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'outline-link';
    link.href = '#' + section.id;
    link.textContent = section.querySelector('h2').textContent;
    item.append(link);
    outline.append(item);
  }
}
function switchMode(deep) {
  const current = new URL(location.href);
  if (deep) current.searchParams.set('mode', 'deep');
  else current.searchParams.delete('mode');
  current.hash = '';
  history.replaceState(null, '', current);
  setMode(deep);
}
byId('basicBtn').onclick = () => switchMode(false);
byId('deepBtn').onclick = () => switchMode(true);
setMode(url.searchParams.get('mode') === 'deep');
function theme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  byId('themeLabel').textContent = dark ? 'Светлая' : 'Тёмная';
  byId('themeIcon').textContent = dark ? '☀' : '☾';
}
let savedTheme;
try { savedTheme = localStorage.getItem('netops_theme_v1'); } catch {}
theme((url.searchParams.get('theme') || savedTheme) === 'dark');
byId('themeToggle').onclick = () => {
  theme(document.documentElement.dataset.theme !== 'dark');
  try { localStorage.setItem('netops_theme_v1', document.documentElement.dataset.theme); } catch {}
};

function numberOf(address) {
  return address.split('.').reduce((value, octet) => value * 256 + Number(octet), 0);
}
const labels = {
  'Private-Use': ['Частный', 'Сверьте адресный план LAN и VPN.'],
  'Shared Address Space': ['CGNAT / shared', 'Проверьте, где находится операторская трансляция или оверлей.'],
  'Link Local': ['Link-Local', 'Уточните способ назначения адреса и назначение интерфейса.'],
  Loopback: ['Loopback', 'Ищите сервис на самом узле.'],
  Benchmarking: ['Стендовые измерения', 'Используйте пространство на изолированном стенде.'],
  Reserved: ['Зарезервирован', 'Не выделяйте адрес рабочей станции.'],
  'Limited Broadcast': ['Ограниченный broadcast', 'Рассылка остаётся на локальном канале.'],
};
const groups = {'224.0.0.5':'OSPF AllSPFRouters','224.0.0.6':'OSPF AllDRouters','224.0.0.18':'VRRP','224.0.0.251':'mDNS'};
function classify(raw) {
  const address = raw.trim();
  const octets = address.split('.');
  if (octets.length !== 4 || octets.some(x => !/^(0|[1-9][0-9]{0,2})$/.test(x) || Number(x) > 255))
    return 'Введите четыре десятичных октета от 0 до 255 без ведущих нулей.';
  const value = numberOf(address);
  if (Number(octets[0]) >= 224 && Number(octets[0]) <= 239) {
    const local = address.startsWith('224.0.0.');
    return 'Multicast · RFC 1112 / RFC 5771. ' + (groups[address] || 'Групповой адрес') + '. ' +
      (local ? 'Локальный управляющий блок: маршрутизаторы не пересылают его за канал.' :
       'Доставка зависит от области группы и multicast-маршрутизации. Уточните группу в отдельном реестре IANA.');
  }
  for (const [prefix, name, rfc, global] of registry) {
    const [base, length] = prefix.split('/');
    if (value < numberOf(base) || value >= numberOf(base) + 2 ** (32 - Number(length))) continue;
    const [label, hint] = labels[name] || (name.startsWith('Documentation') ?
      ['TEST-NET', 'Подходит для примеров документации.'] :
      [name, 'Проверьте назначение конкретного префикса перед использованием.']);
    const reach = global === 'True' ? 'Глобальная достижимость допустима, фактический маршрут проверяется отдельно.' :
      global.startsWith('False') ? 'Глобальная достижимость в IANA: нет.' : 'У записи отсутствует действующий флаг глобальной достижимости.';
    return label + ' · ' + prefix + ' · ' + rfc + '. ' + reach + ' ' + hint;
  }
  return 'Публичное unicast-пространство вне специальных назначений. RFC 6890 описывает реестр исключений. Фактические выделение и интернет-маршрут проверяйте отдельно по RIR и BGP.';
}
function lookup() { byId('result').textContent = classify(byId('addr').value); }
byId('lookup').onsubmit = event => { event.preventDefault(); lookup(); };
byId('addr').oninput = lookup;
for (const button of document.querySelectorAll('[data-ip]')) button.onclick = () => {
  byId('addr').value = button.dataset.ip;
  lookup();
};
lookup();
const categories = ['Частный','CGNAT','Link-Local','Loopback','Публичный'];
const cases = [
  ['172.15.1.1',4,'Второй октет ниже 16.'],
  ['172.31.255.1',0,'31 — последний второй октет частного /12.'],
  ['100.100.1.1',1,'100 попадает в диапазон вторых октетов 64–127.'],
  ['192.169.0.1',4,'Частный /16 заканчивается на 192.168.255.255.'],
  ['127.0.0.53',3,'Весь первый октет 127 означает loopback.'],
  ['169.254.169.254',2,'Это link-local; в облаках адрес часто ведёт к сервису метаданных.']
];
for (const [address, correct, reason] of cases) {
  const card = document.createElement('fieldset');
  card.className = 'vlsm-incident';
  const legend = document.createElement('legend');
  legend.textContent = address;
  card.append(legend);
  categories.forEach((label, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.textContent = label;
    button.dataset.answer = (index === correct ? 'Верно. ' : 'Проверьте границу: правильная категория — ' + categories[correct] + '. ') + reason;
    card.append(button);
  });
  const status = document.createElement('p');
  status.setAttribute('role','status');
  card.append(status);
  byId('cards').append(card);
}
for (const button of document.querySelectorAll('[data-answer]')) button.onclick = () => {
  button.closest('fieldset').querySelector('[role=status]').textContent = button.dataset.answer;
};

const packets = [
  ['10.0.0.5','deny · 10.0.0.0/8 — частный источник.'],
  ['172.32.1.10','permit · второй октет выше 31. Этот ACL не блокирует пакет; остальные политики проверяются отдельно.'],
  ['100.64.5.2','deny · адрес оператора из 100.64.0.0/10 на этом публичном стыке.'],
  ['198.51.100.4','deny · TEST-NET-2 служит для документации.'],
  ['127.0.0.2','deny · loopback не должен приходить от внешнего соседа.'],
  ['8.8.8.8','permit · источник не совпал с deny. Этот ACL не удостоверяет отправителя и не гарантирует доставку.']
];
for (const [address, explanation] of packets) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-secondary';
  button.textContent = address;
  button.onclick = () => { byId('wan-result').textContent = address + ' → ' + explanation; };
  byId('wan-packets').append(button);
}
byId('prefix-check').onsubmit = event => {
  event.preventDefault();
  const input = byId('prefix-input');
  const correct = input.value.trim().replace(/\s*\/\s*/g, '/') === '100.64.0.0/10';
  input.setAttribute('aria-invalid', String(!correct));
  byId('prefix-result').textContent = correct
    ? 'Верно. Во втором октете фиксированы два старших бита 01: это значения 64–127.'
    : 'Сравните 01000000 и 01111111 во втором октете. Прибавьте общие старшие биты к первым восьми и укажите начало диапазона.';
};
