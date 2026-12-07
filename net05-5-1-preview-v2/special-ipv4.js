(() => {
  'use strict';

  // Snapshot of the IANA IPv4 Special-Purpose Address Registry, longest prefix first.
  const registry = [
    ['0.0.0.0/32', '"This host on this network"', 'RFC 1122, § 3.2.1.3', 'False'],
    ['192.0.0.8/32', 'IPv4 dummy address', 'RFC 7600', 'False'],
    ['192.0.0.9/32', 'Port Control Protocol Anycast', 'RFC 7723', 'True'],
    ['192.0.0.10/32', 'TURN Anycast', 'RFC 8155', 'True'],
    ['192.0.0.170/32', 'NAT64/DNS64 Discovery', 'RFC 8880 / RFC 7050', 'False'],
    ['192.0.0.171/32', 'NAT64/DNS64 Discovery', 'RFC 8880 / RFC 7050', 'False'],
    ['192.88.99.2/32', '6a44-relay anycast address', 'RFC 6751', 'False'],
    ['255.255.255.255/32', 'Limited Broadcast', 'RFC 8190 / RFC 919', 'False'],
    ['192.0.0.0/29', 'IPv4 Service Continuity Prefix', 'RFC 7335', 'False'],
    ['192.0.0.0/24', 'IETF Protocol Assignments', 'RFC 6890, § 2.1', 'False'],
    ['192.0.2.0/24', 'Documentation (TEST-NET-1)', 'RFC 5737', 'False'],
    ['192.31.196.0/24', 'AS112-v4', 'RFC 7535', 'True'],
    ['192.52.193.0/24', 'AMT', 'RFC 7450', 'True'],
    ['192.88.99.0/24', 'Deprecated (6to4 Relay Anycast)', 'RFC 7526', ''],
    ['192.175.48.0/24', 'Direct Delegation AS112 Service', 'RFC 7534', 'True'],
    ['198.51.100.0/24', 'Documentation (TEST-NET-2)', 'RFC 5737', 'False'],
    ['203.0.113.0/24', 'Documentation (TEST-NET-3)', 'RFC 5737', 'False'],
    ['169.254.0.0/16', 'Link Local', 'RFC 3927', 'False'],
    ['192.168.0.0/16', 'Private-Use', 'RFC 1918', 'False'],
    ['198.18.0.0/15', 'Benchmarking', 'RFC 2544', 'False'],
    ['172.16.0.0/12', 'Private-Use', 'RFC 1918', 'False'],
    ['100.64.0.0/10', 'Shared Address Space', 'RFC 6598', 'False'],
    ['0.0.0.0/8', '"This network"', 'RFC 791, § 3.2', 'False'],
    ['10.0.0.0/8', 'Private-Use', 'RFC 1918', 'False'],
    ['127.0.0.0/8', 'Loopback', 'RFC 1122, § 3.2.1.3', 'False [1]'],
    ['240.0.0.0/4', 'Reserved', 'RFC 1112, § 4', 'False']
  ];

  const byId = id => document.getElementById(id);
  const url = new URL(location.href);
  const THEME_KEYS = ['netops_theme_v1', 'netops_51_theme', 'netops_labs_theme', 'netops-academy-theme-v2'];
  const READ_KEY = 'netops_54_completed';

  /* ===================== THEME SYNC (4 KEYS) ===================== */
  function readSavedTheme() {
    const q = url.searchParams.get('theme');
    if (q === 'dark' || q === 'light') return q;
    for (const key of THEME_KEYS) {
      try {
        const val = localStorage.getItem(key);
        if (val === 'dark' || val === 'light') return val;
      } catch {}
    }
    return 'light';
  }

  function applyTheme(dark, persist) {
    const next = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    for (const link of document.querySelectorAll('[data-lab][href*="tab=ip-lab"], [data-layer-jump]')) {
      const target = new URL(link.href);
      target.searchParams.set('theme', next);
      link.href = target.href;
    }
    const label = byId('themeLabel');
    const icon = byId('themeIcon');
    if (label) label.textContent = dark ? 'Светлая' : 'Тёмная';
    if (icon) icon.textContent = dark ? '☀' : '☾';
    if (persist) {
      for (const key of THEME_KEYS) {
        try { localStorage.setItem(key, next); } catch {}
      }
    }
  }

  applyTheme(readSavedTheme() === 'dark', false);
  const themeToggle = byId('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      applyTheme(document.documentElement.dataset.theme !== 'dark', true);
    });
  }

  /* ===================== READ PROGRESS (#read-54) ===================== */
  function syncReadState(done) {
    const btn = byId('read-54');
    const ribbon = byId('ribbonStatus');
    if (btn) {
      btn.setAttribute('aria-pressed', String(done));
      btn.classList.toggle('is-done', done);
      btn.textContent = done ? 'Параграф § 5.4 прочитан ✓' : 'Отметить § 5.4 прочитанным';
    }
    if (ribbon) {
      ribbon.textContent = done ? 'Прочитано ✓' : 'Прогресс: не прочитано';
      ribbon.classList.toggle('ribbon-status-done', done);
    }
  }

  let isReadDone = false;
  try { isReadDone = localStorage.getItem(READ_KEY) === '1'; } catch {}
  syncReadState(isReadDone);

  const readBtn = byId('read-54');
  if (readBtn) {
    readBtn.addEventListener('click', () => {
      isReadDone = !isReadDone;
      try { localStorage.setItem(READ_KEY, isReadDone ? '1' : '0'); } catch {}
      syncReadState(isReadDone);
    });
  }

  /* ===================== MARGIN NOTES & GLOSSARY DATA ===================== */
  const MARGIN_DATA = {
    // Base sections
    private: {
      notes: [
        ['Три блока RFC 1918', '10/8, 172.16/12 и 192.168/16 предназначены для внутренних сетей и не маршрутизируются в публичном Интернете.'],
        ['Граница 172.16/12', 'Проверяйте второй октет: 172.16–172.31 — частные, а 172.15 и 172.32 — уже публичные сети.']
      ],
      terms: [
        ['RFC 1918', 'стандарт, выделяющий три частных диапазона IPv4 для изолированных локальных и корпоративных сетей'],
        ['NAT / PAT', 'подмена частного адреса (и порта TCP/UDP) на внешний на пограничном маршрутизаторе'],
        ['Публичный IPv4', 'глобально уникальный адрес, выделенный региональным регистратором (RIR) для маршрутизации в Интернете']
      ]
    },
    diagnosis: {
      notes: [
        ['Уточните способ назначения', 'Если офисный ПК сам выбрал link-local, проверьте, почему на этом интерфейсе нет пригодной настройки DHCP. Сам адрес не доказывает сбой сервера.'],
        ['127.0.0.53 в Linux', 'Весь блок 127/8 — loopback. Адрес 127.0.0.53 принадлежит локальному кэширующему резолверу systemd-resolved.']
      ],
      terms: [
        ['Loopback (127/8)', 'внутренний программный интерфейс хоста; пакеты не покидают машину'],
        ['APIPA (169.254/16)', 'автоматическая локальная адресация канала (RFC 3927) при отсутствии пригодной конфигурации DHCP'],
        ['CGNAT (100.64/10)', 'адресное пространство RFC 6598 для сетей операторов; один адрес из него не доказывает наличие NAT'],
        ['systemd-resolved', 'системный DNS-резолвер Linux, слушающий на loopback-адресе 127.0.0.53:53']
      ]
    },
    classifier: {
      notes: [
        ['Longest Prefix Match', 'Классификатор проверяет самые узкие префиксы (/32, /29, /24) раньше широких (/16, /12, /8), чтобы спецблоки не маскировались.'],
        ['Ограничения классификатора', 'Отсутствие в реестре исключений IANA означает публичное unicast-пространство, но наличие маршрута проверяют в BGP/RIR.']
      ],
      terms: [
        ['RFC 6890', 'реестр спецназначений IANA с флагами Source, Destination, Forwardable и Globally Reachable'],
        ['TEST-NET', 'три блока /24 (RFC 5737) только для примеров, учебников и документации'],
        ['Multicast (224/4)', 'групповая доставка пакетов; 224.0.0.0/24 — локальные служебные группы канала (OSPF, VRRP, mDNS)']
      ]
    },
    mistakes: {
      notes: [
        ['Не перезагружайте вслепую', 'Прежде чем менять кабель или перезагружать свитч, проверьте ip addr, VLAN порта и статус DHCP-сервера.'],
        ['Проброс портов за CGNAT', 'Если на WAN роутера адрес из 100.64.0.0/10, входящие соединения из Интернета не дойдут без выделенного белого IP или туннеля.']
      ],
      terms: [
        ['DHCP', 'протокол динамической выдачи IP, маски, шлюза и DNS клиентским устройствам'],
        ['Двойной NAT', 'ситуация, когда NAT выполняется и на вашем роутере, и на оборудовании провайдера (CGNAT)']
      ]
    },
    incident: {
      notes: [
        ['Локализация с L2 к L3', 'На порту с 169.254.83.12 сначала проверяют доступность канала, назначение access-VLAN и прохождение DHCPDISCOVER.'],
        ['Запрет на ручную статику', 'Назначение статического IP поверх сбойного DHCP скрывает причину аварии и создаёт риск конфликта адресов.']
      ],
      terms: [
        ['DHCPDISCOVER', 'широковещательный запрос клиента (0.0.0.0 → 255.255.255.255) для поиска DHCP-сервера'],
        ['Access-VLAN', 'принадлежность порта коммутатора конкретному широковещательному сегменту L2']
      ]
    },
    blitz: {
      notes: [
        ['Опорные границы октетов', 'Запомните три критических перехода: 172.16–31, 100.64–127 и весь первый октет 127.'],
        ['Быстрый расчёт /10', '100.64/10 фиксирует 8 бит первого октета и 2 старших бита второго (01xxxxxx → 64–127).']
      ],
      terms: [
        ['Префиксная граница', 'первый и последний адрес блока, определяемые фиксированными старшими битами маски'],
        ['RFC 6598', 'стандарт Shared Address Space (100.64.0.0/10) для операторского NAT']
      ]
    },
    // Deep sections
    registry: {
      notes: [
        ['Одна строка = один префикс', 'Каждое исключение в IANA имеет собственный набор флагов: например, у 192.0.0.9/32 глобальный флаг истинный, у 192.0.0.0/24 — ложный; наличие маршрута проверяют отдельно.'],
        ['Forwardable ≠ Globally Reachable', 'Частный префикс RFC 1918 маршрутизируется внутри предприятия (Forwardable = True), но не в публичном Интернете.']
      ],
      terms: [
        ['IANA', 'организация, ведущая официальный реестр специальных диапазонов IPv4 (RFC 6890)'],
        ['Forwardable', 'флаг IANA, указывающий, может ли маршрутизатор пересылать пакет с таким адресом между сетями'],
        ['Globally Reachable', 'допустимость глобальной достижимости по IANA; наличие BGP-маршрута проверяется отдельно']
      ]
    },
    path: {
      notes: [
        ['Идите от порта к пулу', 'Проверьте линк и VLAN. Если клиент отправил запрос, проследите, где он исчез: на коммутаторе, у ретранслятора или на сервере.'],
        ['Отдельно проверьте обратный путь', 'Если сервер уже ответил, ищите, где теряется предложение адреса: проверьте обратный маршрут и счётчики DHCP Snooping.']
      ],
      terms: [
        ['DHCPDISCOVER', 'первый запрос клиента: «Есть ли здесь сервер, который выдаёт адреса?»'],
        ['DHCP Snooping', 'защита коммутатора, которая обычно блокирует серверные DHCP-ответы на недоверенных портах'],
        ['Relay (ip helper-address)', 'ретранслятор на шлюзе, пересылающий запрос к DHCP-серверу в другой сети']
      ]
    },
    collisions: {
      notes: [
        ['Почему побеждает docker0', 'При совпадении двух маршрутов в одной таблице ядро всегда выбирает более длинный префикс: /16 бьёт /12.'],
        ['Единый план IPAM', 'Храните пулы офисов, VPN, Docker и Kubernetes в общем реестре IPAM, чтобы избежать наложений при росте сети.']
      ],
      terms: [
        ['LPM (Longest Prefix Match)', 'правило выбора маршрута с наибольшей длиной маски (например, /16 приоритетнее /12)'],
        ['IPAM', 'IP Address Management — централизованный учёт и планирование адресных пулов организации'],
        ['docker0', 'виртуальный мост Docker, по умолчанию назначающий хосту подсеть 172.17.0.0/16']
      ]
    },
    edge: {
      notes: [
        ['Фильтр на входящем WAN', 'ACL LAB-WAN-IN отсекает спуфинг частных, loopback, link-local и документационных источников на входе в периметр.'],
        ['Обратный wildcard в Cisco', 'В IOS маска 0.15.255.255 соответствует /12 (255 - 240 = 15), а 0.63.255.255 — /10 (255 - 192 = 63).']
      ],
      terms: [
        ['Bogon / Martian', 'пакеты с нелегитимными или немаршрутизируемыми на данном стыке адресами источника'],
        ['Wildcard / ACL', 'инверсная маска в списках контроля доступа Cisco IOS (0 — проверять бит, 1 — игнорировать)'],
        ['Ingress', 'входящее направление на интерфейсе: проверяем пакет при его получении']
      ]
    },
    deepincident: {
      notes: [
        ['Проверяйте выбор ядра', 'Команда ip route get <IP> показывает фактический исходящий интерфейс и таблицу маршрутизации, а не предположение.'],
        ['Учитывайте ip rule', 'При наличии policy-based routing VPN-трафик может маршрутизироваться через отдельную таблицу, минуя main.']
      ],
      terms: [
        ['ip route get', 'команда Linux, запрашивающая у ядра точное решение маршрутизации для конкретного адреса назначения'],
        ['Policy-Based Routing', 'выбор таблицы маршрутизации по правилам ip rule (источник, fwmark, интерфейс)']
      ]
    },
    deepblitz: {
      notes: [
        ['Посчитайте общие биты', 'Сравните двоичные записи границ второго октета. Посчитайте совпадающие биты слева до первого отличия, затем прибавьте неизменный первый октет.'],
        ['Обратный путь DHCP', 'При сбое после DHCP Offer сверяйте поле giaddr, обратную маршрутизацию к ретранслятору и счётчики DHCP Snooping.']
      ],
      terms: [
        ['giaddr', 'поле Gateway IP Address в пакете DHCP, по которому сервер определяет подсеть клиента и адрес relay'],
        ['UDP 67/68', 'в DHCPv4 порт UDP 67 используется на стороне сервера, UDP 68 — на стороне клиента']
      ]
    }
  };

  /* ===================== MODE SWITCHING & OUTLINE ===================== */
  MARGIN_DATA['depth-start'] = {
    notes: [['Назначение и достижимость — разные вещи', 'При проверке адреса сначала уточните его назначение, затем посмотрите маршрут и правила конкретного стыка.']],
    terms: [['Трафик link-local', 'обмен в пределах одного канала; маршрутизатор не пересылает такие пакеты между сетями']]
  };
  MARGIN_DATA['address-map'] = {
    notes: [['Документация', 'Для примеров берите один из трёх блоков TEST-NET.']],
    terms: [['CGNAT', 'Операторская трансляция адресов.'], ['PAT', 'Трансляция с учётом портов.']]
  };
  MARGIN_DATA.boundaries = {
    notes: [['Смотрите на второй октет', 'У границ 172.16–31 и 100.64–127 соседнее число уже меняет категорию. Проверяйте и нижний, и верхний предел.']],
    terms: [['RFC 1918', 'три блока для частных сетей'], ['RFC 6598', 'отдельное адресное пространство для сетей операторов']]
  };
  MARGIN_DATA['link-local-elective'] = {
    notes: [['Отличайте адрес назначения от адреса интерфейса', 'Запрос к 169.254.169.254 в облачной машине может быть штатным обращением к метаданным, а не признаком сбоя DHCP.']],
    terms: [['IMDS', 'служба метаданных облачной машины'], ['BGP-соседство', 'сеанс, в котором два устройства обмениваются маршрутами']]
  };
  MARGIN_DATA['linux-cli'] = {
    notes: [['Читайте локальный адрес', 'Адрес привязки сокета подскажет, доступен ли сервис через сетевой интерфейс.']],
    terms: [['Loopback', 'Локальный путь внутри хоста.'], ['MASQUERADE', 'Подмена источника адресом выходного интерфейса.']]
  };
  MARGIN_DATA['service-incident'] = {
    notes: [['Начните с наблюдения', 'Не меняйте настройки, пока не выясните, где проверять: на компьютере сотрудника, в сети или на сервере.']],
    terms: [['Привязка сокета', 'локальный адрес и порт, на которых приложение принимает соединения']]
  };
  MARGIN_DATA['practice-questions'] = {
    notes: [['Обоснуйте ответ одной проверкой', 'Назовите адрес или интерфейс, который проверите, и объясните, какой результат изменит ваш вывод.']],
    terms: [['WAN', 'интерфейс в сторону внешней сети'], ['DHCP relay', 'пересылка запросов о выдаче адреса между сетями'], ['Loopback', 'локальный путь внутри самого устройства']]
  };

  let activeLayer = 'basic';
  let lastNoteKey = '';
  let readingFrame = 0;
  const layerRoots = { basic: 'basic', practice: 'practiceLayer', deep: 'deep' };
  const desktopRail = window.matchMedia('(width > 1200px) and (height > 420px)');

  function getVisibleSections() {
    const root = byId(layerRoots[activeLayer]);
    if (!root) return [];
    return [...root.querySelectorAll('section.lesson-section[id]:not([hidden])')];
  }

  function renderOutline() {
    const outline = byId('outlineList');
    if (!outline) return;
    outline.textContent = '';
    for (const section of getVisibleSections()) {
      const h2 = section.querySelector('h2');
      if (!h2) continue;
      const idxEl = section.querySelector('.section-index');
      const idxText = idxEl ? idxEl.textContent.trim() : '';

      const item = document.createElement('li');
      item.className = 'outline-item';

      const link = document.createElement('a');
      link.className = 'outline-link';
      link.href = '#' + section.id;

      if (idxText) {
        const numSpan = document.createElement('span');
        numSpan.className = 'outline-num';
        numSpan.textContent = idxText;
        link.append(numSpan);
      }

      const titleSpan = document.createElement('span');
      titleSpan.textContent = h2.textContent.trim();
      link.append(titleSpan);

      item.append(link);
      outline.append(item);
    }
  }

  function renderRailBlock(containerId, headingText, rows, isGlossary) {
    const block = byId(containerId);
    if (!block) return;
    block.textContent = '';

    const heading = document.createElement('h3');
    heading.className = 'rail-heading';
    heading.textContent = headingText;
    block.append(heading);
    appendMarginRows(block, rows, isGlossary);
  }

  function appendMarginRows(block, rows, isGlossary) {
    for (const [label, body] of rows) {
      if (isGlossary) {
        const entry = document.createElement('p');
        entry.className = 'glossary-item';
        const strong = document.createElement('strong');
        strong.textContent = label;
        entry.append(strong, ' — ' + body);
        block.append(entry);
      } else {
        const entry = document.createElement('div');
        entry.className = 'margin-note';
        const titleEl = document.createElement('p');
        titleEl.className = 'margin-note-title';
        titleEl.textContent = label;
        const bodyEl = document.createElement('p');
        bodyEl.className = 'margin-note-body';
        bodyEl.textContent = body;
        entry.append(titleEl, bodyEl);
        block.append(entry);
      }
    }
  }

  function installInlineMarginNotes() {
    for (const section of document.querySelectorAll('#basic section.lesson-section[id], #practiceLayer section.lesson-section[id], #deep section.lesson-section[id]')) {
      const data = MARGIN_DATA[section.id];
      const heading = section.querySelector('h2');
      if (!data || !heading) continue;

      const disclosure = document.createElement('details');
      disclosure.className = 'lesson-disclosure inline-section-notes';
      const summary = document.createElement('summary');
      summary.textContent = 'Заметка к разделу';
      summary.setAttribute('aria-label', 'Заметка к разделу: ' + heading.textContent.trim());
      disclosure.append(summary);

      const body = document.createElement('div');
      body.className = 'inline-notes-body';
      appendMarginRows(body, data.notes, false);
      appendMarginRows(body, data.terms, true);
      disclosure.append(body);
      heading.after(disclosure);
    }
    document.documentElement.classList.add('has-inline-section-notes');
  }

  function updateReadingNotes(force) {
    const visible = getVisibleSections();
    if (!visible.length) return;
    const line = Math.min(200, Math.max(100, window.innerHeight * 0.26));
    let active = visible[0];
    for (const candidate of visible) {
      if (candidate.getBoundingClientRect().top > line) break;
      active = candidate;
    }

    const outline = byId('outlineList');
    if (outline) {
      for (const link of outline.querySelectorAll('a')) {
        if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    }

    const contextual = desktopRail.matches;
    const key = contextual ? `${active.id}:${activeLayer}` : `overview:${activeLayer}`;
    if (!force && key === lastNoteKey) return;
    lastNoteKey = key;

    const idxEl = active.querySelector('.section-index');
    const idxSuffix = contextual && idxEl ? ' · ' + idxEl.textContent.trim() : '';

    const activeData = MARGIN_DATA[active.id] || MARGIN_DATA[activeLayer === 'basic' ? 'private' : 'address-map'];
    const overviewNotes = activeLayer === 'practice' ? [MARGIN_DATA.path.notes[1], MARGIN_DATA['linux-cli'].notes[0]] : activeLayer === 'deep'
      ? [MARGIN_DATA.registry.notes[0], MARGIN_DATA.collisions.notes[0], MARGIN_DATA.edge.notes[0]]
      : [MARGIN_DATA.private.notes[0], MARGIN_DATA.diagnosis.notes[0], MARGIN_DATA.private.notes[1]];
    const overviewTerms = activeLayer === 'practice' ? MARGIN_DATA['linux-cli'].terms : activeLayer === 'deep'
      ? [MARGIN_DATA.registry.terms[0], MARGIN_DATA.collisions.terms[0], MARGIN_DATA.edge.terms[0], MARGIN_DATA['link-local-elective'].terms[0]]
      : [MARGIN_DATA.private.terms[0], MARGIN_DATA.diagnosis.terms[1], MARGIN_DATA.diagnosis.terms[2], MARGIN_DATA.diagnosis.terms[0]];

    renderRailBlock(
      'marginNotesBlock',
      'Заметки на полях' + idxSuffix,
      contextual ? activeData.notes : overviewNotes,
      false
    );
    renderRailBlock(
      'marginGlossaryBlock',
      contextual ? 'Термины текущего пункта' + idxSuffix : 'Ключевые термины',
      contextual ? activeData.terms : overviewTerms,
      true
    );
  }

  function queueReadingNotes() {
    if (readingFrame) return;
    readingFrame = requestAnimationFrame(() => {
      readingFrame = 0;
      updateReadingNotes(false);
    });
  }

  const layers = { basic: 5, practice: 7, deep: 9 };
  function setMode(requested, syncUrl) {
    activeLayer = Object.hasOwn(layers, requested) ? requested : 'basic';
    for (const layer of Object.keys(layers)) {
      const current = activeLayer === layer;
      byId(layerRoots[layer]).hidden = !current;
      byId(layer + 'Btn').setAttribute('aria-pressed', String(current));
    }
    for (const lead of document.querySelectorAll('[data-ipv4-lead]')) {
      lead.hidden = lead.dataset.ipv4Lead !== activeLayer;
    }
    byId('readTime').textContent = '§ 5.4 · ' + layers[activeLayer] + ' мин';
    for (const link of document.querySelectorAll('[data-lab]')) {
      const target = new URL(link.href);
      if (activeLayer === 'practice' && target.searchParams.get('tab') === 'ip-lab') target.searchParams.set('mode', 'practice');
      else if (activeLayer === 'deep') target.searchParams.set('mode', 'deep');
      else target.searchParams.delete('mode');
      link.href = target.href;
    }
    if (syncUrl) {
      const current = new URL(location.href);
      if (activeLayer === 'basic') current.searchParams.delete('mode');
      else current.searchParams.set('mode', activeLayer);
      if (byId(current.hash.slice(1))?.closest('[hidden]')) current.hash = '';
      history.replaceState(history.state, '', current);
    }
    renderOutline();
    updateReadingNotes(true);
  }
  for (const layer of Object.keys(layers)) {
    byId(layer + 'Btn').addEventListener('click', () => setMode(layer, true));
  }

  /* ===================== CLASSIFIER 5.4A ===================== */
  function numberOf(address) {
    return address.split('.').reduce((acc, oct) => acc * 256 + Number(oct), 0);
  }

  const labelMap = {
    'Private-Use': ['Частный (RFC 1918)', 'Сверьте адресный план LAN, VLAN и корпоративных VPN-туннелей.', 'accent'],
    'Shared Address Space': ['CGNAT / Shared (RFC 6598)', 'Операторская трансляция (двойной NAT) или оверлей вроде Tailscale — входящие порты из Интернета не дойдут без белого IP.', 'accent'],
    'Link Local': ['Link-Local / APIPA (RFC 3927)', 'На офисном ПК ищите сбой DHCP или VLAN; в облаках 169.254.169.254 — сервис метаданных (IMDS), на туннеле AWS Site-to-Site VPN возможен согласованный /30.', 'accent'],
    Loopback: ['Loopback (RFC 1122)', 'Пакет не выходит за пределы хоста. Ищите локальный сервис через ss -tulnp (127.0.0.53 — systemd-resolved).', 'accent'],
    Benchmarking: ['Стендовые измерения (RFC 2544)', 'Используйте только на изолированном нагрузочном стенде — не в корпоративной LAN и не в Интернете.', 'accent'],
    Reserved: ['Зарезервированный блок', 'Не назначайте рабочим станциям и серверам; большая часть сетевых стеков отбрасывает такой трафик.', 'err'],
    'Limited Broadcast': ['Ограниченный broadcast', 'Рассылка остаётся строго в пределах локального широковещательного сегмента (L2) и не маршрутизируется.', 'accent']
  };

  const multicastGroups = {
    '224.0.0.5': 'OSPF AllSPFRouters',
    '224.0.0.6': 'OSPF AllDRouters',
    '224.0.0.18': 'VRRP',
    '224.0.0.251': 'mDNS (локальное обнаружение)'
  };

  function classifyStructured(raw) {
    const address = raw.trim();
    const octets = address.split('.');
    if (octets.length !== 4 || octets.some(x => !/^(0|[1-9][0-9]{0,2})$/.test(x) || Number(x) > 255)) {
      return {
        valid: false,
        tone: 'err',
        category: 'Некорректный формат IPv4',
        address: address || 'пустой ввод',
        prefix: '—',
        rfc: '—',
        global: '—',
        hint: 'Введите четыре десятичных октета от 0 до 255 через точку без ведущих нулей (например, 172.32.1.5 или 100.77.12.4).'
      };
    }

    const first = Number(octets[0]);
    if (first >= 224 && first <= 239) {
      const local = address.startsWith('224.0.0.');
      const groupName = multicastGroups[address] || 'Групповой multicast-адрес';
      return {
        valid: true,
        tone: 'accent',
        category: 'Multicast · ' + groupName,
        address,
        prefix: local ? '224.0.0.0/24' : '224.0.0.0/4',
        rfc: 'RFC 1112 / RFC 5771',
        global: local ? 'Нет (локальный канал)' : 'Зависит от области',
        hint: local
          ? 'Локальный управляющий блок канала (TTL = 1): маршрутизаторы не пересылают его за пределы сегмента.'
          : 'Доставка зависит от области multicast-группы и настроек PIM/IGMP; проверьте назначение в реестре IANA Multicast.'
      };
    }

    const value = numberOf(address);
    for (const [prefix, name, rfc, globalFlag] of registry) {
      const [base, lenStr] = prefix.split('/');
      const baseNum = numberOf(base);
      const size = 2 ** (32 - Number(lenStr));
      if (value < baseNum || value >= baseNum + size) continue;

      let category = name;
      let hint = 'Проверьте назначение этого специального префикса IANA перед использованием в конфигурации.';
      let tone = 'accent';

      if (labelMap[name]) {
        [category, hint, tone] = labelMap[name];
      } else if (name.startsWith('Documentation')) {
        category = 'Документация · ' + name.replace('Documentation ', '');
        hint = 'Зарезервирован для примеров, учебников и стендов (RFC 5737); не используется в реальной сети.';
      }

      const globalText = globalFlag === 'True'
        ? 'Допустима (True)'
        : globalFlag.startsWith('False')
          ? 'Нет (False)'
          : 'Не задан / устарел';

      return {
        valid: true,
        tone,
        category,
        address,
        prefix,
        rfc,
        global: globalText,
        hint
      };
    }

    return {
      valid: true,
      tone: 'ok',
      category: 'Публичный unicast (вне исключений IANA)',
      address,
      prefix: 'Глобальный unicast',
      rfc: 'Вне RFC 6890',
      global: 'Допустима (проверьте RIR/BGP)',
      hint: 'Адрес не попадает в специальные исключения IANA. Реальное выделение владельцу и наличие маршрута проверяйте по WHOIS/RIR и таблице BGP.'
    };
  }

  function renderVerdict(container, info) {
    if (!container) return;
    container.textContent = '';
    container.dataset.tone = info.tone;

    const head = document.createElement('div');
    head.className = 'ip-verdict-head';
    const catEl = document.createElement('p');
    catEl.className = 'ip-verdict-cat';
    catEl.textContent = info.category;
    const metaEl = document.createElement('p');
    metaEl.className = 'ip-verdict-meta';
    metaEl.textContent = info.address;
    head.append(catEl, metaEl);
    container.append(head);

    if (info.valid) {
      const grid = document.createElement('div');
      grid.className = 'ip-verdict-grid';
      const cells = [
        ['Префикс IANA', info.prefix],
        ['Стандарт', info.rfc],
        ['Глобально в IANA', info.global]
      ];
      for (const [label, val] of cells) {
        const cell = document.createElement('div');
        cell.className = 'ip-verdict-cell';
        const lEl = document.createElement('span');
        lEl.className = 'ip-verdict-cell-label';
        lEl.textContent = label;
        const vEl = document.createElement('span');
        vEl.className = 'ip-verdict-cell-val';
        vEl.textContent = val;
        cell.append(lEl, vEl);
        grid.append(cell);
      }
      container.append(grid);
    }

    const hintEl = document.createElement('p');
    hintEl.className = 'ip-verdict-hint';
    hintEl.textContent = info.hint;
    container.append(hintEl);
  }

  const addrInput = byId('addr');
  const lookupForm = byId('lookup');
  const resultBox = byId('result');
  const presetBtns = [...document.querySelectorAll('[data-ip]')];

  function runLookup() {
    if (!addrInput) return;
    const trimmed = addrInput.value.trim();
    const info = classifyStructured(trimmed);
    addrInput.setAttribute('aria-invalid', String(!info.valid));
    renderVerdict(resultBox, info);
    for (const btn of presetBtns) {
      btn.setAttribute('aria-pressed', String(btn.dataset.ip === trimmed));
    }
  }

  if (lookupForm) {
    lookupForm.addEventListener('submit', e => {
      e.preventDefault();
      runLookup();
    });
  }
  if (addrInput) {
    addrInput.addEventListener('input', runLookup);
  }
  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      if (addrInput) addrInput.value = btn.dataset.ip;
      runLookup();
    });
  }
  runLookup();

  /* ===================== BASE 4-STEP BLITZ 5.4B ===================== */
  const blitzCategories = ['Частный', 'CGNAT', 'Link-Local', 'Loopback', 'Публичный'];
  const blitzQuestions = [
    {
      ip: '172.15.1.1',
      correct: 4,
      reason: 'Второй октет 15 меньше нижней границы 16 у частного блока 172.16.0.0/12 — это публичный адрес.'
    },
    {
      ip: '172.31.255.1',
      correct: 0,
      reason: '31 — последний второй октет частного диапазона 172.16.0.0/12 (172.16.0.0 – 172.31.255.255).'
    },
    {
      ip: '100.100.1.1',
      correct: 1,
      reason: 'Второй октет 100 попадает в полосу 64–127 блока 100.64.0.0/10 (Shared Address Space / CGNAT).'
    },
    {
      ip: '127.0.0.53',
      correct: 3,
      reason: 'Весь первый октет 127 принадлежит loopback (127.0.0.0/8); 127.0.0.53 — локальный резолвер systemd-resolved.'
    }
  ];

  const blitzState = blitzQuestions.map(() => ({ chosen: null, ok: null }));
  let blitzIdx = 0;

  function renderBlitz() {
    const tabsEl = byId('blitzTabs');
    const scoreEl = byId('blitzScore');
    const ipEl = byId('blitzTargetIp');
    const catsEl = byId('blitzCats');
    const fbEl = byId('blitzFeedback');
    const prevBtn = byId('blitzPrevBtn');
    const nextBtn = byId('blitzNextBtn');
    if (!tabsEl || !ipEl || !catsEl || !fbEl) return;

    const solvedCount = blitzState.filter(s => s.ok === true).length;
    if (scoreEl) scoreEl.textContent = `Решено: ${solvedCount}/${blitzQuestions.length}`;

    tabsEl.textContent = '';
    blitzQuestions.forEach((q, idx) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'blitz-tab';
      tab.textContent = String(idx + 1);
      tab.setAttribute('aria-label', `Вопрос ${idx + 1}: ${q.ip}`);
      if (idx === blitzIdx) tab.setAttribute('aria-current', 'step');
      if (blitzState[idx].ok === true) tab.dataset.result = 'ok';
      else if (blitzState[idx].ok === false) tab.dataset.result = 'err';
      tab.addEventListener('click', () => {
        blitzIdx = idx;
        renderBlitz();
      });
      tabsEl.append(tab);
    });

    const currentQ = blitzQuestions[blitzIdx];
    const currentS = blitzState[blitzIdx];
    ipEl.textContent = currentQ.ip;

    catsEl.textContent = '';
    blitzCategories.forEach((label, catIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'blitz-cat-btn';
      btn.textContent = label;
      if (currentS.chosen === catIdx) {
        btn.setAttribute('aria-pressed', 'true');
        btn.dataset.state = currentS.ok ? 'ok' : 'err';
      } else {
        btn.setAttribute('aria-pressed', 'false');
      }
      btn.addEventListener('click', () => {
        const isCorrect = catIdx === currentQ.correct;
        blitzState[blitzIdx] = { chosen: catIdx, ok: isCorrect };
        renderBlitz();
      });
      catsEl.append(btn);
    });

    if (currentS.chosen === null) {
      fbEl.textContent = '';
      fbEl.removeAttribute('data-state');
    } else if (currentS.ok) {
      fbEl.dataset.state = 'ok';
      fbEl.textContent = 'Верно. ' + currentQ.reason;
    } else {
      fbEl.dataset.state = 'err';
      fbEl.textContent = `Проверьте границу: верная категория — «${blitzCategories[currentQ.correct]}». ` + currentQ.reason;
    }

    if (prevBtn) prevBtn.disabled = blitzIdx === 0;
    if (nextBtn) nextBtn.disabled = blitzIdx === blitzQuestions.length - 1;
  }

  const blitzPrev = byId('blitzPrevBtn');
  const blitzNext = byId('blitzNextBtn');
  if (blitzPrev) {
    blitzPrev.addEventListener('click', () => {
      if (blitzIdx > 0) {
        blitzIdx -= 1;
        renderBlitz();
      }
    });
  }
  if (blitzNext) {
    blitzNext.addEventListener('click', () => {
      if (blitzIdx < blitzQuestions.length - 1) {
        blitzIdx += 1;
        renderBlitz();
      }
    });
  }
  renderBlitz();

  /* ===================== SEMANTIC INCIDENT CARDS (BASE & DEEP) ===================== */
  for (const button of document.querySelectorAll('.vlsm-incident button[data-answer]')) {
    button.addEventListener('click', () => {
      const fieldset = button.closest('fieldset');
      if (!fieldset) return;
      const isCorrect = button.dataset.correct === 'true';
      for (const sibling of fieldset.querySelectorAll('button[data-answer]')) {
        sibling.setAttribute('aria-pressed', String(sibling === button));
        sibling.removeAttribute('data-state');
      }
      button.dataset.state = isCorrect ? 'ok' : 'err';
      const status = fieldset.querySelector('[role="status"]');
      if (status) {
        status.textContent = button.dataset.answer;
        status.dataset.state = isCorrect ? 'ok' : 'err';
      }
    });
  }

  /* ===================== DEEP WAN ACL 6-PACKET PLATE 5.4V ===================== */
  const wanPackets = [
    {
      ip: '10.0.0.5',
      action: 'deny',
      rule: 'deny ip 10.0.0.0 0.255.255.255 any log',
      text: 'DENY · Частный источник RFC 1918 не должен приходить с публичного WAN-стыка.'
    },
    {
      ip: '172.32.1.10',
      action: 'permit',
      rule: 'permit ip any any',
      text: 'PERMIT · Второй октет 32 выше границы 172.16.0.0/12 (172.16–172.31). Входящий bogon-ACL пакет пропускает; сервисные политики проверяются отдельно.'
    },
    {
      ip: '100.64.5.2',
      action: 'deny',
      rule: 'deny ip 100.64.0.0 0.63.255.255 any log',
      text: 'DENY · Адрес из операторского пространства CGNAT (100.64.0.0/10) на этом публичном стыке считается нелегитимным источником.'
    },
    {
      ip: '198.51.100.4',
      action: 'deny',
      rule: 'deny ip 198.51.100.0 0.0.0.255 any log',
      text: 'DENY · Блок TEST-NET-2 (RFC 5737) зарезервирован для документации и не должен появляться в боевом трафике.'
    },
    {
      ip: '127.0.0.2',
      action: 'deny',
      rule: 'deny ip 127.0.0.0 0.255.255.255 any log',
      text: 'DENY · Loopback-адрес (127.0.0.0/8) не может приходить от внешнего маршрутизатора.'
    },
    {
      ip: '8.8.8.8',
      action: 'permit',
      rule: 'permit ip any any',
      text: 'PERMIT · Публичный unicast-источник не попал под правила deny. Обратите внимание: ACL не подтверждает подлинность отправителя и не гарантирует обратный маршрут.'
    }
  ];

  const wanContainer = byId('wan-packets');
  const wanResult = byId('wan-result');
  let activeWanIdx = 0;

  function renderWanVerdict(idx) {
    activeWanIdx = idx;
    const pkt = wanPackets[idx];
    if (!wanResult || !pkt) return;
    wanResult.textContent = '';
    wanResult.dataset.action = pkt.action;

    const mainText = document.createElement('span');
    mainText.textContent = `${pkt.ip} → ${pkt.text}`;
    const ruleSpan = document.createElement('span');
    ruleSpan.className = 'wan-verdict-rule';
    ruleSpan.textContent = `Сработало правило LAB-WAN-IN: ${pkt.rule}`;
    wanResult.append(mainText, ruleSpan);

    if (wanContainer) {
      [...wanContainer.querySelectorAll('button')].forEach((b, i) => {
        b.setAttribute('aria-pressed', String(i === idx));
      });
    }
  }

  if (wanContainer) {
    wanPackets.forEach((pkt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ip-preset-btn';
      btn.textContent = pkt.ip;
      btn.setAttribute('aria-pressed', String(idx === 0));
      btn.addEventListener('click', () => renderWanVerdict(idx));
      wanContainer.append(btn);
    });
    renderWanVerdict(0);
  }

  /* ===================== DEEP CGNAT PREFIX CHECK ===================== */
  const prefixForm = byId('prefix-check');
  const prefixInput = byId('prefix-input');
  const prefixResult = byId('prefix-result');
  if (prefixForm && prefixInput && prefixResult) {
    prefixForm.addEventListener('submit', e => {
      e.preventDefault();
      const normalized = prefixInput.value.trim().replace(/\s*\/\s*/g, '/');
      const ok = normalized === '100.64.0.0/10';
      prefixInput.setAttribute('aria-invalid', String(!ok));
      prefixResult.dataset.state = ok ? 'ok' : 'err';
      prefixResult.textContent = ok
        ? 'Верно. 100.64.0.0/10: во втором октете фиксированы два старших бита 01 (01000000 = 64, 01111111 = 127), итого 8 + 2 = 10 бит.'
        : 'Неточно. Сравните во втором октете 64 (01000000) и 127 (01111111): прибавьте число общих старших бит к первым 8 битам и укажите начало блока.';
    });
  }

  /* ===================== INIT MODE & SCROLL LISTENERS ===================== */
  installInlineMarginNotes();
  const linkedMode = url.searchParams.get('mode');
  let linkedSection = null;
  try { linkedSection = byId(decodeURIComponent(url.hash.slice(1))); } catch {}
  if (linkedMode === 'deep' && linkedSection?.closest('#practiceLayer')) {
    // Before the layers were separated, these practical sections also had deep-mode links.
    setMode('practice', true);
    requestAnimationFrame(() => linkedSection.scrollIntoView({ block: 'start' }));
  } else {
    setMode(linkedMode, false);
  }

  window.addEventListener('scroll', queueReadingNotes, { passive: true });
  for (const evt of ['resize', 'hashchange', 'load', 'pageshow']) {
    window.addEventListener(evt, queueReadingNotes);
  }
  document.querySelectorAll('details.lesson-disclosure').forEach(node => {
    node.addEventListener('toggle', queueReadingNotes);
  });
})();
