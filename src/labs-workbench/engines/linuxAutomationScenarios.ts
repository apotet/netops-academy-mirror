import type { LinuxHostState, LinuxScenarioSpec, VfsNode } from './linuxEngine';
import { hasLinuxLogPipelineReport, LINUX_LOG_PIPELINE_ACCESS_LOG } from './linuxLogPipeline';
import { BACKUP_SCRIPT_PATH, BACKUP_TARGET_PATH, BROKEN_BACKUP_SCRIPT, createBackupScriptGoals } from './linuxBackupScript';

function baseHost(hostname: string): LinuxHostState {
  return {
    hostname,
    user: 'netops',
    groups: ['netops'],
    cwd: '/home/netops',
    vfs: {
      '/': dir('root'),
      '/home': dir('root'),
      '/home/netops': dir('netops'),
      '/var': dir('root'),
    },
    interfaces: [{
      name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true,
      mtu: 65536, ipv4: { address: '127.0.0.1', prefix: 8 },
    }],
    routes: [],
    services: [],
    logs: [],
    flags: { readFiles: [], successfulPings: [] },
  };
}

function dir(owner: 'root' | 'netops'): VfsNode {
  return { kind: 'dir', owner, group: owner, mode: '0755' };
}

function file(owner: 'root' | 'netops', content: string): VfsNode {
  return { kind: 'file', owner, group: owner, mode: '0644', content };
}

const repairedScriptLines = [
  '#!/bin/bash',
  'set -euo pipefail',
  'TARGET_DIR="/var/backups/app"',
  'BACKUP_FILE="$TARGET_DIR/daily dump.tar.gz"',
  'if [ -f "$BACKUP_FILE" ]; then',
  '  echo "Backup found: $BACKUP_FILE"',
  'else',
  '  echo "Backup missing: $BACKUP_FILE"',
  '  exit 1',
  'fi',
];

export const LINUX_TRACK8_AUTOMATION_SCENARIOS: readonly LinuxScenarioSpec[] = [
  {
    id: 'linux-log-pipelines',
    code: '8.1',
    aliases: ['8.1', 'log-pipelines'],
    revision: 1,
    trackId: 'track-8-automation',
    title: 'Разбор логов конвейерами',
    subtitle: 'log-ops01 · Nginx · grep / awk / sort / uniq -c',
    difficulty: 2,
    brief: 'В журнале Nginx всплеск ошибок. Выделите аномалии, посчитайте запросы по IP и сохраните проверяемый отчёт.',
    description:
      'Разберите /var/log/nginx/access.log. Отдельно найдите ответы 429 или 502, затем посчитайте запросы по клиентским IP. Сохраните строку с лидером и числом запросов (или весь топ) в top_ips.txt или suspect_ip.txt в домашнем каталоге. Прочитайте файл и проверьте результат.',
    hint: 'Счётчик соседних повторов не объединяет строки, разбросанные по журналу. Сгруппируйте IP сортировкой, а затем отсортируйте сами счётчики как числа.',
    compatNote: 'Учебная модель конвейера: поддерживаемые команды видны в справке терминала.',
    suggestedCommands: [],
    reviewRequiresAllGoals: true,
    referenceSolution: [
      "grep -E ' (429|502) ' /var/log/nginx/access.log",
      "cat /var/log/nginx/access.log | awk '{print $1}' | sort | uniq -c | sort -rn | head -n 5",
      "cat /var/log/nginx/access.log | awk '{print $1}' | sort | uniq -c | sort -rn | head -n 5 > ~/top_ips.txt",
      'cat ~/top_ips.txt',
    ],
    initialState: () => {
      const state = baseHost('log-ops01');
      return {
        ...state,
        automationLog: {},
        vfs: {
          ...state.vfs,
          '/var/log': dir('root'),
          '/var/log/nginx': dir('root'),
          '/var/log/nginx/access.log': file('root', LINUX_LOG_PIPELINE_ACCESS_LOG),
        },
      };
    },
    goals: [
      { id: 'log81-filter', label: 'Выделены аномальные ответы в журнале Nginx', check: (s) => Boolean(s.automationLog?.filtered) },
      { id: 'log81-top', label: 'Запросы посчитаны по IP, определён лидер', check: (s) => Boolean(s.automationLog?.ranked) },
      { id: 'log81-report', label: 'Отчёт с IP и числом запросов записан и проверен', check: hasLinuxLogPipelineReport },
    ],
  },
  {
    id: 'linux-backup-script-repair',
    code: '8.2',
    aliases: ['8.2', 'backup-script-repair'],
    revision: 1,
    trackId: 'track-8-automation',
    title: 'Ремонт Bash-скрипта проверки бэкапа',
    subtitle: 'ops-bot01 · переменные, кавычки, права и код завершения',
    difficulty: 2,
    brief: 'Проверка резервной копии сломалась. Воспроизведите ошибку, почините скрипт и подтвердите успешный прямой запуск кодом завершения.',
    description:
      'Осмотрите /home/netops/scripts/backup_check.sh и воспроизведите ошибку запуска. Скрипт должен проверять файл резервной копии с пробелом в имени, завершаться с ошибкой, если копии нет, и запускаться напрямую. После ремонта проверьте код последнего запуска.',
    hint: 'Проверьте первую строку, присваивание переменных, кавычки вокруг пути, ветку отсутствующего файла и отдельно право на исполнение. Текст можно переписать через терминал или дописывать по строкам.',
    compatNote: 'Учебная модель Bash поддерживает присваивания, проверку файла, вывод и коды завершения. Это не универсальный интерпретатор.',
    suggestedCommands: [],
    reviewRequiresAllGoals: true,
    referenceSolution: [
      'cat scripts/backup_check.sh',
      'bash scripts/backup_check.sh',
      ...repairedScriptLines.map((line, i) => `echo '${line}' ${i ? '>>' : '>'} scripts/backup_check.sh`),
      'chmod +x scripts/backup_check.sh',
      './scripts/backup_check.sh',
      'echo $?',
    ],
    initialState: () => {
      const state = baseHost('ops-bot01');
      return {
        ...state,
        backupScript: { lastExitCode: 0 },
        vfs: {
          ...state.vfs,
          '/home/netops/scripts': dir('netops'),
          [BACKUP_SCRIPT_PATH]: file('netops', BROKEN_BACKUP_SCRIPT),
          '/var/backups': dir('root'),
          '/var/backups/app': dir('root'),
          [BACKUP_TARGET_PATH]: file('root', 'Учебный архив резервной копии\n'),
        },
      };
    },
    goals: createBackupScriptGoals(),
  },
];
