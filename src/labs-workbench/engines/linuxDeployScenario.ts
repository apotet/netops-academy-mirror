import type { LinuxScenarioSpec } from './linuxEngine';
import {
  DEPLOY_KEY, DEPLOY_PEER, DEPLOY_ROOT, DEPLOY_TOKEN, DEPLOY_URL,
  deployApplied, deployBackupReady, deploySyncReady,
} from './linuxDeploy';

export const LINUX_DEPLOY_SCENARIO: LinuxScenarioSpec = {
  id: 'linux-release-delivery',
  code: '8.4',
  aliases: ['8.4', 'release-delivery'],
  revision: 1,
  title: 'Доставка релиза: HTTP, SSH и синхронизация',
  subtitle: 'deploy-01 · curl / scp / rsync',
  trackId: 'track-8-automation',
  difficulty: 3,
  brief: 'Адреса и доступы — в файле DEPLOY.md в домашнем каталоге. Проверьте API, сохраните копию конфига и примените релиз без временного кэша.',
  description: 'Учебный API: 10.80.0.10:8080 (здоровье: /api/health, применение: /api/deploy). Для применения нужен учебный токен ' +
    DEPLOY_TOKEN + ' и JSON-тело. Сохраните app.conf отдельно на backup@10.80.0.20:/srv/backups/ с ключом ~/.ssh/id_ed25519. ' +
    'Затем доставьте содержимое release/ в /srv/app/ без cache.tmp. Данные и соединения на этом стенде моделируются.',
  hint: 'Отделите одиночную резервную копию от синхронизации всего выпуска. Проверьте, куда попали файлы, и не путайте исключение при копировании с удалением уже загруженного кэша.',
  compatNote: 'HTTP и SSH моделируются: адреса и токен действуют только внутри учебного стенда.',
  referenceSolution: [
    `curl -i ${DEPLOY_URL}/api/health`,
    `scp -i ~/.ssh/id_ed25519 release/app.conf ${DEPLOY_PEER}:/srv/backups/`,
    `rsync -av --exclude='cache.tmp' release/ ${DEPLOY_PEER}:/srv/app/`,
    `curl -i -X POST -H 'Authorization: Bearer ${DEPLOY_TOKEN}' -H 'Content-Type: application/json' -d '{}' ${DEPLOY_URL}/api/deploy`,
  ],
  suggestedCommands: [],
  reviewRequiresAllGoals: true,
  showDetailsInDrill: true,
  initialState: () => {
    const dir = (owner: string, mode = '0755') => ({ kind: 'dir' as const, owner, group: owner, mode });
    const file = (content: string, mode = '0644') => ({ kind: 'file' as const, owner: 'netops', group: 'netops', mode, content });
    return {
      hostname: 'deploy-01', user: 'netops', groups: ['netops'], cwd: '/home/netops',
      vfs: {
        '/': dir('root'), '/home': dir('root'), '/home/netops': dir('netops'),
        '/home/netops/.ssh': dir('netops', '0700'),
        '/home/netops/DEPLOY.md': file([
          '# Паспорт учебного стенда',
          'Проверка состояния: GET ' + DEPLOY_URL + '/api/health.',
          'Применение релиза: POST ' + DEPLOY_URL + '/api/deploy; передайте JSON-объект, например {}.',
          'Заголовки: Content-Type: application/json; Authorization: Bearer ' + DEPLOY_TOKEN,
          'Ключ: ' + DEPLOY_KEY + '; получатель SSH: ' + DEPLOY_PEER + '.',
          'Копия app.conf: /srv/backups/. Содержимое release/: /srv/app/, без cache.tmp.',
          'Хосты и учётные данные существуют только в этой лаборатории.',
        ].join('\n') + '\n'),
        [DEPLOY_KEY]: file('Учебный маркер ключа SSH (не приватный ключ)\n', '0600'),
        [DEPLOY_ROOT]: dir('netops'), [DEPLOY_ROOT + '/static']: dir('netops'),
        [DEPLOY_ROOT + '/app.conf']: file('version=7b\nlisten=8080\n'),
        [DEPLOY_ROOT + '/nginx.conf']: file('proxy_pass http://127.0.0.1:8080;\n'),
        [DEPLOY_ROOT + '/static/index.html']: file('<!doctype html><title>NetOps Lab 7b</title>\n'),
        [DEPLOY_ROOT + '/cache.tmp']: file('local cache — do not publish\n'),
      },
      interfaces: [{
        name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true,
        mtu: 65536, ipv4: { address: '127.0.0.1', prefix: 8 },
      }],
      routes: [], services: [], logs: [], flags: { readFiles: [], successfulPings: [] },
      deploy: { remoteApp: { 'app.conf': 'version=old\n' }, remoteBackup: {} },
    };
  },
  goals: [
    { id: 'deploy-health', label: 'Подтверждено, что учебный API отвечает', check: (state) => Boolean(state.deploy?.healthSeen) },
    { id: 'deploy-backup', label: 'Одиночный конфиг сохранён в каталоге резервных копий', check: deployBackupReady },
    { id: 'deploy-sync', label: 'Файлы релиза доставлены без временного кэша', check: deploySyncReady },
    { id: 'deploy-apply', label: 'Готовый релиз применён авторизованным запросом', check: deployApplied },
  ],
};
