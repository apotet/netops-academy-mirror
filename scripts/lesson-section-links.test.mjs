import assert from 'node:assert/strict';
import { bundleEntry } from './load-bank.mjs';

const { ALL_QUESTIONS, getLesson, getLessonForQuestion, LESSONS,
  QUESTION_SECTION_LINKS, getLessonBlocksWithSections, getLessonSectionForQuestion } =
  await bundleEntry('scripts/lesson-section-links-entry.ts', 'lesson-section-links.mjs');

assert.equal(ALL_QUESTIONS.length, 862, 'existing question bank is unchanged');
assert.equal(QUESTION_SECTION_LINKS.length, 18, 'three initial spotlights plus fifteen L2 section spotlights');
const expectedTexts = {
  'photo-otdr-end': 'Что обычно означает резкий спад трассы с переходом в шум в конце линии на рефлектограмме?',
  'gen-osi-a-19': 'Перед подключением к files.example.test программа сформировала сообщение службе имён с этим именем и типом A. В ответ пришёл код NXDOMAIN, после чего попытка подключения по полученному адресу не началась. Какая функция сформировала запрос и определила смысл такого ответа?',
  'tcp-06': 'Какие поля обычно остаются сквозными от клиента до сервера без NAT и прокси? Выберите все подходящие.',
  "l1v2-a-pairs": "Какое свойство видимой конструкции помогает уменьшать наводки на медную Ethernet-линию?",
  "l1v2-c-splitter-role": "Зачем между розеткой и точкой доступа здесь установлен небольшой промежуточный блок с отдельными выходами?",
  "l1v2-b-screen-xy": "Зачем на таком экране показаны два вида X и Y?",
  "photo-otdr-slope": "Как на рефлектограмме выглядят обычные потери в самом волокне между событиями?",
  "gen-diag-6": "У двух устройств в одной подсети одинаковый IPv4-адрес. Какой симптом вероятен?",
  "l3-d07": "Proxy ARP на шлюзе может маскировать…",
  "k-05": "В одном учебнике TCP/IP описан четырьмя уровнями, в другом — пятью. Как в этих представлениях распределяются формирование Ethernet-кадра и передача его битов сигналами?",
  "tr-02": "ПК пингует 127.0.0.1, но не пингует свой шлюз. Что уже подтверждено?",
  "ts-x10": "После внедрения ACL «пропал» один сервис, ping проходит. Куда смотреть?",
  "l57-x19": "Пользователь работает с одним почтовым ящиком на ноутбуке и телефоне. На ноутбуке он переместил письмо из Inbox в Projects и отметил прочитанным; после обновления телефон должен увидеть ту же папку и состояние письма. Какая схема непосредственно поддерживает это требование средствами почтового доступа?",
  "gen-port-11": "В ответе NTP-сервера указаны Stratum=2 и Leap Indicator=3. Временные метки заполнены, пакет дошёл без потерь. Как клиент должен оценить этот ответ при выборе источника времени?",
  "k-01": "Две команды независимо разрабатывают клиент и сервер. Соединение уже доставляет байты без ошибок. Что им нужно согласовать, чтобы сервер мог разобрать запрос и отправить допустимый ответ?",
  "l57-x05": "Браузер установил HTTPS-соединение и успешно проверил цепочку сертификата, срок и имя сервера. Затем пользователь передаёт личные данные. Какую границу защиты обеспечивает TLS в этом случае?",
  "l57-x06": "Клиент и сервер обмениваются HTTP/2 через TLS поверх TCP. Наблюдатель записывает пакеты между ними, но не имеет ключей сессии и не выполняет расшифрование. Что он может увидеть в этом потоке после рукопожатия?",
  "gap-pack3-12": "При поиске A для app.example.test резолвер получил app.example.test CNAME edge.example.test, а затем edge.example.test CNAME app.example.test. Адресной записи нет; обнаружен возврат к уже посещённому имени. Как завершить эту попытку разрешения?",
  "ts-linux01": "ip addr add сработал, после перезагрузки адрес пропал. Почему?",
};
const expected = [
  ['photo-otdr-end', 'l1-otdr-trace-interpretation', 'otdr-end-of-fiber', 'шум'],
  ['gen-osi-a-19', 'l7-dns', 'dns-nxdomain-application', 'NXDOMAIN'],
  ['tcp-06', 'tcpip-model', 'tcpip-end-to-end-fields', 'MAC'],
  ['l1v2-a-pairs', 'l1-copper-cable', 'copper-pair-twist-crosstalk', 'скрут'],
  ['l1v2-c-splitter-role', 'l1-poe-screen-reading', 'poe-splitter-isolation', 'DC'],
  ['l1v2-b-screen-xy', 'l1-fiber-splicing', 'fiber-splicer-xy-axes', 'X и Y'],
  ['photo-otdr-slope', 'l1-otdr-trace-interpretation', 'otdr-fiber-attenuation-slope', 'наклон'],
  ['gen-diag-6', 'l3-arp', 'arp-duplicate-ipv4-conflict', 'ARP'],
  ['l3-d07', 'l3-arp', 'arp-proxy-arp-masking', 'Proxy ARP'],
  ['k-05', 'tcpip-model', 'tcpip-four-vs-five-link-layer', 'Link'],
  ['tr-02', 'ts-method', 'ts-loopback-vs-gateway', '127.0.0.1'],
  ['ts-x10', 'ts-method', 'ts-icmp-ok-acl-port-drop', 'ACL'],
  ['l57-x19', 'l4-service-ports', 'ports-imap-server-sync', 'IMAP'],
  ['gen-port-11', 'l7-services', 'ntp-leap-indicator-unsync', 'Leap Indicator'],
  ['k-01', 'osi-pdu', 'osi-app-protocol-contract', 'TCP'],
  ['l57-x05', 'tls-sni', 'tls-transit-boundary-and-metadata', 'TLS'],
  ['gap-pack3-12', 'l7-dns', 'dns-cname-loop-detection', 'CNAME'],
  ['ts-linux01', 'ts-cli-network-basics', 'linux-ephemeral-ip-persistence', 'ip addr add'],
];
for (const [questionId, lessonId, anchor, concept] of expected) {
  assert.ok(ALL_QUESTIONS.some(q => q.id === questionId), questionId + ': must be in the real bank');
  assert.equal(ALL_QUESTIONS.find(q => q.id === questionId)?.text, expectedTexts[questionId],
    questionId + ': original question wording is unchanged');
  const lesson = getLesson(lessonId);
  assert.ok(lesson?.professional?.blocks?.length, lessonId + ': two-mode lesson already exists');
  assert.equal(getLessonForQuestion(questionId)?.id, lessonId, questionId + ': correct resolved lesson');
  assert.equal(lesson.relatedQuestionIds.filter(id => id === questionId).length, 1, questionId + ': do not duplicate related ID');
  assert.equal(getLessonSectionForQuestion(lessonId, questionId), anchor, questionId + ': exact paragraph');
  assert.equal(getLessonSectionForQuestion('other-lesson', questionId), undefined, 'never target an unrelated lesson');
  const before = JSON.stringify(lesson);
  for (const mode of ['plain', 'professional']) {
    const blocks = getLessonBlocksWithSections(lesson, mode);
    const matching = blocks.filter(b => b.anchorId === anchor);
    assert.equal(matching.length, 1, questionId + ': one stable anchor in ' + mode);
    assert.ok(matching[0].heading.length >= 14 && matching[0].body.length >= 200, 'substantial section: ' + questionId + '/' + mode);
    assert.ok(matching[0].body.includes(concept), 'mechanism covered: ' + questionId + '/' + mode);
    const meta = QUESTION_SECTION_LINKS.find(row => row.anchorId === anchor);
    const intendedHeading = meta.afterHeading[mode];
    const originalBlocks = mode === 'professional' ? lesson.professional.blocks : lesson.blocks;
    assert.ok(originalBlocks.some(block => block.heading === intendedHeading),
      'expected exact source heading exists: ' + lessonId + '/' + mode);
    const beforeIndex = blocks.findIndex(block => block.heading === intendedHeading);
    assert.equal(blocks.findIndex(block => block.anchorId === anchor), beforeIndex + 1,
      'target paragraph must immediately follow reviewed heading: ' + questionId + '/' + mode);
  }
  assert.equal(JSON.stringify(lesson), before, 'original authored lesson must not be mutated');
}
const anchors = QUESTION_SECTION_LINKS.map(row => row.anchorId);
assert.equal(new Set(anchors).size, anchors.length, 'anchors are unique');
assert.equal(getLessonSectionForQuestion('l7-dns', 'nonexistent-id'), undefined, 'unknown question has no fake target');
assert.equal(getLessonSectionForQuestion('l7-dns', null), undefined);
for (const lesson of LESSONS) {
  if (!expected.some(([, lid]) => lid === lesson.id)) {
    assert.deepEqual(getLessonBlocksWithSections(lesson, 'plain'), lesson.blocks, 'unrelated lesson remains unchanged: ' + lesson.id);
  }
}
console.log('PASS: three real questions link to an exact paragraph in both modes; other lessons and bank unchanged');
