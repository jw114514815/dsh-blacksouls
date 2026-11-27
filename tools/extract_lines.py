# -*- coding: utf-8 -*-
"""从 Game.rgss3a 里抽出每个角色的台词。

用法：
    py extract_lines.py                     # 全量：公共事件 + 战斗事件 + 所有地图
    py extract_lines.py --only common       # 只跑公共事件（调试用）

产物：<工作区>\BLACKSOULS-台词\
    <角色名>.md        每人一个文件（带标签与出处）
    _index.json        汇总（角色 -> 文件、行数、来源分布）
    README.md          说明怎么读

原理：RPG Maker VX Ace 的对话是事件指令里的「显示文字」——
     code 101 带 [face_name, face_index, background, position]，紧随其后的 401 才是正文行。
     所以按 101 归组、401 收集，就能拿到「谁说了什么」以及出处。
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import rgssa  # noqa: E402

DEFAULT_ARC = r"C:\Users\江帏楷\Desktop\BLACK SOULS 2 CN patch\Game.rgss3a"
OUT_ROOT = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"
ROSTER = os.path.join(PKG, "tools", "faces_roster.json")


# ── Ruby Marshal 读取 ────────────────────────────────────────────────────
class Reader:
    """够用的 Marshal 读取器（VX Ace 的 4.8）。

    注意 Ruby 的 fixnum 是 +5 偏移：字节 5..127 表示 0..122（`0x0f` 读成 10）。
    直接按字节当长度是错的——这就是之前"每处长度都比真实大 5"的由来。
    """

    def __init__(self, data: bytes):
        self.data = data
        self.pos = 0
        self.symbols: list[str] = []

    def u8(self) -> int:
        v = self.data[self.pos]
        self.pos += 1
        return v

    def take(self, n: int) -> bytes:
        v = self.data[self.pos:self.pos + n]
        self.pos += n
        return v

    def fixnum(self) -> int:
        """Marshal 的 Fixnum。

        1..4 是"后面跟 N 字节、小端"的**无符号**量，符号由标签本身给出（标签只在 0..4
        出现时表示更长/更大，负数一律走 128..255 这一档）。早先把 1..4 分支按 signed 读，
        于是 `RPG::Table` 的长度 39020（0x6c 0x98）被读成 -26516，`take(-26516)` 让
        读指针倒退，整份地图从此漂移 —— 这就是那 80 张地图解析失败的根因。
        """
        b = self.u8()
        if 5 <= b <= 127:
            return b - 5
        if b >= 128:  # 128..255 → -128..-1
            return b - 256
        if b == 0:
            return 0
        if b in (1, 2, 3, 4):
            return int.from_bytes(self.take(b), "little", signed=False)
        raise ValueError(f"fixnum 标签 {b} 不认识 @ {self.pos}")

    def long(self) -> int:
        b = self.u8()
        if b == 0:
            return 0
        sign = 1 if b > 0 else -1
        n = abs(b)
        raw = self.take(n)
        return sign * int.from_bytes(raw, "little")

    def sym(self) -> str:
        b = self.u8()
        if b == 0x3A:  # ':'
            n = self.fixnum()
            name = self.take(n).decode("utf-8", "replace")
            self.symbols.append(name)
            return name
        if b == 0x3B:  # ';'
            idx = self.fixnum()
            return self.symbols[idx] if 0 <= idx < len(self.symbols) else f"<sym{idx}>"
        raise ValueError(f"symbol 标签 {b:#x} 不认识 @ {self.pos}")

    def string(self) -> str:
        n = self.fixnum()
        raw = self.take(n)
        return raw.decode("utf-8", "replace")

    def ivars(self) -> dict:
        count = self.fixnum()
        out = {}
        for _ in range(count):
            key = self.sym()
            out["@" + key if not key.startswith("@") else key] = self.value()
        return out

    def object(self) -> dict:
        cls = self.sym()
        return {"__class__": cls, **self.ivars()}

    def userdef(self) -> dict:
        cls = self.sym()
        n = self.fixnum()
        return {"__class__": cls, "__data__": self.take(n).decode("utf-8", "replace")}

    tolerant = False

    def value(self):
        """容错包装：少数地图文件的尾部字节不完整（读到 len-2 就断了），
        此时把剩余部分当作 None 收尾，别丢掉整棵树。"""
        try:
            return self._value()
        except (IndexError, ValueError, RecursionError):
            if not self.tolerant:
                raise
            self.pos = len(self.data)
            return None

    def _value(self):
        b = self.data[self.pos]
        if b == 0x30:  # '0' nil
            self.pos += 1
            return None
        if b == 0x54:  # 'T'
            self.pos += 1
            return True
        if b == 0x46:  # 'F'
            self.pos += 1
            return False
        if b == 0x69:  # 'i' —— 后面跟的是 fixnum 编码（0x06 就是 1），不是长整数
            self.pos += 1
            return self.fixnum()
        if b == 0x22:  # '"'
            self.pos += 1
            return self.string()
        if b == 0x3A or b == 0x3B:
            return self.sym()
        if b == 0x5B:  # '['
            self.pos += 1
            n = self.fixnum()
            return [self.value() for _ in range(n)]
        if b == 0x7B:  # '{'
            self.pos += 1
            n = self.fixnum()
            out = {}
            for _ in range(n):
                k = self.value()
                v = self.value()
                out[k if isinstance(k, (str, int, float, bool, type(None))) else repr(k)] = v
            return out
        if b == 0x6F:  # 'o'
            self.pos += 1
            return self.object()
        if b == 0x75:  # 'u'
            self.pos += 1
            return self.userdef()
        if b == 0x66:  # 'f'
            self.pos += 1
            n = self.fixnum()
            text = self.take(n).decode("ascii", "replace")
            return float(text) if text else 0.0
        if b == 0x49:  # 'I' 带 ivar 的包装
            self.pos += 1
            inner = self.value()
            # 编码 ivar 附着在字符串上，值本身照旧返回
            count = self.fixnum()
            for _ in range(count):
                self.sym()
                self.value()
            return inner
        if b == 0x40:  # '@' 对象引用
            self.pos += 1
            return {"__link__": self.fixnum()}
        if b == 0x53:  # 'S' Struct
            self.pos += 1
            return self.object()
        if b == 0x65:  # 'e' 扩展对象（类 + 载荷）
            self.pos += 1
            symname = self.sym()
            return {"__class__": symname, "__ext__": self.value()}
        if b == 0x43:  # 'C' uclass
            self.pos += 1
            cls = self.sym()
            return {"__class__": cls, "__uclass__": self.value()}
        if b in (0x6D, 0x4D):  # 'm' / 'M' module
            self.pos += 1
            return {"__module__": self.sym()}
        if b == 0x63:  # 'c' class
            self.pos += 1
            n = self.fixnum()
            return self.take(n).decode("utf-8", "replace")
        if b == 0x2F:  # '/' regexp
            self.pos += 1
            n = self.fixnum()
            body = self.take(n).decode("utf-8", "replace")
            self.u8()  # 选项位
            return body
        if b == 0x68:  # 'h' 带默认值的 hash
            self.pos += 1
            n = self.fixnum()
            out = {self.value(): self.value() for _ in range(n)}
            out["__default__"] = self.value()
            return out
        if b == 0x6C:  # 'l' bignum
            self.pos += 1
            sign = self.u8()
            n = self.fixnum()
            words = [int.from_bytes(self.take(2), "little") for _ in range(n)]
            val = 0
            for i, w in enumerate(words):
                val |= w << (16 * i)
            return -val if sign else val
        if 1 <= b <= 127 or b >= 129:
            # 裸 fixnum 必须放在所有类型标签之后：0x5b('[')、0x6f('o')、0x7b('{')
            # 这些字节也都落在 5..127 里，先匹配标签才不会把数组读成整数。
            return self.fixnum()
        raise ValueError(f"值标签 {b:#x} 不认识 @ {self.pos}")


def load(path: str):
    raw = open(path, "rb").read()
    if raw[:2] != b"\x04\x08":
        raise ValueError(f"{path} 不是 Marshal 4.8 数据")
    r = Reader(raw)
    r.pos = 2
    try:
        return r.value()
    except (IndexError, ValueError, RecursionError):
        # 尾部残缺：容错重读，尽量把前半棵树拿回来
        r2 = Reader(raw)
        r2.pos = 2
        r2.tolerant = True
        tree = r2.value()
        if isinstance(tree, dict) or isinstance(tree, list):
            tree.setdefault("__truncated__", len(raw)) if isinstance(tree, dict) else None
            return tree
        raise


# ── 事件遍历 ────────────────────────────────────────────────────────────
def iter_lists(node, path=""):
    """递归找出所有 @list（事件指令数组），带上出处路径。"""
    if isinstance(node, dict):
        for key, val in node.items():
            sub = path
            if key == "@name" and isinstance(val, str):
                sub = f"{path}·{val}" if path else val
            if key == "@list" and isinstance(val, list):
                yield path, val
            else:
                yield from iter_lists(val, sub)
    elif isinstance(node, list):
        for item in node:
            yield from iter_lists(item, path)


def collect(list_, source: str, event: str):
    """把一段指令流里的「显示文字」抽成 (face, index, lines) 序列。"""
    out = []
    face, index, buf = None, 0, []

    def flush():
        nonlocal buf
        if buf:
            text = "\n".join(x for x in buf).strip()
            if text:
                out.append((face, index, text))
        buf = []

    for cmd in list_:
        if not isinstance(cmd, dict):
            continue
        code = cmd.get("@code")
        params = cmd.get("@parameters") or []
        if code == 101:  # 显示文字（带脸）
            flush()
            face = params[0] if len(params) > 0 else None
            index = params[1] if len(params) > 1 else 0
        elif code == 401:  # 正文行
            buf.append(str(params[0]) if params else "")
        elif code == 405:  # 滚动文字
            buf.append(str(params[0]) if params else "")
        else:
            flush()
    flush()
    return out


# ── 主流程 ──────────────────────────────────────────────────────────────
def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--arc", default=DEFAULT_ARC)
    ap.add_argument("--only", default="all", choices=["all", "common", "troops", "maps"])
    ap.add_argument("--out", default=OUT_ROOT)
    ap.add_argument("--limit-maps", type=int, default=0, help="调试用：只处理前 N 张地图")
    args = ap.parse_args(argv)

    entries, _meta = rgssa.read_entries(args.arc)
    index = {name: (offset, size, key) for name, offset, size, key in entries}

    def read_data(name: str):
        key = index[name]
        offset, size, file_key = key[0], key[1], key[2]
        with open(args.arc, "rb") as fh:
            fh.seek(offset)
            blob = fh.read(size)
        return load_bytes(rgssa.decrypt_data(blob, file_key))

    # decrypt_data 返回 bytes，直接喂给 Reader
    def load_bytes(raw: bytes):
        if raw[:2] != b"\x04\x08":
            raise ValueError("不是 Marshal 4.8")
        r = Reader(raw)
        r.pos = 2
        try:
            return r.value()
        except (IndexError, ValueError, RecursionError):
            # 少数地图尾部残缺：容错重读，尽量保住前半棵树
            r2 = Reader(raw)
            r2.pos = 2
            r2.tolerant = True
            tree = r2.value()
            if not isinstance(tree, (dict, list)):
                raise
            return tree

    roster = json.load(io.open(ROSTER, encoding="utf-8"))
    name_of = {x["sheet"]: x["name"] for x in roster["portraits"]}

    lines = defaultdict(list)  # face -> [(source, event, text)]

    def harvest(label: str, blob, source_kind: str):
        total = 0
        for path, list_ in iter_lists(blob):
            for face, _idx, text in collect(list_, source_kind, label):
                who = face or ""
                lines[who].append((source_kind, label + ("/" + path if path else ""), text))
                total += 1
        return total

    stats = {}
    if args.only in ("all", "common"):
        blob = read_data("Data\\CommonEvents.rvdata2")
        stats["common"] = harvest("公共事件", blob, "公共事件")
    if args.only in ("all", "troops"):
        blob = read_data("Data\\Troops.rvdata2")
        stats["troops"] = harvest("战斗事件", blob, "战斗事件")
    if args.only in ("all", "maps"):
        maps = sorted(n for n in index if re.fullmatch(r"Data\\Map\d+\.rvdata2", n))
        if args.limit_maps:
            maps = maps[: args.limit_maps]
        done = 0
        for name in maps:
            try:
                blob = read_data(name)
            except Exception as exc:  # noqa: BLE001
                stats[name] = f"解析失败: {exc}"
                continue
            harvest(name, blob, "地图")
            done += 1
        stats["maps"] = done

    print("解析概况:", json.dumps(stats, ensure_ascii=False))

    os.makedirs(args.out, exist_ok=True)
    summary = []
    used_names = {}
    for face, rows in sorted(lines.items(), key=lambda kv: -len(kv[1])):
        display = name_of.get(face) if face else "旁白"
        if not display:
            display = face or "旁白"
        base = re.sub(r'[\\/:*?"<>|]', "_", display)
        fname = base + ".md"
        n = 2
        while fname in used_names:
            fname = f"{base}({n}).md"
            n += 1
        used_names[fname] = True
        kinds = sorted({r[0] for r in rows})
        with io.open(os.path.join(args.out, fname), "w", encoding="utf-8", newline="\n") as fh:
            fh.write("---\n")
            fh.write(f"name: {display}\n")
            fh.write(f"sheet: {face or '-'}\n")
            fh.write(f"lines: {len(rows)}\n")
            fh.write(f"tags: [{', '.join(kinds)}]\n")
            fh.write("source: BLACK SOULS II 汉化版 Game.rgss3a\n")
            fh.write("---\n\n")
            fh.write(f"# {display}\n\n")
            fh.write(f"共 {len(rows)} 句，来自 {len(kinds)} 类场景（{'、'.join(kinds)}）。\n\n")
            for kind, where, text in rows:
                one = text.replace("\n", " ")
                fh.write(f"- `[{kind}] {where}` 「{one}」\n")
        summary.append({
            "name": display,
            "sheet": face or None,
            "file": fname,
            "lines": len(rows),
            "kinds": kinds,
        })

    json.dump(summary, io.open(os.path.join(args.out, "_index.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    print("角色文件:", len(summary), "总句数:", sum(s["lines"] for s in summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
