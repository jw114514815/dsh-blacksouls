# -*- coding: utf-8 -*-
"""一条命令重跑人设资料全链路，并把关键数字打出来。

用法：py -u tools/verify_personas.py           # 正常重建
      py -u tools/verify_personas.py --check   # 只算不写（build 用 --dry 语义）
"""
import io, json, os, subprocess, sys, time
sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STEPS = [
    ("build",      ["tools/build_personas.py"]),
    ("lint",       ["tools/lint_prose.py"]),
    ("audit",      ["tools/audit_personas.py"]),
    ("fields",     ["tools/audit_fields.py"]),
    ("matrix",     ["tools/report_matrix.py"]),
    ("pairs",      ["tools/report_pairs.py"]),
    ("pairs_view", ["tools/report_pairs_view.py"]),
    ("tie_pending", ["tools/report_tie_pending.py"]),
    ("persona_index", ["tools/report_index.py"]),
    ("relation_graph", ["tools/report_relation_graph.py"]),
    ("depth_report", ["tools/report_depth.py"]),
    ("community_status", ["tools/report_community_status.py"]),
    ("schema",     ["tools/report_schema.py"]),
    ("lines",      ["tools/build_lines_viewer.py"]),
    ("viewer",     ["tools/build_persona_viewer.py"]),
]

def run(script):
    t0 = time.time()
    p = subprocess.run([sys.executable, "-u", os.path.join(BASE, script)],
                       cwd=BASE, capture_output=True, text=True, encoding="utf-8", errors="replace")
    out = (p.stdout or "").strip().splitlines()
    tail = out[-1] if out else ""
    if p.returncode != 0:
        err = ((p.stderr or "").strip().splitlines() or [""])[-1]
        return False, round(time.time() - t0, 1), (err or tail or "(no output)")
    return True, round(time.time() - t0, 1), tail

def facts():
    d = json.load(io.open(os.path.join(BASE, "assets", "personas", "index.json"), encoding="utf-8"))
    n = len(d)
    _src = ("sourced", "wiki", "video")
    sourced = sum(1 for c in d.values()
                  if str((c.get("community") or {}).get("status") or "") in _src
                  and ((c.get("community") or {}).get("sources") or (c.get("community") or {}).get("videos")))
    _strict = sum(1 for c in d.values() if str((c.get("community") or {}).get("status") or "") == "sourced")
    verbatim = sum(1 for c in d.values() if (c.get("evidence") or {}).get("sampleHits", 0) >= 1)
    quotes = sum(1 for c in d.values() for r in (c.get("relations") or []) if str(r.get("quote") or "").strip())
    voice = sum(1 for c in d.values() if c.get("voiceQuotes"))
    style = sum(1 for c in d.values() if c.get("style"))
    rels = sum(len(c.get("relations") or []) for c in d.values())
    pairs = sum(1 for c in d.values() for r in (c.get("relations") or []) if str(r.get("mirrorTie") or "").strip())
    solo = sum(1 for c in d.values() if c.get("solo"))
    quiet = sum(1 for c in d.values() if c.get("quiet"))
    return dict(cards=n, sourced=sourced, strict=_strict, verbatim=verbatim, quotes=quotes, relations=rels,
                pairs=pairs, voice=voice, style=style, solo=solo, quiet=quiet)

def main():
    ok_all = True
    print("人设资料重建：")
    for name, cmd in STEPS:
        ok, sec, tail = run(cmd[0])
        print("  %-11s %s %5.1fs  %s" % (name, "✓" if ok else "✗", sec, tail[:70]))
        ok_all = ok_all and ok
    f = facts()
    print("\n关键数字：")
    print("  卡片 %(cards)d 张 · 关系 %(relations)d 条（其中 %(pairs)d 条两边都写）" % f)
    print("  有社区/人物志来源 %(sourced)d（其中词条+流程 %(strict)d）· 样例逐字可回原文 %(verbatim)d · 有关系原话 %(quotes)d" % f)
    print("  口气原话 %(voice)d · 句式统计 %(style)d · 独处 %(solo)d · 静默 %(quiet)d" % f)
    print("\n%s" % ("全部完成，无失败步骤。" if ok_all else "有步骤失败，见上面 ✗ 行。"))
    return 0 if ok_all else 1

if __name__ == "__main__":
    sys.exit(main())
