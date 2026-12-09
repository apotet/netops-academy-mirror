import type { LinuxScenarioSpec, VfsNode } from './linuxEngine';
import {
  WEB101_APP_IP, WEB101_BAD_CONF, WEB101_CLIENT_IP, WEB101_CLIENT_SUBNET, WEB101_CONF, WEB101_EDGE_IP, WEB101_SPOOL,
  createWeb101State, web101BackendGoal, web101FirewallGoal, web101NginxGoal, web101VerifiedGoal,
} from './linuxCapstone101';

const folder = (owner = 'root'): VfsNode => ({kind:'dir',owner,group:owner,mode:'0755'});
const file = (content: string): VfsNode => ({kind:'file',owner:'root',group:'root',mode:'0644',content});
export const WEB101_CLIENT_CURL = 'ssh client-01 curl -i http://' + WEB101_EDGE_IP + '/health';

export const LINUX_CAPSTONE_101_SCENARIO: LinuxScenarioSpec = {
  id:'linux-capstone-web-blackout', code:'10.1', aliases:['10.1','web-blackout'], revision:1,
  trackId:'track-10-capstone', difficulty:3,
  title:'Итоговый инцидент: полный стек Linux',
  subtitle:'edge-01 · app-01 · client-01',
  brief:'Веб-сервис не отвечает клиенту. Восстановите весь путь до приложения. Паспорт изолированного стенда лежит в INCIDENT.md в домашнем каталоге.',
  description:'Клиент client-01 ('+WEB101_CLIENT_IP+') обращается к '+WEB101_EDGE_IP+' по HTTP. Nginx на edge-01 передаёт запросы webapp.service на app-01 ('+WEB101_APP_IP+', TCP 9000). Локальная консоль — edge-01; учебный SSH принимает команду для app-01 или client-01. Правило доступа должно остаться ограниченным подсетью '+WEB101_CLIENT_SUBNET+'. Финальная проверка выполняется именно с клиента по адресу /health.',
  hint:'Разделите инцидент на три точки: можно ли дойти до внешнего порта, правильно ли прокси выбирает адрес приложения и запустилось ли приложение. Не путайте свободные байты с возможностью создать новый файл. Прежде чем очищать каталог, убедитесь по паспорту, что файлы временные.',
  compatNote:'Это изолированная модель. Только в этом стенде файлы retry-*.tmp в указанном spool подтверждены как одноразовые; вывод и команды не взаимодействуют с реальной сетью.',
  reviewRequiresAllGoals:true, showDetailsInDrill:true, suggestedCommands:[],
  referenceSolution:[
    WEB101_CLIENT_CURL,
    'sudo ufw status verbose',
    'cat /etc/nginx/conf.d/web.conf',
    'ssh app-01 df -i',
    'ssh app-01 journalctl -u webapp.service',
    'ssh app-01 ls '+WEB101_SPOOL,
    'ssh app-01 rm '+WEB101_SPOOL+'/*.tmp',
    'ssh app-01 sudo systemctl restart webapp.service',
    "sudo sed -i 's/:9001;/:9000;/' "+WEB101_CONF,
    'sudo nginx -t',
    'sudo systemctl reload nginx',
    'sudo ufw allow from '+WEB101_CLIENT_SUBNET+' to any port 80 proto tcp',
    WEB101_CLIENT_CURL,
  ],
  initialState:()=>({
    hostname:'edge-01', user:'netops', groups:['netops','sudo'], cwd:'/home/netops',
    vfs:{
      '/':folder(), '/home':folder(), '/home/netops':folder('netops'),
      '/etc':folder(), '/etc/nginx':folder(), '/etc/nginx/conf.d':folder(),
      [WEB101_CONF]:file(WEB101_BAD_CONF),
      '/home/netops/INCIDENT.md':file([
        '# INC-101 · веб-сервис недоступен',
        'client-01 ('+WEB101_CLIENT_IP+') → HTTP '+WEB101_EDGE_IP+':80/health → edge-01 (Nginx) → app-01 ('+WEB101_APP_IP+':9000, webapp.service).',
        'Оператор находится на edge-01; приложение и клиент доступны виртуальной одноразовой SSH-командой.',
        'Публиковать TCP 80 можно только для '+WEB101_CLIENT_SUBNET+'. Не отключайте UFW и не открывайте доступ всему миру.',
        'Утверждённая очистка: только подтверждённые временные файлы retry-*.tmp в '+WEB101_SPOOL+'. Данные приложения не удалять.',
        'Файл Nginx: '+WEB101_CONF+'. Синтаксическая проверка и загрузка — разные действия.',
      ].join('\n')+'\n'),
    },
    interfaces:[
      {name:'lo',mac:'00:00:00:00:00:00',adminUp:true,carrierUp:true,mtu:65536,ipv4:{address:'127.0.0.1',prefix:8}},
      {name:'eth0',mac:'02:00:00:00:10:10',adminUp:true,carrierUp:true,mtu:1500,ipv4:{address:WEB101_EDGE_IP,prefix:24}},
      {name:'eth1',mac:'02:00:00:00:20:10',adminUp:true,carrierUp:true,mtu:1500,ipv4:{address:'10.20.20.10',prefix:24}},
    ],
    routes:[
      {destination:'10.20.10.0/24',dev:'eth0',scope:'link'},
      {destination:'10.20.20.0/24',dev:'eth1',scope:'link'},
    ],
    services:[], logs:[], flags:{readFiles:[],successfulPings:[]},
    capstone101:createWeb101State(),
  }),
  goals:[
    {id:'web101-firewall',label:'HTTP разрешён только из клиентской подсети, UFW активен',check:web101FirewallGoal},
    {id:'web101-upstream',label:'Правильный upstream проверен и загружен в работающий Nginx',check:web101NginxGoal},
    {id:'web101-backend',label:'Причина сбоя найдена; inode освобождены, сервис запущен',check:web101BackendGoal},
    {id:'web101-client',label:'Клиент получил успешный ответ от восстановленного стека',check:web101VerifiedGoal},
  ],
};
