#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build_pack_manifest.py — 生成「素材包清单」 pack/manifest.json

为什么需要它
------------
语音分块共 56 个、45MB。客户端要能做到「首次全量预装 + 以后只下变动的那几块」，
就必须有一份可以比对的清单：每块的字节数和内容指纹。只改块内容不改名字时，
清单里的 hash 会变，客户端据此判定「这块要重下」，其余块原样保留。

URL 版本号
----------
index.html 里的 VOICE_CHUNK_REV 是全局单值，改一处就要全量重下 45MB。本脚本
把每块的 hash 写进 pack/manifest.json，客户端下载与缓存键都用 <块hash>，
从而做到真正的按块增量。

用法
----
    python tools/build_pack_manifest.py
输出
----
    pack/manifest.json
"""
import hashlib
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHUNK_DIR = os.path.join(ROOT, 'voice', 'chunks')
OUT_DIR = os.path.join(ROOT, 'pack')
OUT = os.path.join(OUT_DIR, 'manifest.json')

# 语音块之外，进关必需的脚本也纳入清单，一并预装（体积小，但缺了会白屏）
EXTRA = [
    ('levels/island-01.js', 'levels/island-01.js'),
    ('levels/island-02.js', 'levels/island-02.js'),
    ('levels/island-03.js', 'levels/island-03.js'),
    ('levels/island-04.js', 'levels/island-04.js'),
    ('levels/island-05.js', 'levels/island-05.js'),
    ('levels/island-06.js', 'levels/island-06.js'),
    ('levels/island-07.js', 'levels/island-07.js'),
    ('levels/island-08.js', 'levels/island-08.js'),
    ('levels/island-09.js', 'levels/island-09.js'),
    ('levels/island-10.js', 'levels/island-10.js'),
    ('levels/island-11.js', 'levels/island-11.js'),
    ('levels/island-12.js', 'levels/island-12.js'),
    ('levels/island-13.js', 'levels/island-13.js'),
]


def digest(path):
    h = hashlib.sha1()
    with open(path, 'rb') as f:
        for blk in iter(lambda: f.read(1 << 20), b''):
            h.update(blk)
    return h.hexdigest()[:10]


def main():
    if not os.path.isdir(CHUNK_DIR):
        sys.exit('找不到 voice/chunks，先跑 split_voice.py')

    files = []
    for fn in sorted(os.listdir(CHUNK_DIR)):
        if not fn.endswith('.js'):
            continue
        p = os.path.join(CHUNK_DIR, fn)
        size = os.path.getsize(p)
        files.append({
            'n': fn[:-3],                       # 块名，与 VOICE_CHUNK_FOR 的值一致
            'p': 'voice/chunks/' + fn,
            's': size,
            'h': digest(p),
            'k': 'voice',                       # 语音块
        })

    for rel, name in EXTRA:
        p = os.path.join(ROOT, rel.replace('/', os.sep))
        if not os.path.isfile(p):
            print('  ! 跳过不存在的 %s' % rel)
            continue
        files.append({
            'n': name,
            'p': rel,
            's': os.path.getsize(p),
            'h': digest(p),
            'k': 'code',
        })

    total = sum(f['s'] for f in files)
    rev = hashlib.sha1(
        ''.join(sorted(f['n'] + f['h'] for f in files)).encode()
    ).hexdigest()[:12]

    manifest = {
        'rev': rev,
        'generated': time.strftime('%Y-%m-%dT%H:%M:%S'),
        'total': total,
        'count': len(files),
        'files': files,
    }

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write('\n')

    voice = [f for f in files if f['k'] == 'voice']
    print('  manifest rev=%s  %d 个文件  %.1f MB（语音 %d 块 %.1f MB）'
          % (rev, len(files), total / 1048576,
             len(voice), sum(f['s'] for f in voice) / 1048576))
    print('  -> %s' % os.path.relpath(OUT, ROOT))


if __name__ == '__main__':
    main()
