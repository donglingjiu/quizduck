#!/usr/bin/env python3
# 极简图片工具：PPM(P6) -> PNG。djpeg 出 PPM，本脚本完成裁剪/缩放/编码。零第三方依赖。
import sys, struct, zlib

def read_ppm(path):
    data = open(path, 'rb').read()
    tokens, i = [], 0
    while len(tokens) < 4 and i < len(data):
        c = data[i:i+1]
        if c.isspace(): i += 1
        elif c == b'#':
            while i < len(data) and data[i:i+1] not in (b'\n', b'\r'): i += 1
        else:
            j = i
            while j < len(data) and not data[j:j+1].isspace(): j += 1
            tokens.append(data[i:j]); i = j
    i += 1
    if tokens[0] != b'P6': raise SystemExit('imgtool: 仅支持 P6 彩色 PPM')
    w, h = int(tokens[1]), int(tokens[2])
    px = data[i:i + w*h*3]
    if len(px) < w*h*3: raise SystemExit('imgtool: PPM 数据不完整')
    return w, h, px

def crop_square(w, h, px):
    s = min(w, h); x0, y0 = (w-s)//2, (h-s)//2
    out = bytearray()
    for y in range(y0, y0+s): out += px[(y*w+x0)*3:(y*w+x0)*3+s*3]
    return s, bytes(out)

def box_resize(s, px, n):
    out = bytearray(); step = s / n
    for yn in range(n):
        y0, y1 = int(yn*step), max(int(yn*step)+1, int((yn+1)*step))
        for xn in range(n):
            x0, x1 = int(xn*step), max(int(xn*step)+1, int((xn+1)*step))
            r = g = b = cnt = 0
            for y in range(y0, y1):
                base = (y*s+x0)*3
                for x in range(x0, x1):
                    r += px[base]; g += px[base+1]; b += px[base+2]; cnt += 1
            out += bytes((r//cnt, g//cnt, b//cnt))
    return n, bytes(out)

def write_png(path, w, h, rgb):
    raw = bytearray()
    for y in range(h):
        raw.append(0); raw += rgb[y*w*3:(y+1)*w*3]
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t+d) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b''))

w, h, px = read_ppm(sys.argv[1])
s, sq = crop_square(w, h, px)
for size in (16, 32, 48, 128):
    n, small = box_resize(s, sq, size)
    write_png(f'{sys.argv[2]}/icon-{size}.png', size, size, small)
print('imgtool 生成完成')
