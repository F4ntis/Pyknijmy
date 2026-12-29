"""Twarze mobów wycięte z tekstur gry (pakiet npm minecraft-assets), żeby nie zależeć od zewnętrznego serwera.
Użycie: npm pack minecraft-assets && tar xzf minecraft-assets-*.tgz && python3 build_minecraft_heads.py <katalog .../1.21.1/entity> <public/data/images/minecraft>"""
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
HUMAN = [(8, 8, 8, 8, 0, 0), (40, 8, 8, 8, 0, 0)]
BOX8 = [(8, 8, 8, 8, 0, 0)]
# nazwa: (tekstura, wycinki (x, y, szer, wys, poz_x, poz_y), nakładka z oczami)
FACES = {
    'MHF_Alex': ('player/wide/alex', HUMAN), 'MHF_Steve': ('player/wide/steve', HUMAN), 'MHF_Herobrine': ('player/wide/steve', HUMAN),
    'MHF_Creeper': ('creeper/creeper', BOX8), 'MHF_Enderman': ('enderman/enderman', BOX8, 'enderman/enderman_eyes'),
    'MHF_Zombie': ('zombie/zombie', BOX8), 'MHF_Skeleton': ('skeleton/skeleton', BOX8), 'MHF_WSkeleton': ('skeleton/wither_skeleton', BOX8),
    'MHF_Spider': ('spider/spider', [(40, 12, 8, 8, 0, 0)], 'spider_eyes'), 'MHF_CaveSpider': ('spider/cave_spider', [(40, 12, 8, 8, 0, 0)], 'spider_eyes'),
    'MHF_Blaze': ('blaze', BOX8), 'MHF_Ghast': ('ghast/ghast', [(16, 16, 16, 16, 0, 0)]),
    'MHF_Slime': ('slime/slime', [(8, 8, 8, 8, 0, 0), (34, 2, 2, 2, 1, 2), (34, 6, 2, 2, 5, 2), (33, 9, 1, 1, 4, 5)]),
    'MHF_LavaSlime': ('slime/magmacube', [(8, 8, 8, 8, 0, 0)]),
    'MHF_Pig': ('pig/pig', BOX8 + [(17, 17, 4, 3, 2, 4)]), 'MHF_PigZombie': ('piglin/zombified_piglin', [(8, 8, 10, 8, 0, 0)]),
    'MHF_Cow': ('cow/cow', [(6, 6, 8, 8, 0, 0)]), 'MHF_MushroomCow': ('cow/red_mooshroom', [(6, 6, 8, 8, 0, 0)]),
    'MHF_Sheep': ('sheep/sheep', [(8, 8, 6, 6, 0, 0)]), 'MHF_Chicken': ('chicken', [(3, 3, 4, 6, 0, 0), (16, 2, 4, 2, 0, 2), (16, 6, 2, 2, 1, 4)]),
    'MHF_Squid': ('squid/squid', [(12, 12, 12, 16, 0, 0)]), 'MHF_Ocelot': ('cat/ocelot', [(5, 5, 5, 4, 0, 0)]),
    'MHF_Villager': ('villager/villager', [(8, 8, 8, 10, 0, 0), (26, 2, 2, 4, 3, 7)]),
    'MHF_Golem': ('iron_golem/iron_golem', [(8, 8, 8, 10, 0, 0), (26, 2, 2, 4, 3, 7)]),
}
for name, (tex, parts, *eyes) in FACES.items():
    sheets = [Image.open(f'{src}/{t}.png').convert('RGBA') for t in [tex] + eyes]
    w = max(px + cw for _, _, cw, _, px, _ in parts)
    h = max(py + ch for _, _, _, ch, _, py in parts)
    face = Image.new('RGBA', (w, h))
    for x, y, cw, ch, px, py in parts:
        for sheet in sheets:
            face.alpha_composite(sheet.crop((x, y, x + cw, y + ch)), (px, py))
    if name == 'MHF_Herobrine':
        for ex in (1, 2, 5, 6):
            face.putpixel((ex, 4), (255, 255, 255, 255))
    if name == 'MHF_LavaSlime':
        for ex in (1, 2, 5, 6):
            face.putpixel((ex, 3), (255, 216, 0, 255))
            face.putpixel((ex, 4), (255, 106, 0, 255))
    scale = 128 // max(w, h)
    face.resize((w * scale, h * scale), Image.NEAREST).save(f'{out}/{name}.png', optimize=True)

sheet = Image.new('RGBA', (8 * 140, 3 * 140), 'white')
for i, name in enumerate(FACES):
    im = Image.open(f'{out}/{name}.png')
    sheet.alpha_composite(im, (i % 8 * 140 + 6, i // 8 * 140 + 6))
sheet.save('/tmp/mc_sheet.png')
