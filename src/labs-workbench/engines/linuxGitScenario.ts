import type { LinuxScenarioSpec } from './linuxEngine';
import {
  GIT_83_CONFLICT,
  GIT_83_POLICY,
  GIT_83_ROOT,
  createLinuxGitState,
  hasResolvedVlanPolicy,
  isGit83MergeCommitted,
  isGit83Verified,
} from './linuxGitEngine';

const POLICY_PATH = GIT_83_ROOT + '/' + GIT_83_POLICY;
export const LINUX_GIT_83_SCENARIO: LinuxScenarioSpec = {
  id: 'linux-git-conflict',
  code: '8.3',
  aliases: ['8.3', 'git-conflict'],
  revision: 1,
  trackId: 'track-8-automation',
  title: 'Git для NetOps: конфликт конфигов и ветки',
  subtitle: 'git-ops01 · слияние, индекс и безопасный откат',
  difficulty: 2,
  brief: 'Слияние веток остановилось на конфликте VLAN. Сохраните оба сегмента, зафиксируйте только политику и проверьте результат.',
  description: 'В net-configs уже начато слияние главной ветки и hotfix. Разберите статус, историю и файл vlan-policy.yml. Уберите маркеры, сохранив VLAN 20 и 30, и зафиксируйте только политику. Проверьте статус и историю после коммита. Временный debug.tmp допустим только вне индекса и истории.',
  hint: 'Индекс хранит снимок файла, а не ссылку на рабочую копию. При правке после индексации обновите снимок. Снятие файла с индексации оставляет сам файл на диске.',
  compatNote: 'Учебная модель локального Git. Здесь отрабатывается безопасная отмена индексации, а не переписывание общей истории. Опубликованные коммиты обычно отменяют новым коммитом, сохраняя историю.',
  suggestedCommands: [],
  reviewRequiresAllGoals: true,
  referenceSolution: [
    'git status',
    'git log --oneline',
    'cat vlan-policy.yml',
    "printf 'vlans:\\n  - 20\\n  - 30\\n' > vlan-policy.yml",
    'git add vlan-policy.yml',
    'git commit -m "Merge VLAN policy"',
    'git status',
    'git log --oneline',
  ],
  initialState: () => ({
    hostname: 'git-ops01',
    user: 'netops',
    groups: ['netops'],
    cwd: GIT_83_ROOT,
    gitLab: createLinuxGitState(),
    vfs: {
      '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0755' },
      [GIT_83_ROOT]: { kind: 'dir', owner: 'netops', group: 'netops', mode: '0755' },
      [GIT_83_ROOT + '/.git']: { kind: 'dir', owner: 'netops', group: 'netops', mode: '0755' },
      [POLICY_PATH]: { kind: 'file', owner: 'netops', group: 'netops', mode: '0644', content: GIT_83_CONFLICT },
      [GIT_83_ROOT + '/debug.tmp']: { kind: 'file', owner: 'netops', group: 'netops', mode: '0644', content: 'Локальный отладочный вывод\n' },
    },
    interfaces: [
      { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, mtu: 65536, ipv4: { address: '127.0.0.1', prefix: 8 } },
    ],
    routes: [],
    services: [],
    logs: [],
    flags: { readFiles: [], successfulPings: [] },
  }),
  goals: [
    {
      id: 'git83-diagnose',
      label: 'Проверены статус, история и конфликтный файл',
      check: (state) => Boolean(state.gitLab?.diagnosedStatus && state.gitLab.diagnosedLog && state.flags.readFiles.includes(POLICY_PATH)),
    },
    {
      id: 'git83-resolve',
      label: 'Конфликт устранён, VLAN 20 и 30 сохранены',
      check: (state) => hasResolvedVlanPolicy(state.vfs[POLICY_PATH]?.content),
      failHint: (state) => /^(?:<{7}|={7}|>{7})/m.test(state.vfs[POLICY_PATH]?.content ?? '')
        ? 'В рабочем файле остались маркеры незавершённого слияния.' : undefined,
    },
    {
      id: 'git83-commit',
      label: 'Создан коммит слияния без временного файла',
      check: (state) => isGit83MergeCommitted(state.gitLab),
    },
    {
      id: 'git83-verify',
      label: 'Проверены новый коммит и чистота отслеживаемых файлов',
      check: isGit83Verified,
    },
  ],
};
