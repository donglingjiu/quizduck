# manifest 引用的图标/脚本/页面必须真实存在（防"语法绿但包装不上"）
import json, os, sys
m = json.load(open('manifest.json'))
missing = []
for size, path in m.get('icons', {}).items():
    if not os.path.exists(path): missing.append(path)
for size, path in m.get('action', {}).get('default_icon', {}).items():
    if not os.path.exists(path): missing.append(path)
dp = m.get('side_panel', {}).get('default_path')
if dp and not os.path.exists(dp): missing.append(dp)
bg = m.get('background', {}).get('service_worker')
if bg and not os.path.exists(bg): missing.append(bg)
for p in missing: print('manifest 缺失:', p)
sys.exit(1 if missing else 0)
