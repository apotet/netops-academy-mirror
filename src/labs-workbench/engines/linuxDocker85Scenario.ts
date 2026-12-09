import type { LinuxScenarioSpec } from './linuxEngine';
import { docker85Ready, initialDocker85 } from './linuxDocker85';

export const LINUX_DOCKER85_SCENARIO: LinuxScenarioSpec = {
  id: 'linux-docker-api-recovery',
  code: '8.5',
  aliases: ['8.5','docker-api-recovery'],
  revision: 1,
  title: 'Docker: восстановление контейнерного сервиса',
  subtitle: 'dock-01 · Docker · порты, переменные и тома',
  trackId: 'track-8-automation',
  difficulty: 3,
  brief: 'Найдите причину падения API, удалите старый контейнер, поднимите исправленный в фоне и подтвердите его работу.',
  description: 'Восстановите api-svc из образа netops/api:1.2. Сервис должен работать в режиме prod, отвечать на 127.0.0.1:8080/health и хранить данные в существующем томе api-data, подключённом к /data. Сначала разберите журнал остановленного контейнера.',
  hint: 'У остановленного экземпляра проверьте журнал и параметры запуска. После удаления экземпляра именованный том останется доступен. Проверьте список запущенных контейнеров и HTTP-ответ.',
  compatNote: 'Docker и HTTP моделируются локально, реальные образы не запускаются.',
  suggestedCommands: [],
  reviewRequiresAllGoals: true,
  showDetailsInDrill: true,
  referenceSolution: [
    'docker ps -a',
    'docker logs api-svc',
    'docker rm api-svc',
    'docker run -d --name api-svc -p 8080:8080 -e APP_MODE=prod -v api-data:/data netops/api:1.2',
    'docker ps',
    'curl -s http://127.0.0.1:8080/health',
  ],
  initialState: () => ({
    hostname:'dock-01', user:'netops', groups:['netops'], cwd:'/home/netops',
    vfs:{
      '/':{kind:'dir',owner:'root',group:'root',mode:'0755'},
      '/home':{kind:'dir',owner:'root',group:'root',mode:'0755'},
      '/home/netops':{kind:'dir',owner:'netops',group:'netops',mode:'0755'},
    },
    interfaces:[{name:'lo',mac:'00:00:00:00:00:00',adminUp:true,carrierUp:true,mtu:65536,ipv4:{address:'127.0.0.1',prefix:8}}],
    routes:[],services:[],logs:[],flags:{readFiles:[],successfulPings:[]},
    docker85:initialDocker85(),
  }),
  goals:[
    {id:'docker85-diagnose',label:'Проверен список всех контейнеров и прочитан журнал сбоя',check:s=>Boolean(s.docker85?.sawInitialStatus && s.docker85.sawInitialLogs)},
    {id:'docker85-remove',label:'Удалён исходный сломанный экземпляр',check:s=>Boolean(s.docker85?.removedInitial)},
    {id:'docker85-recreate',label:'Исправный сервис запущен в фоне с нужным томом',check:s=>Boolean(docker85Ready(s.docker85))},
    {id:'docker85-verify',label:'Подтверждены запущенный контейнер и ответ API',check:s=>{
      const id=docker85Ready(s.docker85)?.id;
      return id !== undefined && s.docker85?.psVerified === id && s.docker85.healthVerified === id;
    }},
  ],
};
