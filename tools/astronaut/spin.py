import asyncio, base64, io
from playwright.async_api import async_playwright
from PIL import Image
N = 24
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':512,'height':512})
        await pg.goto('http://localhost:8790/scene.html'); await pg.wait_for_function('window.ready', timeout=20000)
        frames = []
        for k in range(N):
            u = await pg.evaluate(f'window.render(22,{k * 360 / N},7.6)')
            frames.append(Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGBA'))
        await b.close()
    # one shared crop box so the figure doesn't jump between frames
    box = None
    for f in frames:
        bb = f.getbbox()
        box = bb if box is None else (min(box[0], bb[0]), min(box[1], bb[1]), max(box[2], bb[2]), max(box[3], bb[3]))
    w, h = box[2] - box[0], box[3] - box[1]
    H = 260; W = round(w * H / h)
    sheet = Image.new('RGBA', (W * N, H))
    for k, f in enumerate(frames):
        sheet.paste(f.crop(box).resize((W, H), Image.LANCZOS), (k * W, 0))
    sheet.save('/home/claude/board-games/site/icons/astronaut-spin.webp', 'WEBP', quality=82, method=6)
    print(W, H, N)
asyncio.run(main())
