import os
from playwright.sync_api import sync_playwright, expect
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    for width,height in [(390,844),(1440,900)]:
        for theme in ['light','dark']:
            pg=b.new_page(viewport={'width':width,'height':height},color_scheme=theme)
            errors=[]
            pg.on('pageerror',lambda e:errors.append(str(e)))
            assert pg.goto(os.environ.get('PILOT_URL','http://127.0.0.1:8847/snmp-01/')).ok
            def button(name): return pg.get_by_role('button',name=name,exact=True)
            def score(n): expect(pg.locator('#score')).to_have_text(f'Цели: {n}/3')
            def poll(n):
                for _ in range(n): button('Следующий опрос · +60 с').click()
            assert pg.evaluate('document.documentElement.scrollWidth === innerWidth && scrollY === 0')
            score(0); poll(2)
            button('P1').click(); button('Счётчик растёт под нагрузкой').click(); score(0)
            button('P2').click(); button('Счётчик растёт под нагрузкой').click(); score(1)
            button('Отключить опрос').click(); poll(3); score(1)
            button('Включить опрос').click(); button('Подставить исправный патч-корд').click(); score(2)
            poll(2); score(2); poll(1); score(3)
            expect(pg.get_by_role('heading',name='Инцидент закрыт')).to_be_visible()
            assert pg.evaluate('document.documentElement.scrollWidth === innerWidth')
            button('Начать заново').click(); score(0)
            assert not errors,errors
            print(f'PASS {width}x{height} {theme}')
            pg.close()
