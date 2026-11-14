#!/usr/bin/env python3
"""Dev only: before/after sheets for the stills.

  python3 tools/compare.py OUT.png LABEL_A A.png LABEL_B B.png [LABEL_C C.png ...] [--h 900]

Images are scaled to a common height and set side by side with a caption strip.
"""
import sys
from PIL import Image, ImageDraw, ImageFont


def font(size):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default()


def main():
    args = sys.argv[1:]
    h = 900
    if '--h' in args:
        i = args.index('--h'); h = int(args[i + 1]); del args[i:i + 2]
    out, rest = args[0], args[1:]
    pairs = [(rest[i], rest[i + 1]) for i in range(0, len(rest), 2)]
    ims = []
    for label, path in pairs:
        im = Image.open(path).convert('RGB')
        w = round(im.width * h / im.height)
        ims.append((label, im.resize((w, h), Image.LANCZOS)))
    gap, strip = 12, 44
    W = sum(im.width for _, im in ims) + gap * (len(ims) - 1)
    sheet = Image.new('RGB', (W, h + strip), (18, 18, 20))
    d = ImageDraw.Draw(sheet)
    f = font(22)
    x = 0
    for label, im in ims:
        sheet.paste(im, (x, strip))
        d.text((x + 12, 9), label, fill=(235, 235, 235), font=f)
        x += im.width + gap
    sheet.save(out)
    print(out, sheet.size)


if __name__ == '__main__':
    main()
