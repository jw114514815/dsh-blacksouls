# -*- coding: utf-8 -*-
"""从 assets/personas/index.json 生成字段表（docs/persona_schema.md）。

只描述**数据本身**：有哪些字段、什么类型、几张卡有值、一个真实例子。
不手写字段说明，避免文档与数据脱节。
"""
import io
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "personas", "index.json")
OUT = os.path.join(ROOT, "docs", "persona_schema.md")

# 页面出现顺序（不在表里的字段按字母序排在后面）
ORDER = [
    "sheet", "title", "identity", "story", "core", "wants", "relations", "voice",
    "habits", "toUser", "taboo", "samples", "samplePool", "sampleSpan", "sampleLinesTotal", "sampleVerbatim", "evidence", "scenes", "battle",
    "mentions", "community", "keywords", "voiceQuotes", "style", "solo", "quiet",
    "worldterms", "voiceLines", "storyBasis", "storyBasisNote", "coreBasis", "coreNote", "habitsProof", "extraSamples", "toUserBasis", "toUserNote", "tabooBasis", "tabooNote", "styleProof", "graze", "grazedBy",

    "soloNote", "quietNote", "confidence", "confidenceWhy", "lines", "sampleNote", "aliases", "nameRule", "storyNote", "wantsBasis", "battleBasis", "battleNote", "identityBasis", "divergence",
]


def kind(v):
    if isinstance(v, bool):
        return "bool"
    if isinstance(v, str):
        return "str"
    if isinstance(v, (int, float)):
        return "number"
    if isinstance(v, list):
        return "list"
    if isinstance(v, dict):
        return "object"
    return "" if v is None else type(v).__name__


def short(v, n=60):
    if isinstance(v, str):
        s = v.replace("\n", " ")
        return s if len(s) <= n else s[: n - 1] + "…"
    if isinstance(v, list):
        if not v:
            return "[]"
        return f"[{len(v)}] {short(v[0], 30)}"
    if isinstance(v, dict):
        return "{" + ", ".join(list(v.keys())[:6]) + "}"
    return repr(v)


def main():
    data = json.load(io.open(SRC, encoding="utf-8"))
    total = len(data)
    keys = {}
    for name, card in data.items():
        for k, v in card.items():
            slot = keys.setdefault(k, {"kind": set(), "cov": 0, "ex": None, "owner": None})
            kd = kind(v)
            if kd:
                slot["kind"].add(kd)
            if v not in (None, "", [], {}):
                slot["cov"] += 1
                if slot["ex"] is None:
                    slot["ex"] = short(v)
                    slot["owner"] = name

    ordered = [k for k in ORDER if k in keys] + [k for k in sorted(keys) if k not in ORDER]
    rows = []
    for k in ordered:
        info = keys[k]
        cov = info["cov"]
        attr = "必备" if cov == total else f"可选（{cov}/{total}）"
        rows.append((k, "/".join(sorted(info["kind"])) or "null", cov, attr,
                     info["owner"] or "—", info["ex"] or "—"))

    lines = [
        "# 人设卡字段表（schema）",
        "",
        f"数据源：`assets/personas/index.json`（{total} 张卡）。本表由 `tools/report_schema.py` "
        "从数据本身生成，不手写；「可选」= 只在部分卡上出现的字段（按需生成，不是缺失）。",
        "",
        "| 字段 | 类型 | 覆盖 | 属性 | 例子来自 | 例子 |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for k, t, cov, attr, owner, ex in rows:
        lines.append("| `%s` | %s | %d/%d | %s | %s | %s |"
                     % (k, t, cov, total, attr, owner, str(ex).replace("|", "／")))

    opt = [(r[0], keys[r[0]]["cov"]) for r in rows if r[3].startswith("可选")]
    lines += ["", "## 可选字段一览", "",
              "这些字段按角色情况生成，没有内容时不写（页面也不显示空栏）：", ""]
    for k, cov in opt:
        lines.append(f"- `{k}` —— {cov}/{total} 张有值")

    lines += ["", "## 一致性", "",
              f"- 必备字段共 {sum(1 for r in rows if r[3] == '必备')} 个，覆盖 {total}/{total}；",
              f"- 可选字段共 {len(opt)} 个，按需生成（不是缺失）；",
              "- 缺失检查不靠本表：`tools/audit_fields.py` 负责「14 个必备字段是否都有内容」，",
              "  `tools/check_data.mjs` 负责「字段取值是否合法」。",
              "",
              "生成命令：`py tools/report_schema.py`（`py tools/verify_personas.py` 也会跑它）"]

    io.open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
    print("fields %d (required %d, optional %d) cards %d bytes %d"
          % (len(rows), sum(1 for r in rows if r[3] == "必备"), len(opt), total,
             os.path.getsize(OUT)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
