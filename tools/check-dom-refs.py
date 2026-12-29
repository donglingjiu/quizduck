# DOM 引用闭环检查：JS 里的 $('id') 必须在 panel.html 中存在（防"改 HTML 崩全页"）
import re, pathlib
root = pathlib.Path('.')
html = (root / 'panel.html').read_text(encoding='utf-8')
ids = set(re.findall(r'id="([^"]+)"', html))
refs, dynamic = set(), []
files = ['panel.js', 'lib/panel-layout.js', 'lib/course-panel.js', 'lib/api-form.js', 'lib/panel-log.js', 'lib/api-settings.js']
for js in files:
    p = root / js
    if not p.exists():
        print(f'(skip) {js} 不存在'); continue
    t = p.read_text(encoding='utf-8')
    refs |= set(re.findall(r"\$\('([^']+)'\)", t))
    refs |= set(re.findall(r"getElementById\('([^']+)'\)", t))
    for pat in re.findall(r"\$\(`([^`]+)`\)", t):
        dynamic.append(f'{js}: {pat}')
missing = sorted(r for r in refs if r not in ids)
print('缺失的 DOM 引用:' if missing else 'DOM 引用全部命中 ✓')
for m in missing: print(' -', m)
if dynamic: print('动态模板引用（人工核对）:'); [print(' -', d) for d in dynamic]
