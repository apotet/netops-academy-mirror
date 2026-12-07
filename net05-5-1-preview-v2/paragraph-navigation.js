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
