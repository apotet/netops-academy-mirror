# Аудит учебного уровня «Углублённый» (L2 — 160 вопросов)

Отчёт сгенерирован автоматически по живым runtime-резолверам (`ALL_QUESTIONS`, `QUESTION_LEARNING_LEVELS`, `getQuestionDeepDive`, `getLessonForQuestion`, `getLessonSectionForQuestion`).

## Сводка

- **Всего вопросов уровня «Углублённый» (`learningLevel === 2`):** 160 / 160
- **Банк вопросов (`src/data/questions.json`):** не изменён, ключи/ответы/индексы/сложность сохранены (`bankSHA256` и `auditProjectionSHA256` совпадают с baseline).
- **Особые случаи (`tr-03`, `tr-10`, `tcpip-ntp01`):**
  - `tr-03`, `tr-10`: исходные варианты ответов из `main` сохранены без изменений; индивидуальные plain/pro-разборы приведены в соответствие с исходными дистракторами.
  - `tcpip-ntp01`: связан с существующим двустильным уроком `l7-monitoring-snmp-syslog`.
- **Покрытие разборов (plain + pro + trap + brief):** 160 / 160
- **Индивидуальные практические советы (`practicalTip`, без шаблонных fallback):** 160 / 160 (76 добавлены в `IN_DEPTH_L2_PRACTICAL_TIPS`)
- **Двустильные уроки (`plain` + `professional.blocks >= 2`, обратная связь `relatedQuestionIds`):** 160 / 160
  - Привязано к существующим урокам: `IN_DEPTH_L2_EXISTING_LESSON_LINKS` (36 уроков, 76 ID)
  - Добавлено 8 новых двустильных уроков (`IN_DEPTH_L2_LESSONS`): `l1-repeater-regeneration`, `l2-mrp-ring-redundancy`, `l2-etherchannel-lacp`, `l3-pmtud-ttl-ecmp`, `l4-udp-datagram-checksum`, `l7-http-methods-transport`, `l7-edns-dnssec`, `l7-ptp-time-sync`
  - Точечные секции-якоря (`lessonSectionLinks`): 15 новых записей (16 ID уровня L2, всего 18 секций в банке)

## Поимённая таблица (160 / 160)

