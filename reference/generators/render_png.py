import sys, re, asyncio
from playwright.async_api import async_playwright
async def main(paths):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for path in paths:
            s = open(path).read()
            body = s.split('<x-dc>')[1].split('</x-dc>')[0]
            hm = re.search(r'<helmet>(.*?)</helmet>', body, flags=re.S)
            styles = ''.join(re.findall(r'<style>.*?</style>', hm.group(1), flags=re.S)) if hm else ''
            body = re.sub(r'<helmet>.*?</helmet>', '', body, flags=re.S)
            m = re.search(r'"\$preview":\{"width":(\d+),"height":(\d+)\}', s)
            w, h = int(m.group(1)), int(m.group(2))
            html = f"<!doctype html><html><head><meta charset='utf-8'><style>body{{margin:0;background:#111}}</style>{styles}</head><body>{body}</body></html>"
            pg = await b.new_page(viewport={'width': w, 'height': h})
            await pg.set_content(html)
            await pg.wait_for_timeout(300)
            out = '/home/claude/work/preview/' + path.split('/')[-1].replace('.dc.html', '.png')
            await pg.screenshot(path=out)
            print(out)
        await b.close()
asyncio.run(main(sys.argv[1:]))
