#!/usr/bin/env python3
"""Reconstruit un premier plan transparent à partir de deux exports Figma du même calque :
l'un sur fond blanc (fg_white), l'autre sur fond noir (fg_black).
alpha = 1 - (blanc - noir) ; couleur = noir / alpha.
Usage : python3 matte.py blanc.png noir.png sortie.png"""
import sys
import numpy as np
from PIL import Image

def matte(white_path, black_path, out_path):
    w = np.asarray(Image.open(white_path).convert('RGB'), dtype=np.float32)
    k = np.asarray(Image.open(black_path).convert('RGB'), dtype=np.float32)
    a = 255.0 - (w - k).mean(axis=2)            # alpha 0..255
    a = np.clip(a, 0, 255)
    safe = np.where(a > 0, a, 1)[..., None]
    rgb = np.clip(k * 255.0 / safe, 0, 255)
    out = np.dstack([rgb, a]).astype(np.uint8)
    out[a == 0] = 0
    Image.fromarray(out, 'RGBA').save(out_path)
    return float((a > 0).mean())

if __name__ == '__main__':
    print(round(matte(sys.argv[1], sys.argv[2], sys.argv[3]) * 100, 1), '% de pixels visibles')