| № | ID | Раздел · Тема | Сложность | Точный правильный ответ | Урок (plain+pro) | Якорь/секция | Практика | Статус |
|---|---|---|---|---|---|---|---|---|
| 1 | `l1-02` | l1-l2 · L1 · Физический | beginner | Медиаконвертер с трактом PHY-to-PHY в режиме повторителя | `l1-repeater-regeneration` (новый) | — | — | PASS |
| 2 | `l1-04` | l1-l2 · L1 · Оптика | advanced | Загрязнение торца соединителя после переподключения; Изгиб волокна с нарушением допустимого радиуса укладки | `l1-optical-testing-equipment` | — | — | PASS |
| 3 | `l2-04` | l1-l2 · L2 · Коммутация | applied | Отправит копии в передающие порты своей VLAN, кроме входного | `l2-ethernet` | — | — | PASS |
| 4 | `l2-12` | l1-l2 · L2 · Резервирование и агрегация | applied | MRP | `l2-mrp-ring-redundancy` (новый) | — | — | PASS |
| 5 | `l3-16` | l3 · L3 · Шлюз | applied | Для назначения вне своей подсети | `l3-route-selection` | — | — | PASS |
| 6 | `l4-03` | l4 · L4 · TCP | beginner | Соединение; поток байтов; повторы; срок доставки не задан | `l4-tcp` | — | — | PASS |
| 7 | `l4-04` | l4 · Диагностика · Практика | applied | UDP: приложение само обрабатывает потери без ожидания повтора | `l4-udp-datagram-checksum` (новый) | — | — | PASS |
| 8 | `l5-02` | l5-l7 · OSI · Функции уровней | applied | Синхронизация и восстановление диалога | `osi-session-presentation` | — | — | PASS |
| 9 | `l6-01` | l5-l7 · OSI · Функции уровней | beginner | Для передачи того же текста в согласованной кодировке символов | `osi-session-presentation` | — | — | PASS |
| 10 | `l7-01` | l5-l7 · L7 · Прикладной | beginner | Проверку актуальности сохранённой копии без повторной передачи её содержимого | `l7-http-methods-transport` (новый) | — | — | PASS |
| 11 | `l7-02` | l5-l7 · L7 · DHCP | beginner | Прекратить использовать прежний адрес и начать получение конфигурации с DHCPDISCOVER | `l7-dhcp` | — | — | PASS |
| 12 | `l7-03` | l5-l7 · L7 · DHCP | beginner | Отправить широковещательный DHCPREQUEST с идентификатором S1 и запрошенным адресом, затем ждать подтверждения | `l7-dhcp` | — | — | PASS |
| 13 | `l7-05` | l5-l7 · L7 · HTTP | beginner | Сервер не нашёл запрошенный ресурс либо не раскрывает его существование | `l7-http-status-basics` | — | — | PASS |
| 14 | `tcp-05` | tcpip · TCP/IP · Маршрут | applied | L2 Source/Destination MAC кадра | `tcpip-model` | — | — | PASS |
| 15 | `tcp-06` | tcpip · TCP/IP · Маршрут | applied | Source IP; Destination IP; Destination TCP/UDP port | `tcpip-model` | `#tcpip-end-to-end-fields` | — | PASS |
| 16 | `tcp-10` | tcpip · TCP/IP · Фрагментация | applied | Фрагментация либо drop с учётом DF | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 17 | `tr-01` | troubleshooting · Диагностика · Подход | applied | Маршрут до сервера, фильтрацию и TCP-порт: ping шлюза проверил локальный путь | `ts-method` | — | — | PASS |
| 18 | `tr-02` | troubleshooting · Диагностика · IPv4 | applied | Локальный TCP/IP-стек | `ts-method` | `#ts-loopback-vs-gateway` | — | PASS |
| 19 | `tr-03` | troubleshooting · Диагностика · Практика | applied | Ответ DNS-сервера для этого имени | `l7-dns` | — | — | PASS |
| 20 | `tr-05` | troubleshooting · Диагностика · Практика | applied | VLAN порта и ARP-запись узла | `l3-arp` | — | — | PASS |
| 21 | `tr-08` | troubleshooting · Диагностика · TCP | advanced | Потерю сегментов или ACK на пути | `l4-tcp-loss` | — | — | PASS |
| 22 | `tr-09` | troubleshooting · Диагностика · Duplex | advanced | Late collisions на half-duplex стороне; CRC/FCS-ошибки на full-duplex стороне; Нормальный ping, но низкая скорость при нагрузке | `l2-ethernet` | — | — | PASS |
| 23 | `tr-10` | troubleshooting · Диагностика · Маршрут | applied | Шлюз и маршруты | `l3-route-selection` | — | — | PASS |
| 24 | `tr-11` | troubleshooting · Диагностика · MRP | applied | Разрыв участка кольца | `l2-mrp-ring-redundancy` (новый) | — | — | PASS |
| 25 | `tr-12` | troubleshooting · Диагностика · Ошибки порта | applied | Повреждение кадров на линке | `l2-ethernet` | — | — | PASS |
| 26 | `gen-transport-1` | l4 · L4 · TCP/UDP | beginner | HTTP/2 использует TCP 443 с TLS, HTTP/3 — QUIC поверх UDP 443 | `l4-service-ports` | — | — | PASS |
| 27 | `gen-transport-5` | l4 · L4 · TCP/UDP | beginner | A открывает TCP-соединение к B на 25 и начинает SMTP-диалог доставки | `l4-service-ports` | — | — | PASS |
| 28 | `gen-transport-7` | l4 · L4 · TCP/UDP | beginner | DHCPDISCOVER с 0.0.0.0 на 255.255.255.255, чтобы найти серверы до настройки собственного адреса | `l7-dhcp` | — | — | PASS |
| 29 | `gen-port-11` | l5-l7 · Порты и протоколы | beginner | Не использовать ответ как пригодный образец синхронизированного времени: Leap Indicator=3 сообщает состояние несинхронизированных часов | `l7-services` | `#ntp-leap-indicator-unsync` | — | PASS |
| 30 | `gen-port-14` | l5-l7 · Порты и протоколы | beginner | InformRequest повторяется согласно настроенной политике ожидания Response; SNMPv2-Trap сам по себе такого подтверждения не ожидает | `l7-monitoring-snmp-syslog` | — | — | PASS |
| 31 | `gen-transport-14` | l4 · L4 · TCP/UDP | beginner | От устройства к системе мониторинга на 162 | `l7-monitoring-snmp-syslog` | — | — | PASS |
| 32 | `gen-transport-16` | l4 · L4 · TCP/UDP | beginner | Сеанс использует TCP; дополнительный UDP применяется только после успешного согласования и установления UDP-транспорта | `l4-directory-remote-industrial-ports` | — | — | PASS |
| 33 | `gen-transport-17` | l4 · L4 · TCP/UDP | beginner | TCP к серверу 502, с заголовком MBAP перед Modbus PDU | `l4-directory-remote-industrial-ports` | — | — | PASS |
| 34 | `gen-osi-a-2` | l1-l2 · OSI · Уровни модели | beginner | Регенерация с восстановлением уровней и тактирования | `l1-repeater-regeneration` (новый) | — | — | PASS |
| 35 | `gen-osi-a-18` | l5-l7 · OSI · Уровни модели | beginner | Интерпретацию прикладной операции и формирование содержательного ответа | `osi-pdu` | — | — | PASS |
| 36 | `gen-osi-a-19` | l5-l7 · OSI · Уровни модели | beginner | Прикладное разрешение имени: запрос адресной записи и обработка результата поиска | `l7-dns` | `#dns-nxdomain-application` | — | PASS |
| 37 | `gen-diag-0` | troubleshooting · Диагностика · Практика | applied | VLAN порта и приходят ли кадры от устройства | `l2-ethernet` | — | — | PASS |
| 38 | `gen-diag-2` | troubleshooting · Диагностика · Практика | applied | Маршрут, фильтры и порт сервиса | `ts-method` | — | — | PASS |
| 39 | `gen-diag-5` | troubleshooting · Диагностика · Практика | applied | Менеджер открыл заблокированный порт, трафик пошёл в обход | `l2-mrp-ring-redundancy` (новый) | — | — | PASS |
| 40 | `gen-diag-6` | troubleshooting · Диагностика · Практика | applied | Предупреждение о конфликте и смена MAC в ARP-записи | `l3-arp` | `#arp-duplicate-ipv4-conflict` | — | PASS |
| 41 | `gen-diag-7` | troubleshooting · Диагностика · Практика | applied | DHCP-ответ не получен, сработал APIPA | `l7-dhcp` | — | — | PASS |
| 42 | `gen-diag-9` | troubleshooting · Диагностика · Практика | applied | Сохранено соответствие IP–MAC для шлюза | `l3-arp` | — | — | PASS |
| 43 | `gen-diag-10` | troubleshooting · Диагностика · Практика | applied | Он не пройдёт через этот trunk | `cli-trunk-vlan-diagnostics` | — | — | PASS |
| 44 | `gen-diag-13` | troubleshooting · Диагностика · Практика | applied | Записать время и симптомы, сопоставить с логами и счётчиками | `ts-method` | — | — | PASS |
| 45 | `k-01` | tcpip · OSI · Термины | beginner | Формат сообщений, значения полей и допустимую последовательность запросов и ответов | `osi-pdu` | `#osi-app-protocol-contract` | — | PASS |
| 46 | `k-02` | tcpip · OSI · Термины | beginner | TCP передаёт сегмент IP, а IP помещает его в полезную нагрузку своего пакета | `tcpip-encapsulation` | — | — | PASS |
| 47 | `k-03` | tcpip · OSI · Термины | beginner | Услуга TCP: нумерация байтов, подтверждения и повторная передача недостающих частей | `tcpip-end-to-end-principle` | — | — | PASS |
| 48 | `k-04` | tcpip · OSI · Термины | beginner | Согласования представления данных на уровне представления | `osi-pdu` | — | — | PASS |
| 49 | `k-05` | tcpip · OSI · Термины | beginner | В четырёхуровневой схеме обе задачи охватывает Link; в пятиуровневой их разделяют канальный и физический уровни | `tcpip-model` | `#tcpip-four-vs-five-link-layer` | — | PASS |
| 50 | `k-06` | tcpip · OSI · Термины | beginner | Добавляется служебная информация к данным вышестоящего уровня | `tcpip-encapsulation` | — | — | PASS |
| 51 | `k-07` | tcpip · OSI · Термины | beginner | Обработать Ethernet-обрамление → IPv4-заголовок → TCP-заголовок → передать данные приложению | `osi-pdu` | — | — | PASS |
| 52 | `new-tcpip-router` | tcpip · TCP/IP · Маршрутизатор | applied | L2-заголовок кадра | `tcpip-model` | — | — | PASS |
| 53 | `new-ts-photo-panel` | troubleshooting · Диагностика · Практика | applied | Патч-корды, адаптеры, торцы, TX/RX и уровень сигнала | `l1-optical-panel-photo` | — | — | PASS |
| 54 | `new-ts-vlan` | troubleshooting · Диагностика · Практика | applied | VLAN, назначенные access-портам | `l2-vlan` | — | — | PASS |
| 55 | `new-ts-duplex` | troubleshooting · Диагностика · Практика | applied | Speed/duplex обоих концов | `l2-ethernet` | — | — | PASS |
| 56 | `new-ts-dns` | troubleshooting · Диагностика · Практика | applied | Разрешение DNS-имени | `l7-dns` | — | — | PASS |
| 57 | `photo-formfactor-compat` | visual-l1 · L1 · Детальное фото | applied | Сверху XFP, снизу SFP+; одинаковое назначение на 10G не делает их механически взаимозаменяемыми | `l1-switch-panel-identification` | — | — | PASS |
| 58 | `photo-otdr-use` | visual-l1 · L1 · Детальное фото | applied | Выраженный отражающий пик, после которого кривая резко спадает и переходит в шумовую область | `l1-otdr-trace-interpretation` | — | — | PASS |
| 59 | `photo-txrx-link` | visual-l1 · L1 · Детальное фото | applied | TX первого модуля к RX второго, RX первого к TX второго | `l1-fiber-identification` | — | — | PASS |
| 60 | `photo-sfpplus-label` | visual-l1 · L1 · Детальное фото | applied | Предельная дальность на указанном в спецификации волокне | `l1-fiber-identification` | — | — | PASS |
| 61 | `photo-otdr-slope` | visual-l1 · L1 · Детальное фото | applied | Как плавный наклон линии вниз | `l1-otdr-trace-interpretation` | `#otdr-fiber-attenuation-slope` | — | PASS |
| 62 | `photo-otdr-end` | visual-l1 · L1 · Детальное фото | applied | Конец волокна или обрыв, за которым остаётся шум | `l1-otdr-trace-interpretation` | `#otdr-end-of-fiber` | — | PASS |
| 63 | `review-slaac-4` | l3 · IPv6 · Автонастройка | applied | Сформирует адрес из объявленного префикса и выбранного ОС идентификатора интерфейса | `l3-ipv6` | — | — | PASS |
| 64 | `review-igmp-9` | l1-l2 · Администрирование сети | applied | Membership Report для группы 239.1.1.10 | `l2-igmp-snooping` | — | — | PASS |
| 65 | `review-ptp-17` | l5-l7 · Сервисы · Время | beginner | B получает время от G на вышестоящем порту и формирует собственный PTP-обмен на нижестоящих портах, по которому синхронизируются C1 и C2 | `l7-ptp-time-sync` (новый) | — | — | PASS |
| 66 | `review-dot1x-20` | troubleshooting · Администрирование сети | applied | Состояние EAP/RADIUS | `l2-access-auth` | — | — | PASS |
| 67 | `review-qos-22` | troubleshooting · QoS · DSCP | applied | Классификация и очереди | `qos-basics` | — | — | PASS |
| 68 | `review-syslog-25` | troubleshooting · Диагностика · Syslog | applied | Синхронизацию и часовой пояс | `l7-monitoring-snmp-syslog` | — | — | PASS |
| 69 | `review-ospf-27` | l3 · Маршрутизация · OSPF | applied | Минимальную сумму cost | `l3-ospf` | — | — | PASS |
| 70 | `review-poe-30` | troubleshooting · Питание · PoE | applied | Класс и бюджет питания | `l1-copper-fault-poe` | — | — | PASS |
| 71 | `review-osi-34` | l5-l7 · OSI · Функции уровней | beginner | В приложении или его прикладном протоколе: хранить идентификатор диалога и подтверждённое состояние, проверять их при продолжении | `osi-pdu` | — | — | PASS |
| 72 | `l1v2-a-category-limit` | visual-l1 · L1 · Фото и практика | applied | Спецификации кабеля и всех компонентов сборки | `l1-copper-cable` | — | — | PASS |
| 73 | `l1v2-a-pairs` | visual-l1 · L1 · Фото и практика | applied | Скрутка двух проводников каждой пары | `l1-copper-cable` | `#copper-pair-twist-crosstalk` | — | PASS |
| 74 | `l1v2-a-jacket-limit` | visual-l1 · L1 · Фото и практика | applied | По маркировке материала оболочки и паспорту | `l1-copper-cable` | — | — | PASS |
| 75 | `l1v2-a-label-sftp` | visual-l1 · L1 · Фото и практика | applied | Общая плетёная оплётка и отдельная фольга вокруг пар | `l1-copper-cable` | — | — | PASS |
| 76 | `l1v2-a-solid-use` | visual-l1 · L1 · Фото и практика | applied | Неподвижная линия от панели до розетки | `l1-copper-cable` | — | — | PASS |
| 77 | `l1v2-a-strain-view` | visual-l1 · L1 · Фото и практика | applied | Оболочка не доходит до штатной зоны зажима | `l1-copper-termination-quality` | — | — | PASS |
| 78 | `l1v2-a-jacket-kink` | visual-l1 · L1 · Фото и практика | applied | Резкий перегиб с локальной деформацией оболочки | `l1-copper-cabinet-labeling` | — | — | PASS |
| 79 | `l1v2-b-screen-xy` | visual-l1 · L1 · Фото и практика | applied | Контролировать совмещение в двух плоскостях | `l1-fiber-splicing` | `#fiber-splicer-xy-axes` | — | PASS |
| 80 | `l1v2-b-transfer` | visual-l1 · L1 · Фото и практика | applied | Чтобы не нагружать ещё не защищённый стык | `l1-fiber-splicing` | — | — | PASS |
| 81 | `l1v2-b-bend-loss` | visual-l1 · L1 · Фото и практика | applied | Свечение заметно вдоль участков с тесными витками | `l1-optical-testing-equipment` | — | — | PASS |
| 82 | `l1v2-b-position-cause` | visual-l1 · L1 · Фото и практика | applied | Нужно уточнить причину проверкой посадки и чистоты | `l1-fiber-splicing` | — | — | PASS |
| 83 | `l1v2-c-bidi-wrong-pair` | visual-l1 · L1 · Фото и практика | applied | Оба TX будут 1490 нм, оба RX — 1550 нм | `l1-fiber-identification` | — | — | PASS |
| 84 | `l1v2-c-closure-service` | visual-l1 · L1 · Фото и практика | applied | У одного торца слева; проверить уплотнения вводов по инструкции муфты | `l1-optical-testing-equipment` | — | — | PASS |
| 85 | `l1v2-c-converter-polarity` | visual-l1 · L1 · Фото и практика | applied | TX→RX и RX→TX на противоположных устройствах | `l1-fiber-identification` | — | — | PASS |
| 86 | `l1v2-c-splitter-role` | visual-l1 · L1 · Фото и практика | applied | Выделить из входа PoE данные Ethernet и отдельное DC | `l1-poe-screen-reading` | `#poe-splitter-isolation` | — | PASS |
| 87 | `l1v2-c-industrial-fiber-ports` | visual-l1 · L1 · Фото и практика | applied | TX одного устройства к RX другого, и наоборот | `l1-fiber-identification` | — | — | PASS |
| 88 | `gap-pack2-05` | tcpip · TCP/IP · Инкапсуляция | applied | Проверки могут пройти; неизменность содержимого IPv4 ими не подтверждена | `tcpip-encapsulation` | — | — | PASS |
| 89 | `gap-pack2-10` | tcpip · TCP/IP · Канальный | applied | Передать IPv4-пакет в PPP-кадре по установленному соединению | `tcpip-encapsulation` | — | — | PASS |
| 90 | `gap-pack2-11` | l5-l7 · L7 · DNS | applied | Имя существует, но AAAA для него не найдена; адрес A остаётся отдельным результатом | `l7-dns-dhcp` | — | — | PASS |
| 91 | `gap-pack2-16` | l5-l7 · L7 · NTP | applied | Увеличить интервал опроса и не использовать ответ как измерение времени | `l7-services` | — | — | PASS |
| 92 | `gap-pack2-21` | l4 · L4 · TCP | applied | Использовать persist-механизм с пробами окна и ждать ненулевого объявления | `tcp-window-retransmit` | — | — | PASS |
| 93 | `gap-pack2-27` | l4 · L4 · TCP/UDP | applied | Учесть полученную датаграмму с пустым телом и продолжить приём | `l4-udp-datagram-checksum` (новый) | — | — | PASS |
| 94 | `gap-pack3-08` | tcpip · TCP/IP · Контрольные суммы | applied | Отбросить: нулевое поле checksum не допускается в этом обмене | `l4-udp-datagram-checksum` (новый) | — | — | PASS |
| 95 | `gap-pack3-12` | l5-l7 · L7 · DNS | applied | Остановить обход и сообщить ошибку разрешения из-за цикла псевдонимов | `l7-dns` | `#dns-cname-loop-detection` | — | PASS |
| 96 | `gap-pack3-15` | l5-l7 · L7 · HTTP | applied | Считать тело отсутствующим; 5000 описывает размер содержимого соответствующего GET | `l7-http-methods-transport` (новый) | — | — | PASS |
| 97 | `stp-new-04` | l1-l2 · L2 · RSTP · Восстановление | advanced | Выберет P2 как Root Port и сможет быстро открыть его без ожидания старения BPDU на P1 | `l2-rstp-convergence` | — | — | PASS |
| 98 | `stp-new-09` | l1-l2 · L2 · UDLD · Однонаправленная линия | advanced | Отключения интерфейса в err-disabled механизмом UDLD | `l2-stp-protection` | — | — | PASS |
| 99 | `l2-sec-05` | l1-l2 · STP · EtherChannel | applied | Проверить агрегат как один логический STP-порт; пересылка по обоим bundled-участникам нормальна | `l2-stp-guard-design` | — | — | PASS |
| 100 | `l2-sec-08` | l1-l2 · MSTP · Граница региона | advanced | Разные MST-регионы из-за различной таблицы VLAN-to-MSTI | `l2-stp-guard-design` | — | — | PASS |
| 101 | `l2-sec-13` | l1-l2 · VLAN · Несовпадение native | advanced | В VLAN 20 по собственной native VLAN | `l2-vlan-security` | — | — | PASS |
| 102 | `l2-sec-18` | l1-l2 · Port Security · Подмена | advanced | Port Security по совпавшей привязке не отличает хосты; для проверки устройства нужна отдельная аутентификация, например 802.1X с сертификатным методом | `l2-vlan-security` | — | — | PASS |
| 103 | `l3-ospf-03` | l3 · OSPF · DR, BDR и Network LSA | applied | A создаёт Type-2 LSA; C имеет полные смежности с DR и BDR | `l3-ospf` | — | — | PASS |
| 104 | `l3-bgp-06` | l3 · BGP · AS_PATH и петли | applied | В AS_PATH присутствует собственный AS 65010, что срабатывает как проверка петли | `l3-bgp` | — | — | PASS |
| 105 | `l4-lb-01` | l4 · Load Balancing · Health Check | applied | К A и C: B исключён, а судьба уже существующих соединений зависит от отдельной политики | `l4-lb` | — | — | PASS |
| 106 | `l4-new-05` | l4 · UDP · Checksum | intermediate | IPv4 допускает отсутствие UDP checksum; обычный IPv6-получатель должен отбросить пакет с нулём | `l4-udp-datagram-checksum` (новый) | — | — | PASS |
| 107 | `l4-new-07` | l4 · TCP · Half-close | intermediate | B может передать ответ A: FIN завершил только направление A→B | `tcp-window-retransmit` | — | — | PASS |
| 108 | `l7-new-02` | l5-l7 · DNS · EDNS | intermediate | EDNS позволяет такой UDP-ответ в объявленном размере, но сам не гарантирует отсутствие потерь или IP-фрагментации на любом пути | `l7-edns-dnssec` (новый) | — | — | PASS |
| 109 | `l7-new-03` | l5-l7 · DNS · DNSSEC basics | intermediate | Как bogus: доверенный ключ не делает подпись изменённого RRset действительной | `l7-edns-dnssec` (новый) | — | — | PASS |
| 110 | `l7-new-04` | l5-l7 · HTTP · Keep-alive | intermediate | Можно использовать тот же TCP для следующего запроса: HTTP/1.1 обычно использует persistent connections | `l7-http-methods-transport` (новый) | — | — | PASS |
| 111 | `tcpip-x14` | tcpip · TCP/IP · MTU | applied | Пакет отбрасывается, часто с ICMP Fragmentation Needed | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 112 | `tcpip-x21` | tcpip · TCP/IP · Мультиплексирование | beginner | Разные порты (80/443 и 22) | `l4-service-ports` | — | — | PASS |
| 113 | `tcpip-x26` | tcpip · TCP/IP · Hop-by-hop | applied | TTL (уменьшается) и часто L2-инкапсуляция | `tcpip-model` | — | — | PASS |
| 114 | `l57-x04` | l5-l7 · L7 · HTTP | applied | Целевое состояние настроек после двух одинаковых запросов должно быть тем же, что после одного; ответы не обязаны совпасть | `l7-http-methods-transport` (новый) | — | — | PASS |
| 115 | `l57-x05` | l5-l7 · L7 · TLS | beginner | TLS защищает конфиденциальность и целостность обмена с проверенным сервером, но не определяет дальнейшее хранение и использование данных самим сервером | `tls-sni` | `#tls-transit-boundary-and-metadata` | — | PASS |
| 116 | `l57-x06` | l5-l7 · L7 · TLS | beginner | HTTP-заголовки и тело защищены, а IP-адреса, TCP-порты, размеры пакетов и время их передачи остаются наблюдаемыми | `tls-sni` | `#tls-transit-boundary-and-metadata` | — | PASS |
| 117 | `l57-x19` | l5-l7 · L7 · Почта | applied | IMAP на обоих клиентах: папки и соответствующие флаги хранятся на сервере и перечитываются клиентами | `l4-service-ports` | `#ports-imap-server-sync` | — | PASS |
| 118 | `ts-x01` | troubleshooting · Диагностика · Методика | applied | Кабель, SFP, admin/oper status порта (L1/L2) | `ts-method` | — | — | PASS |
| 119 | `ts-x02` | troubleshooting · Диагностика · Ping | applied | Маршрут по умолчанию и NAT/firewall на границе | `ts-method` | — | — | PASS |
| 120 | `ts-x03` | troubleshooting · Диагностика · DNS | applied | Проблема DNS (резолв) | `ts-method` | — | — | PASS |
| 121 | `ts-x06` | troubleshooting · Диагностика · Duplex | applied | Ошибки, коллизии, деградацию скорости | `l2-ethernet` | — | — | PASS |
| 122 | `ts-x07` | troubleshooting · Диагностика · VLAN | applied | Одинаковый access VLAN / native и отсутствие блокировки | `l2-vlan` | — | — | PASS |
| 123 | `ts-x08` | troubleshooting · Диагностика · Traceroute | applied | Нет: ICMP/UDP может фильтроваться, путь при этом есть | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 124 | `ts-x09` | troubleshooting · Диагностика · ARP | applied | Шлюз не отвечает в этом L2-сегменте (не тот VLAN/кабель/IP) | `l3-arp` | — | — | PASS |
| 125 | `ts-x10` | troubleshooting · Диагностика · ACL | applied | Правила ACL по портам/протоколу этого сервиса | `ts-method` | `#ts-icmp-ok-acl-port-drop` | — | PASS |
| 126 | `l12-x02` | l1-l2 · L2 · STP | applied | Discarding: BPDU обрабатываются, MAC не обучаются, данные не пересылаются | `l2-stp` | — | — | PASS |
| 127 | `l12-x03` | l1-l2 · L2 · EtherChannel | beginner | S1 passive; S2 passive | `l2-etherchannel-lacp` (новый) | — | — | PASS |
| 128 | `l4-x03` | l4 · L4 · UDP | applied | Важны низкая задержка и простота (DNS, RTP, игры) | `l4-udp-datagram-checksum` (новый) | — | — | PASS |
| 129 | `l4-x04` | l4 · L4 · TCP | applied | Сколько данных можно отправить без ACK (throughput на длинных RTT) | `tcp-window-retransmit` | — | — | PASS |
| 130 | `l12-d05` | l1-l2 · L2 · Storm | advanced | Копии будут циркулировать по связям и увеличивать нагрузку | `l2-stp` | — | — | PASS |
| 131 | `l3-d04` | l3 · L3 · TTL | applied | Пакет не форвардится; часто ICMP Time Exceeded источнику | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 132 | `l3-d07` | l3 · L3 · ARP | advanced | Неправильные маски/ожидание «плоской» сети у хостов | `l3-arp` | `#arp-proxy-arp-masking` | — | PASS |
| 133 | `l3-d08` | l3 · L3 · ECMP | advanced | Потоки (hash по адресам/портам), а не каждый пакет случайно на всех платформах | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 134 | `l4-d04` | l4 · L4 · UDP | applied | Повтор запроса по TCP после UDP-ответа с TC=1; полная передача зоны AXFR — по TCP | `l7-dns` | — | — | PASS |
| 135 | `l4-d06` | l4 · L4 · QoS | advanced | Потерям → ретрансмитам и падению throughput | `qos-basics` | — | — | PASS |
| 136 | `l57-d02` | l5-l7 · L7 · TLS | advanced | Сервер может отдать сертификат по умолчанию для этого IP; если имя в нём не совпадает с запрошенным доменом — клиент увидит ошибку проверки имени | `tls-sni` | — | — | PASS |
| 137 | `l57-d04` | l5-l7 · L7 · HTTP | advanced | Поздние байты потока 3 ждут устранения разрыва TCP, хотя относятся к другому потоку; ранее переданный кадр потока 5 остаётся доступным приложению | `l7-http-methods-transport` (новый) | — | — | PASS |
| 138 | `tcpip-d01` | tcpip · TCP/IP · Инкапсуляция | advanced | IP src/dst (обычно) · L2 MAC под следующий hop | `tcpip-encapsulation` | — | — | PASS |
| 139 | `tcpip-d02` | tcpip · TCP/IP · PMTUD | advanced | Фильтрацией ICMP Fragmentation Needed при DF=1 | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 140 | `tcpip-d04` | tcpip · TCP/IP · Middleboxes | advanced | Не видит полный bidirectional state на одном box | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 141 | `ts-d02` | troubleshooting · Диагностика · Сценарий | advanced | Фактический access VLAN / SVI / inter-VLAN ACL и одинаковость L2-домена | `l2-svi` | — | — | PASS |
| 142 | `ts-d03` | troubleshooting · Диагностика · Сценарий | advanced | Фильтрация ICMP/UDP traceroute при живом data path | `l3-pmtud-ttl-ecmp` (новый) | — | — | PASS |
| 143 | `ts-d05` | troubleshooting · Диагностика · Сценарий | advanced | Асимметричная маршрутизация: ответный/входящий path не совпадает с ожиданием uRPF | `ts-method` | — | — | PASS |
| 144 | `l12-ds04` | l1-l2 · L2 · DHCP Snooping | advanced | Порт перейдёт в err-disabled с остановкой обычного трафика | `l2-access-guard` | — | — | PASS |
| 145 | `l3-vrrp02` | l3 · L3 · VRRP | applied | Маршрутизатор с более высоким Priority | `l3-vrrp` | — | — | PASS |
| 146 | `l3-vrrp04` | l3 · L3 · VRRP | applied | Позволяет маршрутизатору с большим приоритетом снова стать Master | `l3-vrrp` | — | — | PASS |
| 147 | `l12-copp01` | troubleshooting · Диагностика · CoPP | advanced | CoPP / защиту control plane | `ts-copp-storm` | — | — | PASS |
| 148 | `l12-storm01` | troubleshooting · Диагностика · Storm Control | applied | Storm Control на broadcast/multicast/unknown unicast | `ts-copp-storm` | — | — | PASS |
| 149 | `ts-pfc01` | troubleshooting · Диагностика · PFC | advanced | Priority Flow Control и congestion spreading | `qos-basics` | — | — | PASS |
| 150 | `tcpip-ntp01` | tcpip · TCP/IP · NTP | applied | Иначе логи с разных устройств расходятся по времени | `l7-monitoring-snmp-syslog` | — | — | PASS |
| 151 | `ts-linux01` | troubleshooting · Диагностика · Linux | applied | Команда меняет только текущую конфигурацию ядра | `ts-cli-network-basics` | `#linux-ephemeral-ip-persistence` | — | PASS |
| 152 | `mon-snmp-01` | l5-l7 · L7 · SNMP | beginner | SNMPv3 с уровнем безопасности authPriv в модели USM | `l7-monitoring-snmp-syslog` | — | — | PASS |
| 153 | `mon-syslog-01` | l5-l7 · L7 · Syslog | beginner | Команда logging trap warnings отправляет только уровни от 0 до 4 включительно и отсекает уровень 5 (notifications) | `l7-monitoring-snmp-syslog` | — | — | PASS |
| 154 | `mon-syslog-05` | l5-l7 · L7 · Syslog Targets | beginner | Локальный буфер ОЗУ (logging buffered) заполнен, а вывод в SSH-сессию (logging monitor) требует команды terminal monitor | `l7-monitoring-snmp-syslog` | — | — | PASS |
| 155 | `mon-zabbix-01` | l5-l7 · L7 · Zabbix Items | beginner | Zabbix agent (active) | `ts-zabbix-monitoring` | — | — | PASS |
| 156 | `wifi-std-01` | l1-l2 · L1–L2 · Wi-Fi · Каналы 2,4 ГГц | beginner | Назначить неперекрывающиеся каналы 1, 6 и 11 при ширине 20 МГц | `l12-wifi-standards-roaming` | — | — | PASS |
| 157 | `wifi-std-04` | l1-l2 · L1–L2 · Wi-Fi 6 / 6E / 7 | beginner | Технология OFDMA делит канал на частотные блоки Resource Units (RU), а Wi-Fi 6E и 802.11be открывают чистый диапазон 6 ГГц | `l12-wifi-standards-roaming` | — | — | PASS |
| 158 | `wifi-roam-01` | l1-l2 · L1–L2 · Wi-Fi · Роуминг и Sticky | beginner | Решение принимает сам клиент (его Wi-Fi драйвер), а удержание дальней точки при наличии ближней называется Sticky client | `l12-wifi-standards-roaming` | — | — | PASS |
| 159 | `wifi-sec-01` | l5-l7 · L2–L7 · Wi-Fi · WPA2 vs WPA3 SAE | beginner | Заменяет PSK на обмен ключами SAE (Dragonfly) с Forward Secrecy: для каждой попытки пароля требуется живой интерактивный обмен с AP | `l2-wifi-security-diagnostics` | — | — | PASS |
| 160 | `wifi-sec-05` | l1-l2 · L2 · Wi-Fi · Иллюзия безопасности | beginner | Скрытый SSID виден в Probe-запросах клиентов (и при подключении), а разрешённый MAC открыто передаётся в заголовках 802.11 и легко подделывается (spoofing) | `l2-wifi-security-diagnostics` | — | — | PASS |
