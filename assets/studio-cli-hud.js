(() => {
        const selector = '[role="dialog"][aria-label^="Полноэкранная консоль · "]';
        const toggleSelector = 'button[title="Показать или скрыть боковую панель (Ctrl+B)"], [data-netops-task-toggle]';
        const dockSelector = 'aside[aria-label="Боковая панель задания и инспектора"], aside[aria-label="Мобильная панель задания"]';
        let pending = false;
        let active = null;
        let wasOpen = false;
        const resize = (dialog = active) => {
          if (!dialog || !window.visualViewport) return;
          const { height, offsetTop, scale } = window.visualViewport;
          if (scale !== 1) return;
          dialog.style.setProperty('--netops-focus-height', height + 'px');
          dialog.style.setProperty('--netops-focus-top', offsetTop + 'px');
          dialog.toggleAttribute('data-netops-short-view', height < 540);
        };
        window.visualViewport?.addEventListener('resize', () => resize());
        window.visualViewport?.addEventListener('scroll', () => resize());
        const renderTask = (dialog, dock) => {
          const log = dialog.querySelector('[role="log"]');
          const hud = dialog.querySelector('[aria-label="Контекст полноэкранного терминала"]');
          if (!log || !hud) return;
          const taskTab = [...hud.querySelectorAll('[role="group"] > button')].find(button =>
            button.textContent.trim() === 'Задание');
          if (taskTab) taskTab.setAttribute('data-netops-hud-task', '');
          if (dialog.hasAttribute('data-netops-vlan-pilot')) {
            for (const b of hud.querySelectorAll('[role="group"] > button')) {
              if (b.textContent.trim() === 'Цели проверки') b.setAttribute('data-netops-pilot-goals', '');
            }
            const stage = hud.querySelector(':scope > div:not([role]) p:not([data-netops-pilot-readable-stage]) > strong');
            const position = stage?.textContent.match(/^Этап\s+(\d+)\/(4|5)$/u);
            const common = [
              'Войдите в привилегированный режим.',
              'Перейдите в режим глобальной конфигурации.',
              'Создайте VLAN 10 и задайте ей имя Users.'
            ];
            const actions = position?.[2] === '5' ? [
              ...common,
              'Назначьте порту gi1/0/1 режим access.',
              'Назначьте порту VLAN 10, включите его и проверьте параметры.'
            ] : [...common, 'Назначьте порту FastEthernet0/1 VLAN 10 без тега и включите порт.'];
            const objective = actions[Number(position?.[1]) - 1];
            if (objective && stage) {
              const authored = stage.parentElement;
              let readable = authored.nextElementSibling;
              if (!readable?.hasAttribute('data-netops-pilot-readable-stage')) {
                readable = document.createElement('p');
                readable.setAttribute('data-netops-pilot-readable-stage', '');
                authored.after(readable);
              }
              const text = `${stage.textContent} · ${objective}`;
              if (readable.textContent !== text) readable.textContent = text;
              authored.setAttribute('data-netops-pilot-authored-stage', '');
            }
            const command = hud.querySelector(':scope > div:not([role]) code');
            command?.removeAttribute('data-netops-pilot-duplicate-command');
          }
          const content = hud.querySelector(':scope > div:not([role])');
          const isTaskActive = !taskTab || taskTab.getAttribute('aria-pressed') === 'true';
          let line = log.previousElementSibling;
          const brief = isTaskActive ? content?.querySelector('p')?.textContent.trim() : line?.dataset.brief;
          if (!brief) return;
          const full = (isTaskActive ? content?.querySelector('details p')?.textContent.trim() : line?.dataset.full) || brief;
          if (!line?.hasAttribute('data-netops-task-line') || line.dataset.brief !== brief || line.dataset.full !== full) {
            const next = document.createElement('div');
            next.setAttribute('data-netops-task-line', '');
            next.dataset.brief = brief;
            next.dataset.full = full;
            const label = document.createElement('strong');
            label.textContent = 'Задание: ';
            if (brief.length > 80 || full !== brief) {
              const details = document.createElement('details');
              const summary = document.createElement('summary');
              const preview = document.createElement('span');
              preview.textContent = brief;
              const body = document.createElement('p');
              body.textContent = full;
              summary.append(label, preview);
              details.append(summary, body);
              next.append(details);
            } else {
              next.append(label, brief);
            }
            if (line?.hasAttribute('data-netops-task-line')) line.replaceWith(next);
            else log.before(next);
          }
          const row = log.firstElementChild;
          const info = row?.firstElementChild;
          row?.toggleAttribute('data-netops-replaced-mode-line', !!info?.classList.contains('text-slate-400') &&
            /^Режим обучения: (?:все )?консоли и истори[ия] команд очищены\./u.test(info.textContent));
          const goalsTab = [...(dock?.firstElementChild?.querySelectorAll('button') || [])].find(button =>
            button.textContent.trim() === 'Задание');
          if (goalsTab) {
            goalsTab.setAttribute('data-netops-goals-tab', '');
            goalsTab.setAttribute('aria-label', 'Цели');
            const goalsContent = dock.lastElementChild?.firstElementChild;
            if (goalsContent?.classList.contains('text-xs')) {
              if (dialog.hasAttribute('data-netops-vlan-pilot')) {
                const walkthrough = [...goalsContent.children].find(section =>
                  section.firstElementChild?.textContent.trim().startsWith('Пошаговый маршрут'));
                if (walkthrough && !walkthrough.previousElementSibling?.hasAttribute('data-netops-pilot-steps')) {
                  const details = document.createElement('details');
                  const summary = document.createElement('summary');
                  details.setAttribute('data-netops-pilot-steps', '');
                  summary.textContent = 'Показать все шаги';
                  details.append(summary);
                  walkthrough.setAttribute('data-netops-pilot-walkthrough', '');
                  walkthrough.before(details);
                }
              }
              for (const section of goalsContent.children) {
                const text = (section.matches('p') ? section : section.querySelector(':scope > p:first-child'))?.textContent.trim();
                section.toggleAttribute('data-netops-duplicate-task', text === brief || text === full);
              }
            }
          }
        };
        const sync = () => {
          pending = false;
          const dialog = document.querySelector(selector);
          const toggle = dialog?.querySelector(toggleSelector);
          if (!toggle) { active = null; wasOpen = false; return; }
          const docks = Array.from(dialog.querySelectorAll(dockSelector));
          const isOpen = docks.length > 0;
          const focusTerminal = active === dialog && wasOpen && !isOpen &&
            (document.activeElement === toggle || document.activeElement === document.body) &&
            matchMedia('(pointer:fine)').matches;
          dialog.setAttribute('data-netops-console-focus', '');
          dialog.toggleAttribute('data-netops-vlan-pilot',
            dialog.querySelector('select[aria-label="Выбор сетевого сценария"]')?.value === 'cisco-vlan-access-basic');
          toggle.setAttribute('data-netops-task-toggle', '');
          toggle.setAttribute('aria-expanded', String(isOpen));
          toggle.setAttribute('aria-label', isOpen ? 'Скрыть панель' : 'Панель стенда');
          for (const dock of docks) dock.setAttribute('data-netops-task-panel', '');
          toggle.title = 'Схема и цели (Ctrl+B)';
          resize(dialog);
          if (isOpen) docks.forEach(dock => renderTask(dialog, dock));
          else renderTask(dialog);
          active = dialog;
          wasOpen = isOpen;
          if (focusTerminal) dialog.querySelector('input[aria-label="Строка ввода команды терминала"]:enabled, input[aria-label^="Команда Linux терминала"]:enabled, input[aria-label^="Команда консоли Cisco IOS"]:enabled')?.focus({ preventScroll: true });
        };
        const init = () => {
          const root = document.getElementById('root');
          if (!root) return;
          new MutationObserver(() => {
            if (!pending) { pending = true; requestAnimationFrame(sync); }
          }).observe(root, { childList: true, subtree: true });
          sync();
        };
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', init, { once: true });
        } else {
          init();
        }
      })();
