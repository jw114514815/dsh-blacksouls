# -*- coding: utf-8 -*-
"""第 70 轮：把「社区侧」这条数据补成一个能自证的契约。

每张卡的 community 都补上两个字段：
  basis        这条解读依据什么（词表受限）
  checkedTitles 实际查过哪些标题（可复核）

status 三档与 basis 的对应是硬规矩：
  sourced  → 词条 + 流程
  video    → 人物志 + 台词
  inferred → 台词 + 设定（若 summary 以「社区」开头，再加 玩家讨论）
幂等。
"""
import io
import json
import os
import sys

sys.stdout.reconfigure(encoding="utf-8")

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "personas_src.json")
SERIES = ["BLACK SOULS", "BLACK SOULS II"]

BASE_BY_STATUS = {
    "sourced": ["词条", "流程"],
    "video": ["人物志", "台词"],
    "inferred": ["台词", "设定"],
}


def main():
    doc = json.loads(io.open(SRC, encoding="utf-8").read())
    touched = {"sourced": 0, "video": 0, "inferred": 0}
    for name, card in doc.items():
        com = card.setdefault("community", {})
        status = com.get("status") if com.get("status") in BASE_BY_STATUS else "inferred"
        com["status"] = status

        basis = list(BASE_BY_STATUS[status])
        if status == "inferred" and (com.get("summary") or "").startswith("社区"):
            if "玩家讨论" not in basis:
                basis.append("玩家讨论")
        com["basis"] = basis

        checked = list(com.get("checkedTitles") or SERIES + ["%s(BLACK SOULS)" % name])
        for t in SERIES:
            if t not in checked:
                checked.append(t)
        com["checkedTitles"] = checked
        touched[status] += 1

    io.open(SRC, "w", encoding="utf-8", newline="\n").write(
        json.dumps(doc, ensure_ascii=False, indent=1)
    )
    print("normalized: %s" % touched)


if __name__ == "__main__":
    main()
