import asyncio, base64
from playwright.async_api import async_playwright
from PIL import Image
import io
VIEWS = {'down': 0, 'right': -90, 'left': 90, 'up': 180, 'downright': -45, 'downleft': 45}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':512,'height':512})
        await pg.goto('http://localhost:8790/scene.html'); await pg.wait_for_function('window.ready', timeout=20000)
        sheet = Image.new('RGB', (512*3, 512*2), '#0b0f2c')
        for k, (name, az) in enumerate(VIEWS.items()):
            u = await pg.evaluate(f'window.render(58,{az},7.2)')
            im = Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGBA')
            sheet.paste(im, ((k % 3) * 512, (k // 3) * 512), im)
            c = im.crop(im.getbbox()); h = 200; w = round(c.size[0] * h / c.size[1])
            c.resize((w, h), Image.LANCZOS).save(f'/home/claude/board-games/site/icons/astronaut-{name}.webp', 'WEBP', quality=88, method=6)
        sheet.thumbnail((1536, 1024)); sheet.save('views.png')
        await b.close()
asyncio.run(main())
