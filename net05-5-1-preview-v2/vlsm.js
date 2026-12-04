(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const themeKeys = ['netops_theme_v1', 'netops_51_theme', 'netops_labs_theme', 'netops-academy-theme-v2'];
  const warmKey = 'netops_53_warmup_v1';
  const practiceKey = 'netops_53_allocation_v1';
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const themeParam = new URLSearchParams(location.search).get('theme');
  let theme = ['light', 'dark'].includes(themeParam) ? themeParam : themeKeys.map(read).find(v => ['light', 'dark'].includes(v)) || 'light';
  const applyTheme = value => {
    theme = value;
    document.documentElement.dataset.theme = theme;
    $('themeToggle').setAttribute('aria-pressed', String(theme === 'dark'));
    $('themeIcon').textContent = theme === 'dark' ? '☀' : '☾';
    $('themeLabel').textContent = theme === 'dark' ? 'Светлая' : 'Тёмная';
    themeKeys.forEach(key => save(key, theme));
    for (const id of ['lab', 'linuxLab', 'relatedIpLab']) {
      const link = $(id);
      if (!link) continue;
      const url = new URL(link.getAttribute('href'), location.href);
      url.searchParams.set('theme', theme);
      link.setAttribute('href', url.pathname + url.search + url.hash);
    }
  };
  applyTheme(theme);
  if (['light', 'dark'].includes(themeParam)) {
    const url = new URL(location.href);
    url.searchParams.delete('theme');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }
  $('themeToggle').addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));

  const applyMode = value => {
    const deep = value === 'deep';
    $('theory-basic').hidden = deep;
    document.querySelector('[data-hero=basic]').hidden = deep;
    $('btnModeBasic').setAttribute('aria-pressed', String(!deep));
    $('btnModeDeep').setAttribute('aria-pressed', String(deep));
    document.querySelectorAll('[data-deep-only]').forEach(node => { node.hidden = !deep; });
  };
  const urlMode = () => new URLSearchParams(location.search).get('mode');
  applyMode(urlMode());
  function selectMode(mode) {
    const url = new URL(location.href);
    if (mode === 'deep') url.searchParams.set('mode', 'deep');
    else url.searchParams.delete('mode');
    applyMode(mode);
    if (url.hash && document.getElementById(url.hash.slice(1))?.closest('[hidden]')) url.hash = '';
    history.replaceState(history.state, '', url);
    renderOutline();
    queueReadingNotes();
  }
  $('btnModeBasic').addEventListener('click', () => selectMode('basic'));
  $('btnModeDeep').addEventListener('click', () => selectMode('deep'));

  const tones = [
    'var(--accent)', 'var(--ink-secondary)', 'var(--border-strong)', 'var(--stone-ink)',
  ];
  const reservedFill = 'repeating-linear-gradient(135deg,var(--stone-tint) 0 4px,var(--stone-ink) 4px 5px)';
  const freeFill = 'repeating-linear-gradient(135deg,var(--surface) 0 4px,var(--border-strong) 4px 5px)';
  const free = (start, end) => ({ name: 'Свободно', start, size: end - start, fill: freeFill });
  const cidr = block => '.' + block.start + '/' + (32 - Math.log2(block.size));
  const sizeFor = hosts => 2 ** Math.ceil(Math.log2(hosts + 2));
  function draw(strip, legend, blocks) {
    const regions = [];
    let cursor = 0;
    for (const block of [...blocks].sort((a, b) => a.start - b.start)) {
      if (block.start > cursor) regions.push(free(cursor, block.start));
      regions.push(block);
      cursor = block.start + block.size;
    }
    if (cursor < 256) regions.push(free(cursor, 256));
    strip.style.gridTemplateColumns = regions.map(block => block.size + 'fr').join(' ');
    strip.replaceChildren();
    legend.replaceChildren();
    for (const b of regions) {
      const chip = document.createElement('span');
      chip.style.background = b.fill;
      strip.append(chip);
      const item = document.createElement('li');
      item.style.setProperty('--swatch', b.fill);
      const label = document.createElement('b');
      label.textContent = b.name;
      item.append(label, ' .' + b.start + '–.' + (b.start + b.size - 1) + (b.prefix ? ' (' + cidr(b) + ')' : ''));
      legend.append(item);
    }
  }
  const planNames = ['Офис', 'Серверная', 'Камеры', 'Линия'];
  function demo(reserve) {
    let cursor = 0;
    const blocks = [50, 25, 10, 2].map((n, i) => {
      const size = i === 3 ? 4 : sizeFor(reserve ? Math.ceil(n * 1.5) : n);
      cursor = Math.ceil(cursor / size) * size;
      const block = { name: planNames[i], start: cursor, size, fill: tones[i], prefix: true };
      cursor += size;
      return block;
    });
    draw($('plan-band'), $('plan-legend'), blocks);
    $('plan-note').textContent = (reserve ? 'Потребности с резервом: 75, 38 и 15 хостов; для линии резерв не нужен. ' : '') +
      'Занято ' + blocks.reduce((sum, b) => sum + b.size, 0) + ' из 256 адресов, свободно ' + (256 - cursor) + '.';
    document.querySelectorAll('[data-plan]').forEach(button => button.setAttribute('aria-pressed', String((button.dataset.plan === 'reserve') === reserve)));
  }
  demo(false);
  document.querySelectorAll('[data-plan]').forEach(button => button.addEventListener('click', () => demo(button.dataset.plan === 'reserve')));

  const warmPatterns = [
    { name: 'Офис', start: 0, size: 128, fill: 'var(--stone-ink)', prefix: true, value: '10.20.4.0/25' },
    { name: 'Серверная', start: 128, size: 64, fill: 'var(--border-strong)', prefix: true, value: '10.20.4.128/26' },
  ];
  const warmInputs = [$('warm-office'), $('warm-servers')];
  const warmForm = $('warm-53'), warmResult = $('warm-result'), warmHint = $('warm-hint');
  const warmHintBtn = $('warm-hint-btn');
  let openedStar = read(warmKey) === '1', warmCorrect = openedStar ? warmPatterns : [];
  const drawWarmup = () => draw($('warm-band'), $('warm-legend'), warmHint.hidden ? warmCorrect : warmPatterns);
  function showStar() {
    $('vlsm-star').hidden = !openedStar;
    $('vlsm-star-locked').hidden = openedStar;
  }
  if (openedStar) warmInputs.forEach((input, i) => { input.value = warmPatterns[i].value; });
  showStar();
  drawWarmup();
  warmHintBtn.addEventListener('click', () => {
    warmHint.hidden = !warmHint.hidden;
    warmHintBtn.setAttribute('aria-expanded', String(!warmHint.hidden));
    warmHintBtn.textContent = warmHint.hidden ? 'Показать подсказку' : 'Скрыть подсказку';
    drawWarmup();
  });
  warmForm.addEventListener('input', () => {
    warmInputs.forEach(input => input.removeAttribute('aria-invalid'));
    warmCorrect = [];
    warmResult.textContent = '';
    drawWarmup();
  });
  warmForm.addEventListener('submit', event => {
    event.preventDefault();
    warmCorrect = [];
    warmInputs.forEach((input, i) => {
      const entered = input.value.trim().replace(/\s*\/\s*/, '/');
      const correct = entered === warmPatterns[i].value;
      input.setAttribute('aria-invalid', String(!correct));
      if (correct) warmCorrect.push(warmPatterns[i]);
    });
    drawWarmup();
    if (warmCorrect.length !== warmInputs.length) {
      warmResult.dataset.state = 'error';
      warmResult.textContent = 'Проверьте отмеченные поля. Нужны адрес сети и минимальный префикс; следующий блок начинается у перегородки.';
      return;
    }
    openedStar = true;
    save(warmKey, '1');
    showStar();
    warmResult.dataset.state = 'ok';
    warmResult.textContent = 'Верно: офис .0–.127, серверная .128–.191. Задача со звёздочкой открыта ниже.';
  });

  const reserved = [
    { name: 'Занято', start: 64, size: 64, fill: reservedFill, prefix: true },
    { name: 'Занято', start: 192, size: 32, fill: reservedFill, prefix: true },
  ];
  const inputs = ['segment-office', 'segment-servers', 'segment-line'].map($);
  const requested = [{ name: '50 хостов', hosts: 50 }, { name: '28 хостов', hosts: 28 }, { name: 'Линия', hosts: 2 }];
  const capacities = requested.map(r => sizeFor(r.hosts));
  const drawPractice = selected => draw($('practice-band'), $('practice-legend'), [...reserved, ...selected]);
  const feedback = $('vlsm-feedback');
  const status = $('ribbonPracticeStatus');
  $('ribbonPracticeSep').hidden = false;
  status.hidden = false;
  status.setAttribute('aria-live', 'polite');
  status.textContent = 'Практика § 5.3 не выполнена';
  $('read-53').addEventListener('click', () => {
    save('netops_53_completed', read('netops_53_completed') === '1' ? '' : '1');
    displayRead();
  });
  function displayRead() {
    const readDone = read('netops_53_completed') === '1';
    const button = $('read-53');
    $('ribbonStatus').textContent = readDone ? 'Прочитано ✓' : 'Прогресс: не прочитано';
    $('ribbonStatus').classList.toggle('ribbon-status-done', readDone);
    button.classList.toggle('is-done', readDone);
    button.setAttribute('aria-pressed', String(readDone));
    button.textContent = readDone ? 'Отмечено прочитанным ✓' : 'Отметить § 5.3 прочитанным';
  }
  displayRead();
  for (const group of document.querySelectorAll('.vlsm-incident')) {
    const options = [...group.querySelectorAll('button[data-feedback]')];
    for (const option of options) {
      option.setAttribute('aria-pressed', 'false');
      option.addEventListener('click', () => {
        for (const other of options) other.setAttribute('aria-pressed', String(other === option));
        group.querySelector('[role=status]').textContent = option.dataset.feedback;
      });
    }
  }
  const overlap = (a, b) => a.start < b.start + b.size && b.start < a.start + a.size;
  const parse = text => {
    const match = /^10\.20\.8\.(0|[1-9]\d{0,2})\s*\/\s*(2[4-9]|30)$/.exec(text.trim());
    if (!match || +match[1] > 255) return null;
    return { start: +match[1], size: 2 ** (32 - +match[2]) };
  };
  const selected = [];
  function validate(report) {
    selected.length = 0;
    const clear = () => inputs.forEach(input => input.removeAttribute('aria-invalid'));
    clear();
    for (let i = 0; i < inputs.length; i++) {
      const block = parse(inputs[i].value), size = capacities[i], prefix = 32 - Math.log2(size);
      let error = '';
      if (!block) error = 'Введите адрес сети из пула 10.20.8.0/24 и префикс через косую черту.';
      else if (block.size !== size) error = 'Маска не даёт минимальный подходящий блок для этого количества узлов.';
      else if (block.start % size || block.start + size > 256) error = 'Для /' + prefix + ' начало должно быть кратно ' + size + ' и весь блок обязан лежать в пуле.';
      else if ([...reserved, ...selected].some(existing => overlap(existing, block))) error = 'Блок пересекается с занятым диапазоном или с одной из уже размещённых подсетей.';
      else {
        const used = [...reserved, ...selected];
        let first = 0;
        while (used.some(existing => overlap(existing, { start: first, size }))) first += size;
        if (block.start !== first) error = 'Этот блок допустим, но есть более ранняя свободная выровненная граница.';
      }
      if (error) {
        if (report) {
          feedback.dataset.state = 'error';
          feedback.textContent = requested[i].name + ': ' + error;
          inputs[i].setAttribute('aria-invalid', 'true');
        }
        drawPractice(selected);
        return false;
      }
      selected.push({ ...block, name: requested[i].name, fill: tones[i], prefix: true });
    }
    drawPractice(selected);
    feedback.dataset.state = 'ok';
    feedback.textContent = 'План верный: все три блока минимальны, лежат на своих границах и не пересекаются.';
    status.textContent = 'Практика § 5.3 выполнена ✓';
    if (report) save(practiceKey, JSON.stringify(inputs.map(input => input.value.trim())));
    return true;
  }
  drawPractice([]);
  try {
    const saved = JSON.parse(read(practiceKey));
    if (Array.isArray(saved) && saved.length === inputs.length && saved.every(x => typeof x === 'string')) {
      saved.forEach((value, i) => { inputs[i].value = value; });
      if (!validate(false)) { inputs.forEach(input => { input.value = ''; }); drawPractice([]); }
    }
  } catch {}
  $('vlsm-form').addEventListener('submit', event => { event.preventDefault(); validate(true); });
  $('vlsm-form').addEventListener('input', () => {
    feedback.textContent = '';
    inputs.forEach(input => input.removeAttribute('aria-invalid'));
    drawPractice([]);
  });
  $('vlsm-form').addEventListener('reset', () => {
    save(practiceKey, '');
    status.textContent = 'Практика § 5.3 не выполнена';
    feedback.textContent = '';
    inputs.forEach(input => input.removeAttribute('aria-invalid'));
    drawPractice([]);
  });
  if (!read(practiceKey)) status.textContent = 'Практика § 5.3 не выполнена';


  const blitzInput = $('blitz-network'), blitzFeedback = $('blitz-feedback');
  $('blitz-53').addEventListener('submit', event => {
    event.preventDefault();
    const correct = blitzInput.value.trim() === '10.20.4.64/26';
    blitzInput.setAttribute('aria-invalid', String(!correct));
    blitzFeedback.textContent = correct
      ? 'Верно. Шаг 64: .96 входит в блок .64–.127.'
      : 'Шаг равен 64. Найдите последнее начало блока, которое не больше .96, и укажите префикс.';
  });
  blitzInput.addEventListener('input', () => {
    blitzInput.removeAttribute('aria-invalid');
    blitzFeedback.textContent = '';
  });

  const boundary = ['Сначала размер, потом граница', 'Подберите маску по потребности. Затем проверьте, где блок может начаться целиком.'];
  const freeRange = ['Проверяйте весь блок', 'Свободного первого адреса мало: до конца новой подсети не должно быть занятых адресов.'];
  const sections = [
    { id: 'vlsm-steps', nav: 'Зачем резать под задачу', notes: [boundary, ['Почему от большего к меньшему?', 'Если занять .0–.3, первый свободный старт /25 будет только .128.']],
      terms: [['FLSM', 'Одинаковая длина маски у выделенных подсетей.'], ['VLSM', 'Разные длины масок для подсетей одного пула.'], ['P2P', 'Канал с двумя концами.']] },
    { id: 'vlsm-example', nav: 'Разбор на пуле 10.20.4.0/24', notes: [['Проверка суммы', '128 + 64 + 32 + 4 + 28 = 256. Отдельно проверьте границы и отсутствие пересечений.']],
      terms: [['RFC 3021', 'На двухточечной линии с /31 оба адреса назначаются концам, если оборудование поддерживает такой режим.']] },
    { id: 'vlsm-summary', nav: 'Три ошибки и идея суммаризации', notes: [['Смежность ещё не выравнивание', 'Чтобы четыре соседние /24 образовали один /22, третий октет первой сети должен делиться на 4.']],
      terms: [['Суммаризация', 'Один маршрут охватывает несколько более мелких префиксов. Проверьте, какие ещё адреса он охватывает.']] },
    { id: 'vlsm-sites', nav: 'Мультиоктетный VLSM и филиалы', notes: [['Цена фрагментации', 'Перенумерация затрагивает DHCP, ACL, правила межсетевых экранов и мониторинг.']],
      terms: [['RFC 3021', 'На двухточечной линии /31 два адреса назначаются роутерам.'], ['Loopback', 'Логический интерфейс, не привязанный к состоянию одного физического порта.']] },
    { id: 'vlsm-bits', nav: 'Побитовая суммаризация', notes: [['Сначала путь, затем анонс', 'Если части блока разнесены по площадкам, локальный агрегат безопасен лишь при наличии путей к объявляемым подсетям.']],
      terms: [['Supernetting', 'Объединение выровненных префиксов в более короткий.'], ['Blackholing', 'Пакеты привлекаются маршрутом, но не доходят до получателя.']] },
    { id: 'vlsm-null', nav: 'Суммаризация в OSPF и BGP', notes: [['Проверьте маршрут отбрасывания', 'Перед изменением защиты сверяйте агрегат, более конкретные маршруты и путь по умолчанию.']],
      terms: [['Null0', 'Интерфейс отбрасывания пакетов.'], ['LPM', 'Выбор самого длинного совпавшего префикса.']] },
    { id: 'vlsm-cli', nav: 'Сверка плана с маршрутизатором', notes: [['Сверьте маску, а не только IP', 'Краткий список интерфейсов IOS не показывает маску. Сверьте её с маршрутом и выделенным диапазоном.']],
      terms: [['C и L в Cisco IOS', 'C — подключённая подсеть; L — локальный маршрут /32 к адресу интерфейса.'], ['proto kernel scope link', 'Маршрут ядра Linux к непосредственно подключённой сети.']] },
    { id: 'workbench-53', nav: 'Схема адресного пространства', notes: [boundary, ['Резерв меняет размер блока', 'Сначала добавьте запас к числу хостов, потом выберите маску.']],
      terms: [['Пул адресов', 'Исходный диапазон, из которого нарезаются подсети.']] },
    { id: 'vlsm-incident', nav: 'Мини-инцидент', notes: [freeRange], terms: [['Перекрытие (overlap)', 'Два блока содержат хотя бы один общий адрес.']] },
    { id: 'quiz-53', nav: 'Проверка понимания', notes: [['Не округляйте вверх', 'Для адреса узла ищите ближайшую границу сети, которая не больше этого адреса.']], terms: [['Шаг сети', 'Расстояние между соседними началами блоков одной длины.']] },
    { id: 'practice-53', nav: 'Разогрев, задача со звёздочкой и практика', notes: [freeRange], terms: [['Выровненная граница', 'Адрес сети, кратный размеру её блока. Если участок занят, проверьте следующую такую границу.']] },
  ].map(section => ({ ...section, el: $(section.id) }));
  const visibleSections = () => sections.filter(({ el }) => !el.closest('[hidden]'));
  function renderOutline() {
    const list = $('outlineList');
    list.replaceChildren(...visibleSections().map(({ el, id, nav }) => {
      const item = document.createElement('li'), link = document.createElement('a'), badge = document.createElement('span');
      link.className = 'outline-link';
      link.href = '#' + id;
      badge.className = 'outline-num';
      badge.textContent = el.querySelector('.section-index').textContent.trim();
      link.append(badge, document.createElement('span'));
      link.lastElementChild.textContent = nav;
      item.append(link);
      return item;
    }));
  }
  const desktopRail = matchMedia('(width > 1200px) and (height > 420px)');
  let readingFrame = 0, lastNoteKey = '';
  function renderRail(id, title, entries, termList) {
    const block = $(id);
    const heading = document.createElement('p');
    heading.className = 'rail-heading';
    heading.textContent = title;
    block.replaceChildren(heading);
    for (const [label, body] of entries) {
      if (termList) {
        const entry = document.createElement('p'), strong = document.createElement('strong');
        entry.className = 'glossary-item';
        strong.textContent = label;
        entry.append(strong, ' — ' + body);
        block.append(entry);
      } else {
        const entry = document.createElement('div'), labelEl = document.createElement('p'), bodyEl = document.createElement('p');
        entry.className = 'margin-note';
        labelEl.className = 'margin-note-title';
        bodyEl.className = 'margin-note-body';
        labelEl.textContent = label;
        bodyEl.textContent = body;
        entry.append(labelEl, bodyEl);
        block.append(entry);
      }
    }
  }
  function updateReadingNotes() {
    const line = Math.min(200, Math.max(100, innerHeight * 0.26));
    const visible = visibleSections();
    let active = visible[0];
    for (const candidate of visible) {
      if (candidate.el.getBoundingClientRect().top > line) break;
      active = candidate;
    }
    for (const link of $('outlineList').querySelectorAll('a')) {
      if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }

    const contextual = desktopRail.matches;
    const deep = $('btnModeDeep').getAttribute('aria-pressed') === 'true';
    const key = contextual ? active.id + ':' + deep : 'overview:' + deep;
    if (key === lastNoteKey) return;
    lastNoteKey = key;
    const label = contextual ? ' · ' + active.el.querySelector('.section-index').textContent.trim() : '';
    const overviewNotes = deep ? [sections[3].notes[0], sections[5].notes[0]] : [boundary, sections[1].notes[0]];
    const overviewTerms = deep ? [sections[3].terms[1], ...sections[5].terms] : [sections[0].terms[0], sections[0].terms[1], sections[2].terms[0]];
    renderRail('marginNotesBlock', 'Заметки на полях' + label, contextual ? active.notes : overviewNotes, false);
    renderRail('marginGlossaryBlock', contextual ? 'Термины текущего пункта' + label : 'Ключевые термины',
      contextual ? active.terms : overviewTerms, true);
  }
  function queueReadingNotes() {
    if (readingFrame) return;
    readingFrame = requestAnimationFrame(() => { readingFrame = 0; updateReadingNotes(); });
  }
  window.addEventListener('scroll', queueReadingNotes, { passive: true });
  for (const name of ['resize', 'hashchange', 'load', 'pageshow']) window.addEventListener(name, queueReadingNotes);
  document.querySelectorAll('details.vlsm-details').forEach(node => node.addEventListener('toggle', queueReadingNotes));
  renderOutline();
  updateReadingNotes();
})();
