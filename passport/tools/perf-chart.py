# Dev only: the before / after sheet for tools/flip-perf.mjs results.
#   python3 tools/perf-chart.py before.json after.json OUT.png "pass 45" "pass 46"
import json, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle

before, after, out = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3]
names = sys.argv[4:6] if len(sys.argv) > 5 else ['before', 'after']
SURFACE, INK, INK2, GRID = '#fcfcfb', '#0b0b0b', '#52514e', '#e7e6e2'
C = ['#86b6ef', '#1c5cab']  # one hue, light -> dark: before, after
rows = [('Desktop, first burst', 'desktop', 'first'), ('Desktop, everything loaded', 'desktop', 'second'), ('Phone 390 px, first burst', 'phone', 'first'), ('Phone 390 px, everything loaded', 'phone', 'second')]
panels = [('Long tasks (over 50 ms)', 'longTasks', ''), ('Longest task', 'longMax', ' ms'), ('Main thread blocked', 'blockedMs', ' ms'), ('Script per frame, 95th percentile', 'frameP95', ' ms')]
plt.rcParams.update({'font.family': ['Inter', 'DejaVu Sans'], 'font.size': 11})
fig = plt.figure(figsize=(14, 8.6), dpi=130, facecolor=SURFACE)
fig.text(0.045, 0.955, 'Ten page flips in a hurry: what the main thread does', fontsize=19, color=INK, va='center')
fig.text(0.045, 0.915, 'Five spreads forward and five back, one input every 300 ms. Headless Chrome, CPU throttled 4x, software renderer (no GPU): main-thread time, not frame rate.', fontsize=10.5, color=INK2, va='center')
# legend
for i, n in enumerate(names):
    fig.patches.append(Rectangle((0.045 + i * 0.09, 0.868), 0.012, 0.016, transform=fig.transFigure, color=C[i], lw=0))
    fig.text(0.062 + i * 0.09, 0.876, n, fontsize=11, color=INK, va='center')
fmt = lambda v: f'{v:,.0f}' if abs(v - round(v)) < 1e-9 or v >= 100 else f'{v:,.1f}'
for pi, (title, key, unit) in enumerate(panels):
    ax = fig.add_axes([0.045 + (pi % 2) * 0.48, 0.455 - (pi // 2) * 0.415, 0.43, 0.345], facecolor=SURFACE)
    vals = [[r['results'][d][b][key] for (_, d, b) in rows] for r in (before, after)]
    vmax = max(max(v) for v in vals) or 1
    H, GAP = 0.2, 0.03  # bar thickness and the surface gap between a pair, in row units
    for ri, (label, _, _) in enumerate(rows):
        ax.text(0, ri - 0.36, label, va='center', ha='left', fontsize=10.5, color=INK2)  # each row is named above its pair of bars
        for si in range(2):
            v = vals[si][ri]; y = ri + 0.02 + si * (H + GAP)
            if v > 0:
                # square at the baseline, rounded at the data end
                w = v / vmax; r = min(0.008, w / 2)
                ax.add_patch(FancyBboxPatch((0, y - H / 2), w, H, boxstyle=f'round,pad=0,rounding_size={r}', mutation_aspect=11, color=C[si], lw=0))
                ax.add_patch(Rectangle((0, y - H / 2), min(w, r), H, color=C[si], lw=0))
            ax.text((v / vmax if v > 0 else 0) + 0.012, y, fmt(v) + unit, va='center', ha='left', fontsize=10.5, color=INK)
    ax.set_xlim(0, 1.18); ax.set_ylim(len(rows) - 0.45, -0.6)
    ax.set_xticks([]); ax.set_yticks([])
    for sp in ax.spines.values(): sp.set_visible(False)
    ax.plot([0, 0], [-0.2, len(rows) - 0.55], color=GRID, lw=1)
    ax.set_title(title, loc='left', fontsize=12.5, color=INK, pad=6)
fig.savefig(out, facecolor=SURFACE)
print('saved', out)
