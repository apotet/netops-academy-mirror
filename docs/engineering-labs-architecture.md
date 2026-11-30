# NetOps Academy — Архитектура инженерной среды лабораторий (Issue #20)

## 1. Сверка исходников и фактических версий (на момент аудита)
- **Старый NetOps (`apotet/my-gemini-mirror-site`)**: `main` = `6fb4b3b10a3808329f19314809267cff5d95d424` (живой сайт `https://apotet.github.io/my-gemini-mirror-site/`, HTTP 200).
  - Содержит зрелый симулятор `src/cli-lab/` объёмом **9 086 LOC**: 39 команд Cisco IOS в 11 модулях, сокращения команд, `Tab`, `?`, `do`, `no`, CST Spanning Tree (`SpanningTree.ts`), VLAN/Trunk forwarding, SVI и Host IPv4 reachability, `running-config`/`startup-config`, инъекция обрыва линка `setLinkState`, `GoalEvaluator` (16 предикатов) и **11 готовых сценариев** (вплоть до 4 коммутаторов + 8 ПК + STP).
  - Узкие места старого UI: монолитный `CliLabShell.tsx` (1 065 LOC) и 3 дублирующихся компонента топологии (`TopologyPanel.tsx` + `ExperimentalTopology.tsx` + `ExperimentalTopologyV2.tsx` = 3 248 LOC), отсутствие интерактивной Linux-консоли на узлах `linux-host`, отсутствие `Lab Core` контракта.
- **Новая Academy (`apotet/netops-academy`)**:
  - `develop` = `2e9ed0d651f6f28480c3b3531f658105c4551e08`.
  - Интеграционный PR #19 (`fedot/613-next-review-prototypes`) = `a93a04c0fd9262dc0ea44295aed779a100cc5f22`.
  - Публичное зеркало `https://apotet.github.io/netops-academy-mirror/#practice` работает (HTTP 200) и отдаёт именно коммит `a93a04c0fd9262dc0ea44295aed779a100cc5f22` (`reviewVersion: 3`, `scenarioCount: 12`). Прогнаны все **156/156** юнит-тестов на PR #19 — PASS.
  - Сильная сторона PR #19: чистый жизненный цикл `Lab Core` (`src/laboratories/core/*`), строгие `ContractRef`, negotiation capabilities, неразрушающий append-only журнал квитанций `netops-academy-practice-receipts-v1:` (`credit: 'none'`).
  - Слабая сторона PR #19: `NetworkCliTerminal` написал игрушечную грамматику на 117 строк (только 2 свитча и trunk без STP/SVI/L3/ping/save), а `LinuxLabConsole` (`filesystem.ts`, 189 LOC) ограничен 3 зашитыми файлами без `ip`/`route`/`ss`/`systemd`.

## 2. Ключевое архитектурное решение: «Тонкий Lab Core + Специализированные движки + Единая топологическая шина»

Мы **не** превращаем `Lab Core` в универсальный симулятор всех технологий и **не** ломаем его инварианты:
1. **`Lab Core` (конверт жизненного цикла)** отвечает за `ContractRef` (`scenario`, `practice`, `adapter`, `topology`), проверку capabilities, валидацию компактного `LabSnapshot` (`schema: 1`), `resetIndex`, `LabObservation` и запись локальной квитанции `credit: 'none'`.
2. **Разделение Canonical State vs. Ephemeral UI State**: `isJsonState()` в `src/laboratories/core/registry.ts` ограничивает снимок 4096 узлами и глубиной 12. Поэтому в `LabSnapshot.state` сериализуется только компактное каноническое состояние (конфиги устройств, права VFS, флаги линков — ~250–600 узлов даже для 4×SW + 8×PC), а история терминала, scrollback, выбранный слой и кадры анимации пакетов живут в эфемерном слое Workbench.
3. **Специализированные детерминированные движки на общей шине `UnifiedTopologyGraph`**:
   - **Network CLI**: переносит без переписывания `src/cli-lab/engine/*`, `vendors/cisco-ios/*` и 11 сценариев под адаптер `legacy-cisco-ios-engine-adapter@2`.
   - **Linux Lab**: новый клиентский POSIX VFS + сетевой стек (`ip`, `route`, `ss`, `ping`, `systemctl`, `chmod` octal/symbolic, конвейер `| grep`), который умеет подключаться к любому узлу `linux-host` на схеме Cisco.
   - **Packet Lab**: многохоповый захват с Wireshark-фильтром (`vlan == 10`, `proto == arp`, `drop`) и декодером Ethernet/802.1Q/IPv4.
   - **Network Builder**: визуальный конструктор графа с живым расчётом CST STP и прямой компиляцией в `NetworkState` для запуска в `Network CLI`.
   - **Code Lab**: декларативный JSON-аудит и генерация Cisco IOS без `eval` и без исполнения кода на хосте.
   - **Cloud Lab**: сегментация VPC и направленные правила Security Groups с проверкой сетевых потоков.

## 3. Карта переиспользования файлов
| Источник | Действие | Обоснование |
|---|---|---|
| `my-gemini-mirror-site/src/cli-lab/engine/*` (1 317 LOC) | Перенести без изменений | Проверенная логика STP/VLAN/SVI/Host/GoalEvaluator |
| `my-gemini-mirror-site/src/cli-lab/vendors/cisco-ios/*` (1 252 LOC) | Перенести без изменений | 39 реальных команд Cisco IOS, Tab, `?`, `do`, `wr` |
| `my-gemini-mirror-site/src/cli-lab/scenarios/*.ts` (11 файлов) | Перенести с сохранением ID | Готовая методическая прогрессия и совместимость ID |
| `my-gemini-mirror-site/src/cli-lab/CliLabShell.tsx` + 3 топологии | Заменить | Убрать 4 313 LOC дублирующего UI в пользу единого `TopologyCanvas` + `NetworkCliWorkbench` |
| `netops-academy/src/laboratories/core/*` (731 LOC) | Сохранить + расширить v2 | Контракты версий, квитанций и безопасности |
| `netops-academy/src/laboratories/engines/network-cli/terminal*` | Заменить адаптером legacy CLI | Сохранить 2-свичовый сценарий как alias/совместимый кейс |
| `netops-academy/src/laboratories/engines/linux-lab/filesystem.ts` | Заменить на `linuxEngine.ts` | Сохранить `linux-lab-report-console` по точному ID и целям |

## 4. Версионирование, совместимость и безопасность
- Формат `LabSnapshot.schema` остаётся `1`; расширенные адаптеры получают `adapterRef.revision = 2`.
- Локальные квитанции пишутся строго в `netops-academy-practice-receipts-v1:` (`credit: 'none'`), не затрагивая `ModuleProgress` и механизм восстановления R1.
- Полный запрет на host shell, `eval`, `new Function` и внешние сетевые вызовы из симуляторов.

## 5. План поэтапной интеграции с Федотом (через владельца)
1. **Этап 1 (PR-A)**: Перенести `src/cli-lab/{engine,vendors,scenarios}` в `netops-academy/src/laboratories/engines/network-cli/cisco-core/` + подключить `ciscoBridge` к `defineLabScenario` и юнит-тестам.
2. **Этап 2 (PR-B)**: Заменить `linux-lab/filesystem.ts` на `linuxEngine.ts`, сохранив прохождение существующего теста `tests/laboratory-linux-filesystem.test.mjs`.
3. **Этап 3 (PR-C)**: Подключить новый `LabsStudioApp` (6 лабораторий + `TopologyCanvas` + Builder→CLI handoff) в изолированный review-контур `#practice` с проверкой `npm run check && npm test && npm run build`.
