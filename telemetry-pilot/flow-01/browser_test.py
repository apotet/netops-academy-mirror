import os
from playwright.sync_api import sync_playwright, expect
base=os.environ.get('BASE','http://127.0.0.1:8847')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    for width,height in [(390,844),(1440,900)]:
        for theme in ['light','dark']:
            pg=b.new_page(viewport={'width':width,'height':height},color_scheme=theme)
            errors=[]
            pg.on('pageerror',lambda e:errors.append(str(e)))
            def button(text): return pg.get_by_role('button',name=text,exact=True)
            def score(n): expect(pg.locator('#score')).to_have_text(f'Цели: {n}/3')
            assert pg.goto(base+'/flow-01/').ok
            score(0); assert pg.evaluate('document.documentElement.scrollWidth === innerWidth && scrollY === 0')
            pg.get_by_label('Минутное окно').select_option('now')
            button('192.0.2.31').click(); score(0)
            pg.get_by_label('Интерфейс').select_option('WAN1')
            pg.get_by_label('Направление').select_option('out')
            expect(pg.locator('#data-note')).to_contain_text('96 Мбит/с')
            button('192.0.2.31').click(); score(1)
            button('Отключить весь исходящий трафик').click(); score(1)
            button('Перенести резервное копирование').click(); score(2)
            button('Остановить экспорт').click(); button('Следующая минута').click(); score(2)
            expect(pg.locator('#data-note')).to_contain_text('нет записей')
            button('Возобновить экспорт').click(); button('Следующая минута').click(); score(2)
            button('Следующая минута').click(); score(3)
            expect(pg.locator('#data-note')).to_contain_text('12 Мбит/с')
            assert pg.evaluate('document.documentElement.scrollWidth === innerWidth')
            button('Начать заново').click(); score(0)
            assert not errors,errors
            print(f'NetFlow PASS {width}x{height} {theme}')
            pg.close()
    pg=b.new_page(viewport={'width':390,'height':844})
    assert pg.goto(base+'/snmp-01/').ok
    def sn(text):return pg.get_by_role('button',name=text,exact=True)
    for _ in range(2):sn('Следующий опрос · +60 с').click()
    sn('P2').click();sn('Счётчик растёт под нагрузкой').click()
    sn('Подставить исправный патч-корд').click();sn('Сбросить счётчики').click()
    for _ in range(3):sn('Следующий опрос · +60 с').click()
    expect(pg.locator('#score')).to_have_text('Цели: 3/3')
    assert 'Старые ошибки в счётчике остались' not in pg.locator('#result').inner_text()
    print('SNMP PASS: reset after repair, three fresh polls, wording does not claim a residual count')
