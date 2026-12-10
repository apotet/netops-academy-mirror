(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const themeKeys = ['netops_theme_v1', 'netops_51_theme', 'netops_labs_theme', 'netops-academy-theme-v2'];
  const warmKey = 'netops_53_warmup_v2';
  const practiceKey = 'netops_53_allocation_v1';
  const deepPracticeKey = 'netops_53_deep_allocation_v1';
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const themeParam = new URLSearchParams(location.search).get('theme');
  let theme = ['light', 'dark'].includes(themeParam) ? themeParam : themeKeys.map(read).find(v => ['light', 'dark'].includes(v)) || 'light';
  let isDeepMode = false;
  function syncPracticeLinks() {
    for (const id of ['lab', 'linuxLab', 'relatedIpLab']) {
      const link = $(id);
      if (!link) continue;
      const url = new URL(link.getAttribute('href'), location.href);
      url.searchParams.set('theme', theme);
      if (isDeepMode) url.searchParams.set('mode', 'deep');
      else url.searchParams.delete('mode');
      link.setAttribute('href', url.pathname + url.search + url.hash);
    }
  }
  const applyTheme = value => {
    theme = value;
    document.documentElement.dataset.theme = theme;
    $('themeToggle').setAttribute('aria-pressed', String(theme === 'dark'));
    $('themeIcon').textContent = theme === 'dark' ? '☀' : '☾';
    $('themeLabel').textContent = theme === 'dark' ? 'Светлая' : 'Тёмная';
    themeKeys.forEach(key => save(key, theme));
    syncPracticeLinks();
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
    isDeepMode = deep;
    $('theory-basic').hidden = deep;
    document.querySelector('[data-hero=basic]').hidden = deep;
    $('btnModeBasic').setAttribute('aria-pressed', String(!deep));
    $('btnModeDeep').setAttribute('aria-pressed', String(deep));
    document.querySelectorAll('[data-deep-only]').forEach(node => { node.hidden = !deep; });
    document.querySelectorAll('[data-basic-only]').forEach(node => { node.hidden = deep; });
    syncPracticeLinks();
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
    { name: 'Офис', start: 0, size: 64, fill: 'var(--stone-ink)', prefix: true, value: '10.20.6.0/26' },
    { name: 'Склад', start: 64, size: 32, fill: 'var(--border-strong)', prefix: true, value: '10.20.6.64/27' },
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
    warmResult.textContent = 'Верно: офис .0–.63 (/26), склад .64–.95 (/27). Задача со звёздочкой открыта ниже.';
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
    const statusBox = group.querySelector('[role=status]');
    for (const option of options) {
      option.setAttribute('aria-pressed', 'false');
      option.addEventListener('click', () => {
        const isOk = option.dataset.feedback.startsWith('Верно');
        for (const other of options) {
          other.setAttribute('aria-pressed', String(other === option));
          if (other === option) other.dataset.state = isOk ? 'ok' : 'err';
          else delete other.dataset.state;
        }
        statusBox.textContent = option.dataset.feedback;
        statusBox.dataset.state = isOk ? 'ok' : 'err';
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
    syncPracticeStatus();
    feedback.textContent = '';
    inputs.forEach(input => input.removeAttribute('aria-invalid'));
    drawPractice([]);
  });
  const syncPracticeStatus = () => { status.textContent = (read(practiceKey) || read(deepPracticeKey)) ? 'Практика § 5.3 выполнена ✓' : 'Практика § 5.3 не выполнена'; };
  syncPracticeStatus();


  const blitzInput = $('blitz-network'), blitzFeedback = $('blitz-feedback');
  $('blitz-53').addEventListener('submit', event => {
    event.preventDefault();
    const correct = blitzInput.value.trim().replace(/\s*\/\s*/g, '/') === '10.20.4.64/26';
    blitzInput.setAttribute('aria-invalid', String(!correct));
    blitzFeedback.textContent = correct
      ? 'Верно. Шаг 64: .96 входит в блок .64–.127.'
      : 'Шаг равен 64. Найдите последнее начало блока, которое не больше .96, и укажите префикс.';
  });
  blitzInput.addEventListener('input', () => {
    blitzInput.removeAttribute('aria-invalid');
    blitzFeedback.textContent = '';
  });

  /* Deep-mode blitz check: .6-.9 boundary trap */
  (() => {
    const form = $('blitz-53-deep');
    if (!form) return;
    const input = $('blitz-deep-input');
    const fb = $('deep-blitz-feedback');
    form.addEventListener('submit', event => {
      event.preventDefault();
      const raw = input.value.trim();
      const parts = raw.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
      const norm = new Set(parts);
      if (parts.length === 2 && norm.has('10.40.6.0/23') && norm.has('10.40.8.0/23')) {
        input.setAttribute('aria-invalid', 'false');
        fb.dataset.state = 'ok';
        fb.textContent = 'Точно! 6 не делится на 4, поэтому один /22 невозможен; минимальное точное покрытие — два /23: 10.40.6.0/23 (.6–.7) и 10.40.8.0/23 (.8–.9).';
        return;
      }
      input.setAttribute('aria-invalid', 'true');
      fb.dataset.state = 'error';
      if (parts.some(p => /^10\.40\.(6|4)\.0\/22$/.test(p))) {
        fb.textContent = 'Ловушка границы: 6 не кратно шагу /22 (4)! Префикс 10.40.4.0/22 охватывает .4–.7 и потеряет .8–.9, а .6.0/22 вообще невыровнен. Разбейте диапазон на два чётных /23.';
      } else if (parts.some(p => /\/20$/.test(p))) {
        fb.textContent = '10.40.0.0/20 покроет .6–.9, но захватит 12 чужих сетей (.0–.5 и .10–.15). Разбейте на два точных /23.';
      } else {
        fb.textContent = 'Проверьте кратность в 3-м октете: для /23 границы чётные (.6+.7 и .8+.9). Запишите оба префикса через запятую.';
      }
    });
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      fb.textContent = '';
      delete fb.dataset.state;
    });
  })();

  /* Deep-mode multi-octet /21 practice (10.50.0.0/21 -> 8 /24 units: .0..7) */
  (() => {
    const form = $('deep-vlsm-form');
    if (!form) return;
    const band = $('deep-practice-band');
    const legend = $('deep-practice-legend');
    const fb = $('deep-vlsm-feedback');
    const deepInputs = ['deep-seg-dc', 'deep-seg-branch', 'deep-seg-dmz'].map($);
    const deepSpecs = [
      { name: 'ЦОД-А (700)', units: 4, prefix: 22, fill: tones[0] },
      { name: 'Филиалы (350)', units: 2, prefix: 23, fill: tones[1] },
      { name: 'DMZ (150)', units: 1, prefix: 24, fill: tones[2] },
    ];

    function drawDeepBand(placed) {
      const regions = [];
      let cursor = 0;
      for (const b of [...placed].sort((a, b) => a.start - b.start)) {
        if (b.start > cursor) regions.push({ name: 'Свободно', start: cursor, units: b.start - cursor, fill: freeFill });
        regions.push(b);
        cursor = b.start + b.units;
      }
      if (cursor < 8) regions.push({ name: 'Свободно', start: cursor, units: 8 - cursor, fill: freeFill });
      band.style.gridTemplateColumns = regions.map(r => r.units + 'fr').join(' ');
      band.replaceChildren();
      legend.replaceChildren();
      for (const r of regions) {
        const chip = document.createElement('span');
        chip.style.background = r.fill;
        band.append(chip);
        const li = document.createElement('li');
        li.style.setProperty('--swatch', r.fill);
        const bEl = document.createElement('b');
        bEl.textContent = r.name;
        const end = r.start + r.units - 1;
        const rangeTxt = r.units === 1 ? ' .' + r.start + '.0/24' : ' .' + r.start + '–.' + end + (r.prefix ? ' (/ ' + r.prefix + ')'.replace('/ ', '/') : '');
        li.append(bEl, rangeTxt);
        legend.append(li);
      }
    }

    const parseDeep = text => {
      const m = /^10\.50\.([0-9]{1,3})\.0\s*\/\s*(2[1-4])$/.exec(text.trim());
      if (!m) return null;
      const oct3 = +m[1], prefix = +m[2];
      const units = 2 ** (24 - prefix);
      return { start: oct3, units, prefix };
    };

    const overlapUnits = (a, b) => a.start < b.start + b.units && b.start < a.start + a.units;

    function validateDeep(report) {
      const placed = [];
      deepInputs.forEach(inp => inp.removeAttribute('aria-invalid'));
      for (let i = 0; i < deepInputs.length; i++) {
        const spec = deepSpecs[i];
        const blk = parseDeep(deepInputs[i].value);
        let err = '';
        if (!blk) err = 'Введите сеть из пула 10.50.0.0/21 в формате 10.50.X.0/prefix (маска /21–/24).';
        else if (blk.prefix !== spec.prefix) err = 'Для этого сегмента минимальная оптимальная маска — /' + spec.prefix + ' (' + spec.units + ' блока /24).';
        else if (blk.start < 0 || blk.start + blk.units > 8) err = 'Подсеть выходит за границы выделенного пула 10.50.0.0/21 (третьи октеты .0–.7).';
        else if (blk.start % blk.units !== 0) err = 'Невыровненная граница: для /' + blk.prefix + ' 3-й октет должен делиться на ' + blk.units + ' (сейчас .' + blk.start + ').';
        else if (placed.some(ex => overlapUnits(ex, blk))) err = 'Подсеть перекрывается с уже размещённым сегментом.';
        else {
          let first = 0;
          while (placed.some(ex => overlapUnits(ex, { start: first, units: spec.units }))) first += spec.units;
          if (blk.start !== first) err = 'Блок допустим, но есть более ранняя свободная выровненная граница (10.50.' + first + '.0/' + spec.prefix + ').';
        }
        if (err) {
          if (report) {
            fb.dataset.state = 'error';
            fb.textContent = spec.name + ': ' + err;
            deepInputs[i].setAttribute('aria-invalid', 'true');
          }
          drawDeepBand(placed);
          return false;
        }
        placed.push({ ...blk, name: spec.name, fill: spec.fill });
      }
      drawDeepBand(placed);
      fb.dataset.state = 'ok';
      fb.textContent = 'Инженерный план верен: .0–.3 (/22), .4–.5 (/23), .6 (/24), а 10.50.7.0/24 остался свободным резервом под рост.';
      if (report) {
        save(deepPracticeKey, JSON.stringify(deepInputs.map(inp => inp.value.trim())));
        syncPracticeStatus();
      }
      return true;
    }

    drawDeepBand([]);
    try {
      const saved = JSON.parse(read(deepPracticeKey));
      if (Array.isArray(saved) && saved.length === deepInputs.length && saved.every(x => typeof x === 'string')) {
        saved.forEach((v, i) => { deepInputs[i].value = v; });
        if (!validateDeep(false)) { deepInputs.forEach(inp => { inp.value = ''; }); drawDeepBand([]); }
      }
    } catch {}

    form.addEventListener('submit', e => { e.preventDefault(); validateDeep(true); });
    form.addEventListener('input', () => {
      fb.textContent = '';
      delete fb.dataset.state;
      deepInputs.forEach(inp => inp.removeAttribute('aria-invalid'));
      drawDeepBand([]);
    });
    form.addEventListener('reset', () => {
      save(deepPracticeKey, '');
      syncPracticeStatus();
      fb.textContent = '';
      delete fb.dataset.state;
      deepInputs.forEach(inp => inp.removeAttribute('aria-invalid'));
      drawDeepBand([]);
    });
  })();



  /* Interactive 4th-octet binary sandbox (10.20.4.0/24) */
  (() => {
    const strip = $('sbStrip');
    if (!strip) return;
    const splitBtn = $('sbSplitBtn');
    const mergeBtn = $('sbMergeBtn');
    const freeBtn = $('sbFreeBtn');
    const resetBtn = $('sbResetBtn');
    const prevBtn = $('sbPrevBtn');
    const nextBtn = $('sbNextBtn');
    const navInfo = $('sbNavInfo');
    const presetsWrap = $('sbPresets');
    const statusEl = $('sbStatus');
    const summaryEl = $('sbSummary');
    const mCidr = $('sbMetricCidr');
    const mMask = $('sbMetricMask');
    const mSize = $('sbMetricSize');
    const mRange = $('sbMetricRange');
    const mNetBc = $('sbMetricNetBc');
    const mHosts = $('sbMetricHosts');

    const deptLabels = {
      office: 'Офис',
      servers: 'Серверная',
      cameras: 'Камеры',
      p2p: 'P2P',
    };

    let blocks = [{ start: 0, size: 256, dept: null, slot: -1 }];
    let selectedStart = 0;

    const prefixOf = size => 32 - Math.round(Math.log2(size));
    const maskOctetOf = size => 256 - size;
    const findSelectedIdx = () => {
      let idx = blocks.findIndex(b => b.start === selectedStart);
      if (idx === -1) { idx = 0; selectedStart = blocks[0].start; }
      return idx;
    };

    function findFreeBuddyIdx(idx) {
      const b = blocks[idx];
      if (!b || b.dept || b.size >= 256) return -1;
      const buddyStart = b.start ^ b.size;
      const buddyIdx = blocks.findIndex(x => x.start === buddyStart && x.size === b.size && !x.dept);
      return buddyIdx;
    }

    function setStatus(msg, state) {
      statusEl.textContent = msg;
      if (state) statusEl.dataset.state = state;
      else delete statusEl.dataset.state;
    }

    function renderSandbox(customMsg, customState) {
      const selIdx = findSelectedIdx();
      const sel = blocks[selIdx];

      strip.style.gridTemplateColumns = blocks.map(b => b.size + 'fr').join(' ');
      strip.replaceChildren();

      blocks.forEach((b, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sb-block';
        btn.dataset.start = String(b.start);
        btn.dataset.size = String(b.size);
        btn.dataset.selected = String(idx === selIdx);
        btn.dataset.assigned = String(Boolean(b.dept));
        if (b.dept) btn.dataset.slot = String(b.slot);
        if (b.size <= 16) btn.dataset.compact = 'true';
        if (b.size <= 8) btn.dataset.tiny = 'true';

        const p = prefixOf(b.size);
        const end = b.start + b.size - 1;
        btn.setAttribute('aria-pressed', String(idx === selIdx));
        btn.setAttribute(
          'aria-label',
          (b.dept ? deptLabels[b.dept] + ' · ' : 'Свободно · ') +
            '10.20.4.' + b.start + '/' + p + ', диапазон .' + b.start + '–.' + end
        );

        const top = document.createElement('span');
        top.className = 'sb-block-prefix';
        top.textContent = b.size >= 16 ? '.' + b.start + '/' + p : '/' + p;

        const sub = document.createElement('span');
        sub.className = 'sb-block-sub';
        sub.textContent = b.dept ? deptLabels[b.dept] : (b.size - 2) + ' хост.';

        btn.append(top, sub);
        btn.addEventListener('click', () => {
          selectedStart = b.start;
          renderSandbox();
        });
        btn.addEventListener('dblclick', () => {
          selectedStart = b.start;
          splitSelected();
        });
        strip.append(btn);
      });

      // Inspector metrics
      const p = prefixOf(sel.size);
      const end = sel.start + sel.size - 1;
      const usable = Math.max(0, sel.size - 2);
      mCidr.textContent = '10.20.4.' + sel.start + '/' + p + (sel.dept ? ' · ' + deptLabels[sel.dept] : '');
      mMask.textContent = '255.255.255.' + maskOctetOf(sel.size);
      mSize.textContent = sel.size + ' адресов (шаг ' + sel.size + ')';
      mRange.textContent = '.' + sel.start + ' — .' + end;
      mNetBc.textContent = '10.20.4.' + sel.start + ' / .' + end;
      mHosts.textContent = usable + ' рабочих (' + sel.size + ' − 2)';

      // Buttons availability & mobile block stepper
      splitBtn.disabled = Boolean(sel.dept) || sel.size <= 4;
      mergeBtn.disabled = findFreeBuddyIdx(selIdx) === -1;
      freeBtn.hidden = !sel.dept;
      if (prevBtn) prevBtn.disabled = selIdx <= 0;
      if (nextBtn) nextBtn.disabled = selIdx >= blocks.length - 1;
      if (navInfo) {
        navInfo.textContent =
          'Отсек ' + (selIdx + 1) + ' из ' + blocks.length + ' · .' + sel.start + '/' + p + (sel.dept ? ' (' + deptLabels[sel.dept] + ')' : '');
      }

      // Summary & preset placed states
      const assignedAddrs = blocks.reduce((sum, b) => sum + (b.dept ? b.size : 0), 0);
      const placedDepts = new Set(blocks.filter(b => b.dept).map(b => b.dept));
      summaryEl.textContent =
        'Назначено: ' + assignedAddrs + ' из 256 · Свободно: ' + (256 - assignedAddrs) + ' · Отделов: ' + placedDepts.size + '/4';

      presetsWrap.querySelectorAll('.sb-preset-btn').forEach(btn => {
        const placed = placedDepts.has(btn.dataset.dept);
        btn.dataset.placed = String(placed);
      });

      if (customMsg !== undefined) {
        setStatus(customMsg, customState);
      } else if (placedDepts.size === 4) {
        setStatus(
          'Отлично: все 4 отдела уложены в 10.20.4.0/24 без перекрытий! Осталось ' + (256 - assignedAddrs) + ' свободных адресов на будущее.',
          'ok'
        );
      } else if (sel.dept) {
        setStatus('Выбран назначенный отсек «' + deptLabels[sel.dept] + '» (10.20.4.' + sel.start + '/' + p + '). Нажмите «Освободить отсек», чтобы вернуть его в пул.');
      } else if (sel.size <= 4) {
        setStatus('Отсек 10.20.4.' + sel.start + '/30 минимальный (4 адреса, 2 хоста). Можно назначить P2P-линк или склеить обратно с соседним /30.');
      } else {
        setStatus('Свободный отсек 10.20.4.' + sel.start + '/' + p + ' (.' + sel.start + '–.' + end + '). Поделите его пополам или назначьте подходящий отдел.');
      }
    }

    function splitSelected() {
      const idx = findSelectedIdx();
      const b = blocks[idx];
      if (b.dept) {
        setStatus('Нельзя делить уже занятый отсек — сначала освободите его.', 'error');
        return;
      }
      if (b.size <= 4) {
        setStatus('Минимальный шаг в этой песочнице — /30 (4 адреса, 2 рабочих хоста).', 'error');
        return;
      }
      const half = b.size / 2;
      blocks.splice(idx, 1,
        { start: b.start, size: half, dept: null, slot: -1 },
        { start: b.start + half, size: half, dept: null, slot: -1 }
      );
      selectedStart = b.start;
      const p = prefixOf(half);
      renderSandbox('Разрезали пополам на два /' + p + ': .' + b.start + '–.' + (b.start + half - 1) + ' и .' + (b.start + half) + '–.' + (b.start + b.size - 1) + '.');
    }

    function mergeSelected() {
      const idx = findSelectedIdx();
      const buddyIdx = findFreeBuddyIdx(idx);
      if (buddyIdx === -1) return;
      const lo = Math.min(idx, buddyIdx);
      const mergedStart = Math.min(blocks[idx].start, blocks[buddyIdx].start);
      const mergedSize = blocks[idx].size * 2;
      blocks.splice(lo, 2, { start: mergedStart, size: mergedSize, dept: null, slot: -1 });
      selectedStart = mergedStart;
      renderSandbox('Склеили обратно в 10.20.4.' + mergedStart + '/' + prefixOf(mergedSize) + ' (' + mergedSize + ' адресов).');
    }

    function assignDept(dept, reqSize, hosts, slot) {
      // If already placed, select it and inform
      const existing = blocks.find(b => b.dept === dept);
      if (existing) {
        selectedStart = existing.start;
        renderSandbox('Отдел «' + deptLabels[dept] + '» уже стоит в 10.20.4.' + existing.start + '/' + prefixOf(existing.size) + '. Нажмите «Освободить отсек», если хотите переставить.');
        return;
      }

      // Try selected block first; if occupied or too small, find first free block >= reqSize
      let idx = findSelectedIdx();
      if (blocks[idx].dept || blocks[idx].size < reqSize) {
        const candidate = blocks.findIndex(b => !b.dept && b.size >= reqSize);
        if (candidate === -1) {
          renderSandbox(
            'Для «' + deptLabels[dept] + '» (' + hosts + ' хостов) нужен свободный выровненный отсек минимум /' + prefixOf(reqSize) + ' (' + reqSize + ' адресов). Склейте соседние свободные блоки или освободите место.',
            'error'
          );
          return;
        }
        idx = candidate;
      }

      // Split down cleanly by halves until size === reqSize
      let cuts = 0;
      while (blocks[idx].size > reqSize) {
        const b = blocks[idx];
        const half = b.size / 2;
        blocks.splice(idx, 1,
          { start: b.start, size: half, dept: null, slot: -1 },
          { start: b.start + half, size: half, dept: null, slot: -1 }
        );
        cuts++;
      }

      blocks[idx].dept = dept;
      blocks[idx].slot = slot;
      selectedStart = blocks[idx].start;
      const p = prefixOf(reqSize);
      const nextFree = blocks.find(b => !b.dept);
      const cutNote = cuts > 0 ? ' (автоматически поделили свободный блок пополам ' + cuts + '×)' : '';
      const placedCount = blocks.filter(b => b.dept).length;
      if (placedCount === 4) {
        renderSandbox();
      } else {
        if (nextFree) selectedStart = nextFree.start;
        renderSandbox(
          'Разместили «' + deptLabels[dept] + '» в 10.20.4.' + blocks[idx].start + '/' + p + cutNote + '. Следующий свободный отсек уже выделен.',
          'ok'
        );
      }
    }

    splitBtn.addEventListener('click', splitSelected);
    mergeBtn.addEventListener('click', mergeSelected);
    freeBtn.addEventListener('click', () => {
      const idx = findSelectedIdx();
      if (!blocks[idx].dept) return;
      const name = deptLabels[blocks[idx].dept];
      blocks[idx].dept = null;
      blocks[idx].slot = -1;
      renderSandbox('Освободили отсек 10.20.4.' + blocks[idx].start + '/' + prefixOf(blocks[idx].size) + ' (был «' + name + '»).');
    });
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        const idx = findSelectedIdx();
        if (idx > 0) { selectedStart = blocks[idx - 1].start; renderSandbox(); }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const idx = findSelectedIdx();
        if (idx < blocks.length - 1) { selectedStart = blocks[idx + 1].start; renderSandbox(); }
      });
    }
    resetBtn.addEventListener('click', () => {
      blocks = [{ start: 0, size: 256, dept: null, slot: -1 }];
      selectedStart = 0;
      renderSandbox('Шкаф сброшен к целому пулу 10.20.4.0/24.');
    });

    presetsWrap.querySelectorAll('.sb-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        assignDept(btn.dataset.dept, Number(btn.dataset.size), Number(btn.dataset.hosts), Number(btn.dataset.slot));
      });
    });

    renderSandbox();
  })();

  /* Interactive 3rd-octet progressive explorer (/24 -> /23 -> /22) */
  (() => {
    const grid = $('oct3Grid');
    if (!grid) return;
    const titleEl = $('oct3Title');
    const hostsEl = $('oct3Hosts');
    const descEl = $('oct3Desc');
    const binEl = $('oct3Binary');
    const stepBtns = [...document.querySelectorAll('[data-oct3]')];

    const modes = {
      '24': {
        active: [0],
        secondary: [],
        title: '10.20.0.0/24 · один блок (работаем в 4-м октете)',
        hosts: '256 адресов · 254 рабочих хоста',
        desc: 'Пока хватает 254 устройств, 3-й октет заморожен на .0, а всё деление идёт внутри 4-го октета (.0–.255). Как только нужен 255-й компьютер или второй этаж — выходим в 3-й октет.',
        binary: '3-й октет .0 = 00000000  (все 24 бита сети зафиксированы)',
      },
      '23': {
        active: [0, 1],
        secondary: [2, 3],
        title: '10.20.0.0/23 = .0/24 + .1/24 (шаг 2 · чётный + нечётный)',
        hosts: '512 адресов · 510 рабочих хостов',
        desc: 'Шкаф разбит на жёсткие пары соседних /24: .0+.1, .2+.3, .4+.5, .6+.7. Перегородку между .1 и .2 сдвинуть нельзя — они в разных парах, поэтому /23 всегда начинается с чётного числа.',
        binary: '.0 = 0000000|0   ← 7 общих бит (8 + 8 + 7 = /23)\n.1 = 0000000|1   ✓ пара .0+.1 выровнена на границе 2',
      },
      '22': {
        active: [4, 5, 6, 7],
        secondary: [],
        title: '10.20.4.0/22 = .4/24 + .5/24 + .6/24 + .7/24 (шаг 4 · филиал)',
        hosts: '1024 адреса · 4 блока /24 (1022 хоста как единая сеть)',
        desc: 'Готовые четвёрки соседних /24: .0–.3, .4–.7, .8–.11 (начало всегда делится на 4). В филиале .4 отдают людям, .5 — Wi-Fi, .6 дорезают в 4-м октете под серверы и камеры, .7 держат в резерве.',
        binary: '.4 = 000001|00   ← 6 общих бит (8 + 8 + 6 = /22)\n.5 = 000001|01\n.6 = 000001|10\n.7 = 000001|11   ✓ 4 кратно 4 (а .6–.9 в один /22 не лягут)',
      },
    };

    function renderOct3(key) {
      const m = modes[key] || modes['23'];
      stepBtns.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.oct3 === key)));
      grid.replaceChildren();
      for (let i = 0; i < 8; i++) {
        const cell = document.createElement('div');
        cell.className = 'oct3-cell';
        if (m.active.includes(i)) cell.dataset.active = 'true';
        else if (m.secondary.includes(i)) cell.dataset.active = 'secondary';
        const label = document.createElement('strong');
        label.textContent = '.' + i + '.0/24';
        const sub = document.createElement('span');
        sub.textContent = i.toString(2).padStart(4, '0') + '₂';
        cell.append(label, sub);
        grid.append(cell);
      }
      titleEl.textContent = m.title;
      hostsEl.textContent = m.hosts;
      descEl.textContent = m.desc;
      binEl.textContent = m.binary;
    }

    stepBtns.forEach(btn => btn.addEventListener('click', () => renderOct3(btn.dataset.oct3)));
    renderOct3('23');

    const jumpDeep = $('btnJumpDeep');
    if (jumpDeep) {
      jumpDeep.addEventListener('click', () => {
        selectMode('deep');
        const target = $('vlsm-sites');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  })();


  /* Interactive LPM + Null0 vs Routing Loop diagram in Deep mode */
  (() => {
    const btns = [...document.querySelectorAll('[data-loop-mode]')];
    if (!btns.length) return;
    const dstEl = $('loopPacketDst');
    const step1 = $('loopStep1');
    const step2 = $('loopStep2');
    const step3 = $('loopStep3');
    const vlan10Entry = $('loopVlan10Entry');
    const nullEntry = $('loopNullEntry');
    const defEntry = $('loopDefaultEntry');
    const verdict = $('loopVerdict');

    function setLoopMode(mode) {
      btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.loopMode === mode)));
      delete vlan10Entry.dataset.hit;
      delete nullEntry.dataset.hit;
      delete defEntry.dataset.hit;
      vlan10Entry.textContent = '10.40.4.0/24 · VLAN 10';
      nullEntry.textContent = '10.40.4.0/22 → Null0';
      defEntry.textContent = '0.0.0.0/0 via Ядро';

      if (mode === 'live') {
        dstEl.textContent = 'dst: 10.40.4.15 (живой узел)';
        step1.textContent = '1. Ядро → ABR по 10.40.4.0/22';
        step2.dataset.tone = 'ok';
        step2.textContent = '2. ABR → VLAN 10 по 10.40.4.0/24';
        step3.hidden = true;
        nullEntry.hidden = false;
        vlan10Entry.dataset.hit = 'ok';
        vlan10Entry.textContent = '→ 10.40.4.0/24 · VLAN 10 (LPM!)';
        verdict.dataset.state = 'ok';
        verdict.textContent = 'Штатная доставка (LPM): на ABR совпали и /24, и /22 → Null0, и 0.0.0.0/0. Побеждает самый длинный префикс 10.40.4.0/24 — пакет уходит прямо в VLAN 10, Null0 его не трогает.';
      } else if (mode === 'null0') {
        dstEl.textContent = 'dst: 10.40.7.55 (дыра в агрегате)';
        step1.textContent = '1. Ядро → ABR по 10.40.4.0/22';
        step2.dataset.tone = 'ok';
        step2.textContent = '2. ABR → Null0 по 10.40.4.0/22';
        step3.hidden = true;
        nullEntry.hidden = false;
        nullEntry.dataset.hit = 'ok';
        nullEntry.textContent = '→ 10.40.4.0/22 → Null0 (LPM!)';
        verdict.dataset.state = 'ok';
        verdict.textContent = 'Петля разорвана: сети 10.40.7.0/24 в филиале пока нет, но маршрут 10.40.4.0/22 → Null0 длиннее (по LPM), чем 0.0.0.0/0, поэтому ABR тихо отбрасывает пакет на входе.';
      } else {
        dstEl.textContent = 'dst: 10.40.7.55 (дыра в агрегате)';
        step1.textContent = '1. Ядро → ABR по 10.40.4.0/22';
        step2.dataset.tone = 'err';
        step2.textContent = '2. ABR → Ядро по 0.0.0.0/0';
        step3.hidden = false;
        nullEntry.hidden = true;
        defEntry.dataset.hit = 'err';
        defEntry.textContent = '→ 0.0.0.0/0 via Ядро (сработал!)';
        verdict.dataset.state = 'err';
        verdict.textContent = 'Петля маршрутизации: Ядро отправляет пакет в филиал по 10.40.4.0/22, а ABR (не найдя .7.0/24) возвращает его обратно в Ядро по 0.0.0.0/0 — так по кругу до обнуления TTL.';
      }
    }

    btns.forEach(b => b.addEventListener('click', () => setLoopMode(b.dataset.loopMode)));
    setLoopMode('null0');
  })();

  const boundary = ['Сначала размер, потом граница', 'Подберите маску по потребности. Затем проверьте, где блок может начаться целиком.'];
  const freeRange = ['Проверяйте весь блок', 'Свободного первого адреса мало: до конца новой подсети не должно быть занятых адресов.'];
  const sections = [
    { id: 'vlsm-steps', nav: 'Что такое VLSM и зачем оно нужно',
      notes: [boundary, ['Почему от большего к меньшему?', 'Если занять .0–.3 под P2P, первый свободный старт /25 сдвинется аж на .128.']],
      terms: [
        ['FLSM', 'Fixed-Length Subnet Mask — одинаковая длина маски у всех подсетей; тратит адреса впустую на малых сегментах.'],
        ['VLSM', 'Variable-Length Subnet Mask — маска переменной длины: свой размер блока под реальную задачу каждого отдела.'],
        ['P2P', 'Point-to-Point — прямой канал между двумя роутерами, которому нужны ровно 2 рабочих адреса.'],
      ] },
    { id: 'vlsm-sandbox', nav: 'Песочница 4-го октета и закрепление',
      notes: [['Проверка суммы', '128 + 64 + 32 + 4 + 28 = 256. Отдельно сверяйте выравнивание каждой границы.'], ['Двойной клик делит блок', 'В песочнице можно резать свободные отсеки пополам вплоть до /30 и склеивать пары обратно.']],
      terms: [
        ['Broadcast', 'Последний адрес подсети для широковещательной рассылки всем узлам сегмента; устройствам не назначается.'],
        ['Маска подсети', 'Определяет, какая часть IP-адреса отвечает за сеть, а какая — за устройства внутри неё (например, /26 = 255.255.255.192).'],
        ['RFC 3021', 'Стандарт для P2P-линков /31: оба адреса назначаются концам канала без потерь на адрес сети и broadcast.'],
      ] },
    { id: 'vlsm-octet3', nav: 'Плавный выход в 3-й октет (/23 → /22)',
      notes: [['Правило то же самое', 'В 3-м октете блоки тоже удваиваются: /23 имеет шаг 2 (чётные), /22 — шаг 4 (кратные 4).']],
      terms: [
        ['Октет', 'Один из четырёх 8-битных байтов IPv4-адреса (число от 0 до 255 между точками).'],
        ['/23 (шаг 2)', 'Два соседних /24 в готовой паре (чётный + нечётный: .0+.1, .2+.3), 510 рабочих хостов в одной сети.'],
        ['/22 (шаг 4)', 'Четыре соседних /24 в готовой четвёрке (.0–.3, .4–.7) под целый филиал.'],
      ] },
    { id: 'vlsm-summary', nav: 'Три ошибки и правило суммаризации',
      notes: [['Смежность ещё не выравнивание', 'Чтобы четыре соседние /24 образовали один /22, третий октет первой сети должен делиться на 4.']],
      terms: [
        ['Суммаризация', 'Объединение нескольких смежных выровненных сетей в одну короткую запись маршрута.'],
        ['Выровненная граница', 'Начало сети, кратное размеру её блока (для /26 кратно 64, для /22 — кратно 4 в 3-м октете).'],
      ] },
    { id: 'vlsm-sites', nav: 'Мультиоктетный VLSM и филиалы',
      notes: [['Читаемость плана', 'В иерархии /20 по 3-му октету сразу видна площадка, а по 4-му — роль сегмента.'], ['Цена фрагментации', 'Перенумерация затрагивает DHCP, ACL, правила межсетевых экранов и мониторинг.']],
      terms: [
        ['VLAN', 'Virtual LAN — логическое разделение одной физической локальной сети на изолированные широковещательные домены.'],
        ['RFC 3021 (/31)', 'На двухточечной линии /31 оба адреса назначаются роутерам — экономит вдвое больше адресов, чем /30.'],
        ['Loopback (/32)', 'Виртуальный интерфейс маршрутизатора, который всегда активен и служит его стабильным идентификатором.'],
        ['DHCP / ACL', 'DHCP автоматически раздаёт IP-адреса клиентам; ACL — списки контроля доступа, фильтрующие трафик по подсетям.'],
      ] },
    { id: 'vlsm-bits', nav: 'Побитовая суммаризация',
      notes: [['Сначала путь, затем анонс', 'Если части блока разнесены по площадкам, локальный агрегат безопасен лишь при наличии путей к объявляемым подсетям.']],
      terms: [
        ['Supernetting', 'Объединение выровненных смежных префиксов в более короткую маску (обратная операция к subnetting).'],
        ['CIDR-агрегация', 'Свёртка нескольких маршрутов в один анонс для уменьшения размера таблицы маршрутизации.'],
        ['Blackholing', '«Чёрная дыра»: трафик привлекается слишком широким маршрутом, но не может дойти до адресата и теряется.'],
      ] },
    { id: 'vlsm-null', nav: 'Суммаризация в OSPF и BGP',
      notes: [['Проверьте маршрут отбрасывания', 'Перед изменением защиты сверяйте агрегат, более конкретные маршруты и путь по умолчанию (0.0.0.0/0).']],
      terms: [
        ['ABR (OSPF)', 'Area Border Router — пограничный маршрутизатор между областями OSPF, на котором настраивают суммаризацию (area range).'],
        ['Null0', 'Виртуальный интерфейс отбрасывания пакетов («мусорная корзина» маршрутизатора) для разрыва маршрутных петель.'],
        ['LPM', 'Longest Prefix Match — правило выбора самого длинного (наиболее точного) совпавшего префикса в таблице маршрутизации.'],
        ['TTL', 'Time To Live — счётчик переходов в заголовке IP-пакета; уменьшается на 1 на каждом роутере, защищая сеть от вечных петель.'],
        ['BGP', 'Border Gateway Protocol — протокол внешней маршрутизации между автономными системами и крупными площадками.'],
      ] },
    { id: 'vlsm-cli', nav: 'Сверка плана с маршрутизатором',
      notes: [['Сверьте маску, а не только IP', 'Краткий список интерфейсов IOS не показывает маску. Сверьте её с маршрутом и выделенным диапазоном.']],
      terms: [
        ['C и L (Cisco IOS)', 'C (Connected) — непосредственно подключённая подсеть; L (Local) — локальный маршрут /32 к IP самого интерфейса.'],
        ['proto kernel scope link', 'Запись Linux ip route для сети, подключённой напрямую к интерфейсу (добавляется ядром автоматически).'],
        ['IOS XE / running-config', 'Сетевая ОС Cisco и её текущая активная конфигурация в оперативной памяти маршрутизатора.'],
      ] },
    { id: 'workbench-53', nav: 'Схема адресного пространства',
      notes: [boundary, ['Резерв меняет размер блока', 'Сначала добавьте запас к числу хостов, потом выберите маску.']],
      terms: [['Пул адресов', 'Исходный диапазон, из которого нарезаются подсети.']] },
    { id: 'vlsm-incident', nav: 'Мини-инцидент',
      notes: [freeRange],
      terms: [
        ['Перекрытие (overlap)', 'Два блока содержат хотя бы один общий адрес — трафик и ARP начинают конфликтовать.'],
        ['ARP', 'Address Resolution Protocol — протокол поиска MAC-адреса по IP внутри локальной сети; при неверной маске узел ищет чужой сервер локально вместо шлюза.'],
      ] },
    { id: 'quiz-53', nav: 'Проверка понимания',
      notes: [['Не округляйте вверх', 'Для адреса узла ищите ближайшую границу сети, которая не больше этого адреса.']],
      terms: [['Шаг сети', 'Расстояние между соседними началами блоков одной длины (256 − последний октет маски).']] },
    { id: 'vlsm-incident-deep', nav: 'Инженерный инцидент (Null0)',
      notes: [['Почему возникает петля', 'Агрегат /22 притягивает трафик из ядра, а 0.0.0.0/0 на ABR возвращает пакет обратно, если нужный /24 не поднят.']],
      terms: [
        ['Discard-маршрут', 'Маршрут на Null0, который принудительно сбрасывает пакеты к несуществующим подсетям внутри объявленного агрегата.'],
        ['TTL', 'Счётчик хопов в IP-заголовке: при петле пакет кружится между роутерами, съедая полосу, пока TTL не станет 0.'],
      ] },
    { id: 'quiz-53-deep', nav: 'Инженерный блиц-чек',
      notes: [['Проверяйте кратность до склейки', 'Если начало 3-го октета не делится на 4, свернуть 4 сети в один /22 без утечки невозможно.']],
      terms: [['Граница /23', 'Всегда чётный 3-й октет (.0, .2, .4, .6, .8) — пара из двух смежных /24.']] },
    { id: 'practice-53', nav: 'Самостоятельная нарезка и Studio',
      notes: [freeRange],
      terms: [['Выровненная граница', 'Адрес сети, кратный размеру её блока. Если участок занят, проверьте следующую такую границу.']] },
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
    const overviewNotes = deep ? [sections[4].notes[0], sections[6].notes[0]] : [boundary, sections[1].notes[0]];
    const overviewTerms = deep ? [sections[4].terms[0], sections[4].terms[1], sections[6].terms[0], sections[6].terms[1], sections[6].terms[2]] : [sections[0].terms[0], sections[0].terms[1], sections[2].terms[1]];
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
