import type { LinuxScenarioSpec, VfsNode } from './linuxEngine';
import { BROKEN_CI, CI_FILE, COMPOSE_FILE, COMPOSE_ROOT, READY_URL, composeCiPassed, composeConfigValid, composeReady, parseCompose } from './linuxCompose86';

export const BROKEN_COMPOSE = [
  'services:',
  '  web:',
  '    image: netops/web:2.4',
  '    ports: ["8080:8080"]',
  '    environment:',
  '      REDIS_HOST: localhost',
  '    networks: [web-net]',
  '  redis:',
  '    image: redis:7-alpine',
  '    networks: [app-net]',
  'networks:',
  '  web-net: {}',
  '  app-net: {}',
  '',
].join('\n');

export const FIXED_COMPOSE = BROKEN_COMPOSE
  .replace('REDIS_HOST: localhost', 'REDIS_HOST: redis')
  .replace('    networks: [web-net]', '    networks: [app-net]\n    depends_on: [redis]')
  .replace('  web-net: {}\n', '');

const DIR: VfsNode = { kind:'dir', owner:'netops', group:'netops', mode:'0755' };
const FILE = (content: string, mode = '0644'): VfsNode => ({ kind:'file', owner:'netops', group:'netops', mode, content });

export const LINUX_COMPOSE_86_SCENARIO: LinuxScenarioSpec = {
  id:'linux-compose-ci',
  code:'8.6',
  aliases:['8.6', 'compose-ci'],
  revision:1,
  trackId:'track-8-automation',
  title:'Стек Docker Compose: сеть, зависимости и CI',
  subtitle:'cicd-01 · Compose + smoke-проверка',
  difficulty:3,
  brief:'Веб-сервис перезапускается и не видит Redis. Найдите причину, примените исправление и подтвердите готовность локальной CI-проверкой.',
  description:'Файлы задания — docker-compose.yml и ci-check.sh. Сервис web должен обращаться к Redis по имени сервиса, оба контейнера должны быть в сети app-net. Настройте порядок запуска и сохраните HTTP-порт 8080. Готовность проверяется по адресу 127.0.0.1:8080/ready. Шаг CI должен проверять готовность и останавливать пайплайн при ошибке HTTP.',
  hint:'Исправление на диске само не меняет работающие контейнеры. Порядок запуска не гарантирует готовность; её доказывает ответ контрольного веб-адреса. Проверьте, действительно ли скрипт CI обращается к этому адресу.',
  compatNote:'Compose и локальная CI-проверка моделируются. Зависимость задаёт порядок запуска, не гарантирует готовность Redis.',
  suggestedCommands:[],
  reviewRequiresAllGoals:true,
  showDetailsInDrill:true,
  referenceSolution:[
    'docker compose ps',
    'docker compose logs web',
    'cat docker-compose.yml',
    'cat ci-check.sh',
    "printf '" + FIXED_COMPOSE.trimEnd().replace(/\n/g, '\\n') + "\\n' > docker-compose.yml",
    'docker compose config',
    'docker compose up -d',
    'docker compose ps',
    'curl -i ' + READY_URL,
    "sed -i 's/^# curl/curl/' ci-check.sh",
    './ci-check.sh',
  ],
  initialState:()=>({
    hostname:'cicd-01', user:'netops', groups:['netops'], cwd:COMPOSE_ROOT,
    vfs:{
      '/':{...DIR,owner:'root',group:'root'},
      '/home':{...DIR,owner:'root',group:'root'},
      '/home/netops':{...DIR}, [COMPOSE_ROOT]:{...DIR},
      [COMPOSE_FILE]:FILE(BROKEN_COMPOSE), [CI_FILE]:FILE(BROKEN_CI,'0755'),
    },
    interfaces:[{name:'lo',mac:'00:00:00:00:00:00',adminUp:true,carrierUp:true,mtu:65536,ipv4:{address:'127.0.0.1',prefix:8}}],
    routes:[], services:[], logs:[], flags:{readFiles:[],successfulPings:[]},
    compose86:{source:BROKEN_COMPOSE,loaded:parseCompose(BROKEN_COMPOSE)},
  }),
  goals:[
    {id:'compose86-diagnose',label:'Найдена причина перезапусков: статус, журнал и конфигурация прочитаны',check:s=>Boolean(s.compose86?.diagnosedPs && s.compose86.diagnosedLogs && s.flags.readFiles.includes(COMPOSE_FILE))},
    {id:'compose86-config',label:'Конфигурация исправлена и проверена',check:composeConfigValid},
    {id:'compose86-ready',label:'Исправленный стек запущен, оба сервиса и готовность проверены',check:composeReady},
    {id:'compose86-ci',label:'Локальная проверка CI выполнена успешно',check:composeCiPassed},
  ],
};
