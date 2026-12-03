# Network CLI: Eltex MES, пилот 0

Вариант Eltex доступен в 1.1, 2.1 и 2.2. Это учебная модель ограниченного набора команд ветки 4.0.x, не эмуляция прошивки или подключённого оборудования. Симулятор Cisco и критерии зачёта остаются прежними; для Eltex состояние и квитанции отделены собственными ID сценариев.

- Учебные команды: `configure`, `vlan database`, `interface gigabitethernet 1/0/x`, `show interfaces switchport gigabitethernet 1/0/x`, `write [memory]` и `copy running-config startup-config`. Модель выдаёт запрос перезаписи с ответом по умолчанию N; Y записывает, N оставляет старую конфигурацию. Реальное поведение зависит от версии ПО и состояния файла.
- В 2.2 список содержит тегированные VLAN. Native VLAN не входит в критерий. В документированном CLI список изменяется через `add` и `remove`; форма Cisco без подкоманды не применяется. Отрицательный сценарий: явное удаление VLAN 10. У неподключённого порта `no shutdown` не поднимает физический линк.
- `node scripts/eltex-mes-pilot.test.mjs`: сохранение и отклонение записи; создание VLAN; предварительно заданный список; инварианты и негативные проверки.

Источники: [MES23xx/MES33xx 4.0.22, руководство](https://eltex.ru/storage/upload_center/files/35/MES_Series_user_manual_4.0.22_en.pdf), [Eltex: диагностика VLAN на порте](https://docs.eltex-co.ru/pages/viewpage.action?pageId=45462185), [Eltex: подтверждение записи startup-config](https://docs.eltex-co.ru/pages/viewpage.action?pageId=692227855).
