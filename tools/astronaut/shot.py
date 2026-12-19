import asyncio, base64, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':512,'height':512})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text))
        await pg.goto('http://localhost:8790/scene.html'); await pg.wait_for_function('window.ready', timeout=20000)
        for name, el, az in [('f', 58, 14)]:
            d = await pg.evaluate(f'window.render({el},{az})')
            open(f'{name}.png','wb').write(base64.b64decode(d.split(',')[1]))
        print(errs[:5]); await b.close()
asyncio.run(main())
