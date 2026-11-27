#!/usr/bin/env python3
"""RGSSAD/RGSS3A 只读解包工具（RPG Maker VX Ace 格式）。

用法:
  py rgssa.py list <archive> [out.txt]
  py rgssa.py probe <archive>                     # 校验索引+数据解密是否自洽
  py rgssa.py extract <archive> <outdir> <regex>  # 抽取匹配的文件

格式（BLACK SOULS II 实测确认）：
  0..7    b"RGSSAD\\x00\\x03"
  8..11   base key (u32 LE)
  结构 magicKey = base_key * 9 + 3
  每条目录项 16 字节 + 文件名：
    offset   ^ magicKey
    size     ^ magicKey
    fileKey  ^ magicKey     (该文件数据段自己的起始 key)
    nameLen  ^ magicKey
    name 逐字节 ^ struct.pack("<I", magicKey)[i % 4]
  遇到 offset == 0 结束。
  数据段：每 4 字节为一个 u32，与 fileKey 异或后 fileKey = fileKey*7+3。
"""
import os
import re
import struct
import sys

MAGIC = b"RGSSAD\x00"
MASK = 0xFFFFFFFF


def u32(b, i=0):
    return struct.unpack("<I", b[i:i + 4])[0]


def read_entries(path):
    """返回 (entries, header_info)；entry = (name, offset, size, file_key)。"""
    entries = []
    with open(path, "rb") as f:
        head = f.read(12)
        if head[:7] != MAGIC:
            raise SystemExit("不是 RGSSAD 存档")
        version = head[7]
        base_key = u32(head, 8)
        magic_key = (base_key * 9 + 3) & MASK
        key_bytes = struct.pack("<I", magic_key)
        while True:
            raw = f.read(16)
            if len(raw) < 16:
                break
            offset = u32(raw, 0) ^ magic_key
            size = u32(raw, 4) ^ magic_key
            file_key = u32(raw, 8) ^ magic_key
            name_len = u32(raw, 12) ^ magic_key
            if offset == 0 or name_len > 4096:
                break
            enc = f.read(name_len)
            name = bytes(enc[i] ^ key_bytes[i % 4] for i in range(len(enc)))
            entries.append((name.decode("utf-8", "replace"), offset, size, file_key))
    return entries, {"version": version, "baseKey": base_key, "magicKey": magic_key}


def decrypt_data(data, file_key):
    """每 4 字节 u32 ^ key，然后 key = key*7+3。"""
    out = bytearray(data)
    key = file_key & MASK
    n = len(out)
    for i in range(0, n - 3, 4):
        word = u32(out, i) ^ key
        out[i:i + 4] = struct.pack("<I", word)
        key = (key * 7 + 3) & MASK
    return bytes(out)


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    cmd, archive = sys.argv[1], sys.argv[2]
    entries, info = read_entries(archive)

    if cmd == "list":
        lines = [f"{size:>10}\t{name}" for name, offset, size, key in entries]
        text = "\n".join(lines)
        if len(sys.argv) > 3:
            with open(sys.argv[3], "w", encoding="utf-8") as f:
                f.write(text)
            print(f"{info}\nwrote {len(entries)} entries -> {sys.argv[3]}")
        else:
            print(f"{info}\n{text}")
        return

    if cmd == "probe":
        print(info, "entries:", len(entries))
        for name, offset, size, key in entries[:5]:
            print(f"  {offset:>10} {size:>10} key={key:<10} {name}")
        with open(archive, "rb") as f:
            for name, offset, size, key in entries[:5]:
                f.seek(offset)
                plain = decrypt_data(f.read(size), key)
                looks_png = plain[:4] == b"\x89PNG"
                looks_ogg = plain[:4] == b"OggS"
                head = " ".join(f"{b:02x}" for b in plain[:8])
                print(f"  {name}: png={looks_png} ogg={looks_ogg} head={head}")
        return

    if cmd == "extract":
        outdir, pattern = sys.argv[3], sys.argv[4]
        rx = re.compile(pattern, re.I)
        matched = [e for e in entries if rx.search(e[0])]
        print(f"{info}\nentries={len(entries)} matched={len(matched)}")
        with open(archive, "rb") as f:
            for name, offset, size, key in matched:
                f.seek(offset)
                plain = decrypt_data(f.read(size), key)
                target = os.path.join(outdir, name.replace("\\", os.sep).replace("/", os.sep))
                os.makedirs(os.path.dirname(target) or outdir, exist_ok=True)
                with open(target, "wb") as out:
                    out.write(plain)
                print(f"{size:>10}  {name}")
        print("done")
        return

    raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
