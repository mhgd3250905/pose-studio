# §6 对比图（r3c15 | W-A | W-B wb3 三列，同机位）：python3 tools/fig.py → qa/fig/wb-compare-{wrist,pron,elbow-regular}.jpg（各 <200KB）
import json, os
from PIL import Image, ImageDraw, ImageFont
F = (os.environ['PS_SYSROOT']+'/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
fT, fS, fX = ImageFont.truetype(F, 24), ImageFont.truetype(F, 19), ImageFont.truetype(F, 16)
MS = [('r3c15', 'r3c15（现网）'), ('wa', 'W-A'), ('wb', 'W-B（wb3）')]
TJ = {m: json.load(open(f'qa/fig/tear-fig-{m}.json')) for m, _ in MS}
GEO = {'r3c15': '../wrist-wa/qa/out/geo-r3c15.json', 'wa': '../wrist-wa/qa/out/geo-wa.json', 'wb': 'qa/out/geo-wb3.json'}
G = {m: json.load(open(f)) for m, f in GEO.items()}
REG = {'r3c15': '../wrist-wa/qa/reg/r3c15', 'wa': '../wrist-wa/qa/reg/wa', 'wb': 'qa/reg/wb'}
VN = ['左前臂上方', '左前臂下方', '右前臂上方', '右前臂下方']
def raw(pid, v, m): im = Image.open(f'qa/fig/img/{pid}__v{v}__{m}.png').convert('RGB'); w, h = im.size; return im.crop((0, 0, w // 2, h))
def geo(pid, m, key):
    g = G[m].get('REST' if pid == 'REST-W' else pid, {}); return f"{g.get(key + 'LL', '?')}/{g.get(key + 'RL', '?')}"
def fig(out, title, rows, note, S=330):
    lab = 250; top = 92; H = top + len(rows) * (S + 8) + 16 + 24 * len(note)
    M = Image.new('RGB', (lab + S * 3 + 10, H), 'white'); d = ImageDraw.Draw(M); d.text((16, 12), title, font=fT, fill='black')
    for j, (_, cap) in enumerate(MS): d.text((lab + j * S + 10, top - 32), cap, font=fS, fill='#333')
    for i, row in enumerate(rows):
        y = top + i * (S + 8); kind = row[0]
        if kind == 'reg':
            _, pid, cap = row
            for j, (m, _) in enumerate(MS): M.paste(Image.open(f'{REG[m]}/{pid}__{m}.png').convert('RGB').resize((S, S)), (lab + j * S, y))
        else:
            _, pid, v, cap, key = row
            for j, (m, _) in enumerate(MS):
                M.paste(raw(pid, v, m).resize((S, S)), (lab + j * S, y))
                t = TJ[m][pid][v]['tear']; lbl = f'撕裂 {t}' + (f' · {"腕" if key == "wrist" else "肘"}区相交 左/右 {geo(pid, m, key)}' if key else '')
                d.rectangle((lab + j * S + 4, y + S - 26, lab + j * S + 12 + int(d.textlength(lbl, font=fX)), y + S - 4), fill='white'); d.text((lab + j * S + 8, y + S - 26), lbl, font=fX, fill='#a0a')
        for k, line in enumerate(cap.split('\n')): d.text((12, y + S // 2 - 30 + 24 * k), line, font=fX, fill='black')
        d.line((lab, y + S + 3, lab + 3 * S, y + S + 3), fill='#ddd')
    for k, t in enumerate(note): d.text((16, top + len(rows) * (S + 8) + 8 + 24 * k), t, font=fX, fill='#222')
    q = 85
    while True:
        M.save(out, quality=q, optimize=True)
        if os.path.getsize(out) < 200 * 1024 or q <= 50: break
        q -= 5
    print(out, os.path.getsize(out), 'q', q, M.size)
fig('qa/fig/wb-compare-wrist.jpg', '手腕 W-B 对比 ①：最差腕姿势（出图机位 1.0 m，屏幕空间描边）', [
    ('img', 'W3-p90-f-80-d30', 0, 'W3-p90-f-80-d30\n旋前 +90 掌屈 80 偏 30\n左前臂上方', 'wrist'),
    ('img', 'W3-p90-f-80-d30', 1, 'W3-p90-f-80-d30\n左前臂下方', 'wrist'),
    ('img', 'W1-f-80-d30', 0, 'W1-f-80-d30\n掌屈 80 偏 30\n左前臂上方', 'wrist'),
    ('img', 'W1-f-80-d30', 1, 'W1-f-80-d30\n左前臂下方', 'wrist')],
    ['「腕区相交」= 几何扫描腕区局部相交三角形对数（左/右，越少越好）；「撕裂」= 该机位关注区内落在连续表面上的描边像素数。',
     '机位绑在前臂骨上，三版前臂朝向、手的位置相同。'])
fig('qa/fig/wb-compare-pron.jpg', '手腕 W-B 对比 ②：纯旋前旋后 ±90°（肘直、腕中立）', [
    ('img', 'W2-p90-f0', 0, 'W2-p90-f0\n旋前旋后 +90\n左前臂上方', 'wrist'),
    ('img', 'W2-p90-f0', 3, 'W2-p90-f0\n右前臂下方', 'wrist'),
    ('img', 'W2-p-90-f0', 0, 'W2-p-90-f0\n旋前旋后 −90\n左前臂上方', 'wrist'),
    ('img', 'W2-p-90-f0', 3, 'W2-p-90-f0\n右前臂下方', 'wrist')],
    ['W-A 纯旋前 ±90 腕口两层皮互穿 7–11 对（轴混用），W-B 轴分离后回到 0–1（= r3c15）；',
     'r3c15 前臂整根刚性转、肘下拧细，W-A/W-B 扭转沿链分摊。'])
fig('qa/fig/wb-compare-elbow-regular.jpg', '手腕 W-B 对比 ③：屈肘 135°+旋前旋后 −30°（残留项）与常规姿势', [
    ('img', 'W5-e135-p-30-f0', 0, 'W5-e135-p-30-f0\n屈肘 135 旋前旋后 −30\n左前臂上方', 'elbow'),
    ('img', 'W5-e135-p-30-f0', 1, 'W5-e135-p-30-f0\n左前臂下方', 'elbow'),
    ('img', 'REST-W', 0, '静止\n左前臂上方', 'wrist'),
    ('reg', 'fit-overhead', '常规 举手\n（页面出图机位）')],
    ['屈肘 135+旋前旋后 −30：肘区局部相交 W-A/W-B 都比 r3c15 多（左 91→120、右 50→105），未修，根治需上臂扭转辅助骨或肘窝修正形状。',
     '常规举手：r3c15 与 W-A 逐像素相同；W-B 只在两腕附近描边差 32 像素（描边粗细按腕口权重插值），顶点逐值相同。'])
