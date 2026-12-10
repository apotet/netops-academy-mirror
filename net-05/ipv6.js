(() => {
  'use strict';
  const by = (id) => document.getElementById(id);
  const root = document.documentElement;
  const keys = ['netops_theme_v1', 'netops_51_theme', 'netops_labs_theme', 'netops-academy-theme-v2'];
  const readKey = 'netops-textbook-read:netops-55';
  const params = () => new URL(location.href);
  const stored = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const chosenTheme = params().searchParams.get('theme');
  const validTheme = t => t === 'dark' || t === 'light';
  function theme(value) {
    root.dataset.theme = value;
    by('themeLabel').textContent = value === 'dark' ? 'Светлая' : 'Тёмная';
    by('themeIcon').textContent = value === 'dark' ? '☀' : '☾';
    for (const a of document.querySelectorAll('[data-theme-link]')) {
      const url = new URL(a.href);
      url.searchParams.set('theme', value);
      a.href = url.href;
    }
  }
  theme(validTheme(chosenTheme) ? chosenTheme : keys.map(stored).find(validTheme) || 'light');
  by('themeToggle').addEventListener('click', () => {
    const value = root.dataset.theme === 'dark' ? 'light' : 'dark';
    theme(value);
    keys.forEach(key => save(key,value));
    const u = params();
    u.searchParams.set('theme',value);
    history.replaceState(null,'',u);
  });

  const buttons = [...document.querySelectorAll('[data-mode]')];
  let sections = [];
  let active;
  function setNote(section) {
    if (!section) return;
    by('marginNote').textContent = section.dataset.note;
    by('marginTerm').textContent = section.dataset.term;
    for (const a of document.querySelectorAll('#outlineList a, #mobileOutline a')) {
      if (a.hash === '#' + section.id) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
  }
  const jumpSection = () => sections.find(section => '#' + section.id === location.hash);
  function fromScroll() {
    if (!sections.length) return;
    let current = sections[0];
    for (const s of sections) if (s.getBoundingClientRect().top <= 150) current = s;
    setNote(current);
  }
  function show(mode) {
    active = buttons.some(b => b.dataset.mode === mode) ? mode : 'basic';
    for (const b of buttons) {
      const on = b.dataset.mode === active;
      b.setAttribute('aria-pressed',String(on));
      b.classList.toggle('active',on);
      by(b.getAttribute('aria-controls')).hidden = !on;
    }
    const lab = document.querySelector('[data-ipv6-lab]');
    const labUrl = new URL(lab.href);
    labUrl.searchParams.set('mode', active);
    lab.href = labUrl.href;
    const panel = by('layer-' + active);
    by('readTime').textContent = '§ 5.5 · ' + panel.dataset.minutes + ' мин';
    sections = [...panel.querySelectorAll('section')];
    for (const id of ['outlineList','mobileOutline']) {
      const items = sections.map(section => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.className = 'outline-link';
        a.href = '#' + section.id;
        a.textContent = section.querySelector('.section-index').textContent + ' · ' + section.querySelector('h2').textContent;
        a.addEventListener('click', () => setNote(section));
        li.append(a);
        return li;
      });
      by(id).replaceChildren(...items);
    }
    setNote(jumpSection() || sections[0]);
  }
  const restore = () => {
    show(params().searchParams.get('mode'));
    if (jumpSection()) requestAnimationFrame(() => jumpSection()?.scrollIntoView());
  };
  restore();
  for (const b of buttons) b.addEventListener('click', () => {
    const mode = b.dataset.mode;
    if (mode === active) return;
    const u = params();
    if (mode === 'basic') u.searchParams.delete('mode'); else u.searchParams.set('mode',mode);
    u.hash = '';
    history.pushState(null,'',u);
    show(mode);
  });
  window.addEventListener('popstate',restore);
  window.addEventListener('hashchange',() => setNote(jumpSection()));
  let pending = false;
  window.addEventListener('scroll', () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; fromScroll(); });
  }, {passive:true});

  for (const button of document.querySelectorAll('[data-answer]')) {
    button.addEventListener('click', () => {
      const quiz = button.closest('.ipv6-quiz');
      quiz.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b === button)));
      quiz.querySelector('.ipv6-feedback').textContent = button.dataset.answer;
    });
  }
  const lifetimeButtons = [...document.querySelectorAll('[data-lifetime]')];
  const lifetimePredictions = [...document.querySelectorAll('[data-lifetime-prediction]')];
  const updateLifetime = (value) => {
    const on = value === '1800';
    for (const choice of lifetimeButtons) {
      choice.setAttribute('aria-pressed', String(choice.dataset.lifetime === value));
    }
    by('lifetime-output').textContent = [
      '$ ip -6 addr show dev eth0 scope global',
      '    inet6 2001:db8:55:1::50/64 scope global',
      '',
      '$ ip -6 route show',
      ...(on ? ['default via fe80::1 dev eth0 proto ra'] : []),
      '2001:db8:55:1::/64 dev eth0 proto ra',
      'fe80::/64 dev eth0 proto kernel',
      '',
      '$ ip -6 route get 2001:db8:55:2::10',
      on ? '2001:db8:55:2::10 via fe80::1 dev eth0 src 2001:db8:55:1::50'
         : 'RTNETLINK answers: Network is unreachable'
    ].join('\n');
    by('lifetime-why').textContent = on
      ? 'Появился путь через fe80::1 на eth0. Адрес ноутбука и локальный префикс прежние.'
      : 'Адрес и локальный префикс остались. Роутер не предлагает себя как шлюз по умолчанию, а другого пути к сервису в этой схеме нет.';
  };
  for (const button of lifetimePredictions) {
    button.addEventListener('click', () => {
      for (const choice of lifetimePredictions) {
        choice.setAttribute('aria-pressed', String(choice === button));
      }
      const correct = button.dataset.lifetimePrediction === 'route';
      by('lifetime-feedback').textContent = correct
        ? 'Верно. Изменилось только объявление шлюза по умолчанию, а не адрес или локальный префикс.'
        : 'Адрес не меняется: префикс и его флаги прежние. Появляется только маршрут по умолчанию.';
      updateLifetime('1800');
      by('lifetime-detail').hidden = false;
    });
  }
  for (const button of lifetimeButtons) {
    button.addEventListener('click', () => updateLifetime(button.dataset.lifetime));
  }

  const readButton = by('read-55');
  let done = stored(readKey) === '1';
  const renderRead = () => {
    readButton.setAttribute('aria-pressed',String(done));
    readButton.classList.toggle('is-done',done);
    readButton.textContent = done ? 'Параграф § 5.5 прочитан ✓' : 'Отметить § 5.5 прочитанным';
    by('ribbonStatus').textContent = done ? 'Прочитано ✓' : 'Прогресс: не прочитано';
    by('ribbonStatus').classList.toggle('ribbon-status-done',done);
  };
  readButton.addEventListener('click', () => { done = !done; save(readKey,done ? '1' : '0'); renderRead(); });
  renderRead();
})();
