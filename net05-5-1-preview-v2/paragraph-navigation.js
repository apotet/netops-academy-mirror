(() => {
  'use strict';
  const rooms = document.querySelector('.rail-left .rail-practice-box');
  const title = document.querySelector('.article-main h1');
  if (rooms && title) {
    const home = document.createComment('NET-05: desktop location for practice links');
    rooms.before(home);
    const mobile = document.createElement('details');
    mobile.className = 'lesson-disclosure net05-mobile-labs';
    const heading = document.createElement('summary');
    heading.textContent = 'Связанные пространства';
    mobile.append(heading);
    const phone = window.matchMedia('(max-width: 900px)');
    const place = () => {
      if (phone.matches) {
        (document.querySelector('.ipv6-mobile-outline') || title).after(mobile);
        mobile.append(rooms);
      } else {
        home.after(rooms);
        mobile.remove();
      }
    };
    place();
    phone.addEventListener('change', place);
  }
  for (const link of document.querySelectorAll('.net05-paragraph-nav a[rel]')) {
    link.addEventListener('click', () => {
      const url = new URL(link.href);
      url.searchParams.set('theme', document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
      link.href = url.href;
    });
  }
})();

/* Self-assessment is deliberately independent of reading and quiz credit. */
(() => {
  'use strict';
  const root = document.querySelector('.article-main');
  const nav = root?.querySelector('[data-net05-paragraph]:not([hidden])');
  const footer = root?.querySelector('.completion-bar');
  const actions = footer?.querySelector('.completion-actions');
  const caption = footer?.querySelector('.completion-text');
  const title = root?.querySelector('h1');
  const oldRead = actions?.querySelector('#completeLessonBtn, #read-53, #read-54, #read-55');
  if (!nav || !footer || !caption || !title || !oldRead) return;

  const key = 'netops_net05_assessment_v1:' + nav.dataset.net05Paragraph;
  const valid = value => value && ['understood', 'revisit'].includes(value.choice);
  const read = () => {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return valid(value) ? value : null;
    } catch { return null; }
  };
  let saved = read();
  let isPersisted = true;
  const store = value => {
    saved = value;
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
      isPersisted = true;
    } catch { isPersisted = false; }
  };
  const make = (name, text, cls) => {
    const node = document.createElement(name);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const oldRibbon = document.getElementById('ribbonStatus');
  const ribbon = make('span');
  if (oldRibbon) {
    oldRibbon.hidden = true;
    oldRibbon.classList.add('net05-legacy-assessment');
    oldRibbon.after(ribbon);
  }
  oldRead.hidden = true;
  oldRead.classList.add('net05-legacy-assessment');

  const heading = caption.querySelector('strong');
  const help = caption.querySelector('span');
  heading.textContent = 'Как усвоен материал?';
  heading.id ||= 'net05-assessment-title';
  if (help) help.textContent = 'Это ваша самооценка, отдельно от квиза и лабораторий.';
  footer.removeAttribute('aria-label');
  const group = make('div', '', 'net05-assessment-actions');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', heading.id);
  const understood = make('button', 'Материал усвоен', 'btn-secondary');
  const revisit = make('button', 'Остались вопросы · вернуться позже', 'btn-secondary');
  understood.type = revisit.type = 'button';
  group.append(understood, revisit);
  actions.prepend(group);

  const followup = make('div', '', 'net05-assessment-followup');
  const pick = make('label', 'К какому разделу вернуться?', 'net05-assessment-target');
  const select = make('select');
  pick.append(select);
  const reset = make('button', 'Сбросить самооценку', 'btn-secondary');
  reset.type = 'button';
  const status = make('p', '', 'net05-assessment-state');
  status.setAttribute('role', 'status');
  followup.append(pick, reset, status);
  footer.append(followup);

  const resume = make('aside', '', 'net05-assessment-resume');
  resume.setAttribute('aria-label', 'Отложенный раздел');
  const jump = make('a');
  resume.append(jump);
  (document.querySelector('.net05-mobile-labs') || title).after(resume);

  const getMode = () => {
    const chosen = document.querySelector('.depth-btn[aria-pressed="true"]');
    const label = (chosen?.getAttribute('aria-label') || chosen?.textContent || '').toLowerCase();
    const mode = chosen?.dataset.mode || new URLSearchParams(location.search).get('mode');
    if (mode === 'practice' || label.includes('разбор')) return 'practice';
    if (mode === 'deep' || label.includes('глубина')) return 'deep';
    return 'basic';
  };
  const sections = () => [...document.querySelectorAll('#outlineList a[href^="#"]')]
    .map(a => {
      const anchor = a.getAttribute('href');
      const target = document.getElementById(anchor.slice(1));
      const name = a.textContent.trim();
      return target && name ? {anchor, name} : null;
    }).filter(Boolean);
  const getTarget = () => sections().find(({anchor}) => anchor === location.hash) || sections()[0]
    || {anchor: '#lesson-start', name: 'Начало параграфа'};
  const makeChoice = (choice, target = getTarget()) => choice === 'understood'
    ? {choice}
    : {choice, mode: getMode(), anchor: target.anchor, name: target.name};

  function render() {
    const isUnderstood = saved?.choice === 'understood';
    const isDeferred = saved?.choice === 'revisit';
    understood.setAttribute('aria-pressed', String(isUnderstood));
    understood.classList.toggle('is-done', isUnderstood);
    revisit.setAttribute('aria-pressed', String(isDeferred));
    pick.hidden = !isDeferred;
    reset.hidden = !saved;
    resume.hidden = !isDeferred;
    ribbon.textContent = isUnderstood ? 'Материал усвоен' : isDeferred ? 'Вернуться позже' : 'Самооценка не выбрана';
    status.textContent = !isPersisted ? 'Браузер не сохранил выбор. Он действует только на открытой странице.'
      : isUnderstood ? 'Материал усвоен по вашей самооценке.'
      : isDeferred ? 'Сохранено в этом браузере. Ссылка на выбранный раздел появится в начале параграфа.'
      : '';
    if (!isDeferred) return;

    const offers = [...sections()];
    if (!offers.some(({anchor}) => anchor === saved.anchor)) {
      offers.unshift({anchor: saved.anchor, name: saved.name});
    }
    const navOptions = offers.map(({anchor, name}) => {
      const option = make('option', name);
      option.value = anchor;
      return option;
    });
    select.replaceChildren(...navOptions);
    select.value = saved.anchor;
    const url = new URL(location.href);
    url.hash = saved.anchor;
    if (saved.mode === 'basic') url.searchParams.delete('mode'); else url.searchParams.set('mode', saved.mode);
    jump.href = url.href;
    jump.textContent = 'Вернуться к разделу: ' + saved.name;
  }
  understood.addEventListener('click', () => { store(makeChoice('understood')); render(); });
  revisit.addEventListener('click', () => { store(makeChoice('revisit')); render(); });
  select.addEventListener('change', () => {
    const target = sections().find(({anchor}) => anchor === select.value);
    if (target) { store(makeChoice('revisit', target)); render(); }
  });
  reset.addEventListener('click', () => { store(null); render(); understood.focus(); });
  window.addEventListener('storage', event => { if (event.key === key) { saved = read(); render(); } });
  // Each lesson rebuilds its outline when switching layers.
  for (const button of root.querySelectorAll('.depth-btn')) button.addEventListener('click', render);
  render();
})();
