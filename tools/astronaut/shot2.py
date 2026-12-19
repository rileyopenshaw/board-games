import asyncio, base64
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':512,'height':512})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8790/scene.html'); await pg.wait_for_function('window.ready', timeout=20000)
        for name, el, az, d in [('f', 58, 14, 7.2), ('z', 20, 25, 6.0), ('y', 30, -60, 6.0)]:
            u = await pg.evaluate(f'window.render({el},{az},{d})')
            open(f'{name}.png','wb').write(base64.b64decode(u.split(',')[1]))
        print(errs[:3]); await b.close()
asyncio.run(main())
