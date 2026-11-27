import io, re, sys, random
sys.stdout.reconfigure(encoding="utf-8")
PKG = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
page = io.open(PKG + r"\docs\personas.html", encoding="utf-8").read()
arts = page.split('<article class="card"')[1:]
random.seed(20261127)
pick = random.sample(arts, 5)
fails = 0
for html in pick:
    nm = re.search(r'<div class="name">([^<]+)</div>', html)
    q = nm.group(1) if nm else "?"
    tier = (re.search(r'data-value-placeholder', html) and "") or ""
    ev = (re.search(r'data-ev="(E\d)"', html) or [None, "?"])[1]
    cites = html.count('class="cite')
    m = re.search(r'class="evc[^"]*">([^<]*)<', html)
    inner = m.group(1) if m else ""
    d = re.search(r'每 10 行 ([0-9.]+) 处', inner)
    lineM = re.search(r'引文 (\d+) 条', inner)
    lm = re.search(r'台词 (\d+) 行', html)
    lines = int(lm.group(1)) if lm else 0
    cap = "语料上限" in inner
    probs = []
    if lineM and int(lineM.group(1)) != cites: probs.append(f"引文标注 {lineM.group(1)}≠实际 {cites}")
    if d and lines:
        want = round(10.0 * cites / lines, 1)
        if abs(float(d.group(1)) - want) > 0.06: probs.append(f"密度 {d.group(1)}≠{want}")
    if lines and (cap != (0 < lines < 20)): probs.append(f"语料上限标记与实际不符(lines={lines})")
    if cites >= 3 and "解读" not in inner and "rd" not in html: probs.append("有引文但无解读小标")
    fails += 1 if probs else 0
    print("%-9s ev=%-3s 引文=%-3d lines=%-4d %s" % (q, ev, cites, lines, "PASS" if not probs else "FAIL: " + "; ".join(probs)))
print("抽查 %d 张，失败 %d 张" % (len(pick), fails))
