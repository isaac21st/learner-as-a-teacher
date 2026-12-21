#!/bin/zsh
# Role-play round: the teacher writes and checks role-plays, the live student is scored on role-play first, then a
# candidate student is trained on its old lessons plus the role-plays and scored the same way (role-play and the
# basics test). The candidate goes in adapters/candidate_<lang>_rp so the app keeps using the live one until we
# decide. Run from anywhere:
#   zsh scripts/roleplay_round.sh en:basics_en_r4 zh:basics_zh_r2
set -e -o pipefail   # a crash inside a piped step must stop the round (an out-of-memory once slipped through)
T=${0:A:h:h}; D=~/project_teacher_data; PY=~/project_tailor_data/finetune/venv/bin/python
launchctl bootout gui/$(id -u)/com.projecttailor.wordings 2>/dev/null || true   # free memory for the teacher
trap 'launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.projecttailor.wordings.plist 2>/dev/null; echo "wordings restarted"' EXIT
cd $T
for job in "$@"; do
  L=${job%%:*}; LIVE=${job##*:}
  # tops the file up to N role-plays, so a stopped round can carry on where it left off
  HAVE=$( [ -f $D/data/roleplay_$L.jsonl ] && wc -l < $D/data/roleplay_$L.jsonl || echo 0 )
  NEED=$(( ${N:-400} - HAVE ))
  echo "== $L: teacher writes role-plays ($HAVE already, $NEED to go)"
  if [ $NEED -gt 0 ]; then
    $PY scripts/teach_roleplay.py write --lang $L --n $NEED --seed $(( 5 + HAVE )) 2>&1 | grep -v Warning | tail -1
  fi
  if [ -n "$RESUME" ] && [ -f $D/data/train_rp_$L/train.jsonl ]; then
    echo "== $L: role-plays, checks, score and training data already done: straight to training"
  else
  echo "== $L: check"; $PY scripts/teach_roleplay.py check --lang $L 2>&1 | grep -v Warning | tail -1
  echo "== $L: split"; $PY scripts/teach_roleplay.py split --lang $L 2>&1 | grep -v Warning | tail -1
  echo "== $L: role-play score, live student $LIVE"
  $PY scripts/teach_roleplay.py eval --lang $L --adapter adapters/$LIVE 2>&1 | grep -v Warning | tail -1

  echo "== $L: training data = the live student's own lessons + role-plays"
  $PY - $L $LIVE <<'PYEOF'
import json, random, sys
from pathlib import Path
sys.path.insert(0, "scripts")
L, live = sys.argv[1], sys.argv[2]
D = Path.home() / "project_teacher_data"
base = D / "data" / f"train_basics_{L}"
if L == "zh" and live == "basics_zh_r2":
    # the live Mandarin student learned from the lessons before the adult round: split those again (same seed)
    import teach_basics
    from argparse import Namespace
    teach_basics.path = lambda code: D / "data" / f"basics_{code}.before_adult.jsonl"
    keep = {n: (base / n).read_text(encoding="utf-8") for n in ("train.jsonl", "valid.jsonl")}
    teach_basics.cmd_split(Namespace(lang=L))
    old = {n: (base / n).read_text(encoding="utf-8") for n in keep}
    for n, t in keep.items():  # leave the adult-round split as it was
        (base / n).write_text(t, encoding="utf-8")
else:
    old = {n: (base / n).read_text(encoding="utf-8") for n in ("train.jsonl", "valid.jsonl")}
rp = (D / "data" / f"roleplay_{L}_rows.jsonl").read_text(encoding="utf-8").splitlines()
rnd = random.Random(3)
rnd.shuffle(rp)
nv = max(20, len(rp) // 12)
out = D / "data" / f"train_rp_{L}"
out.mkdir(exist_ok=True)
for n, extra in (("train.jsonl", rp[nv:]), ("valid.jsonl", rp[:nv])):
    rows = [l for l in old[n].splitlines() if l.strip()] + extra
    rnd.shuffle(rows)
    (out / n).write_text("\n".join(rows) + "\n", encoding="utf-8")
    print(n, len(rows), "rows (", len(extra), "role-play )")
PYEOF
  fi
  STEPS=$(( ($(wc -l < $D/data/train_rp_$L/train.jsonl) * 2 + 7) / 8 ))
  sed -E -e "s/^iters: [0-9]+/iters: $STEPS/" -e "s/\[3.0e-5, [0-9]+, 1.0e-6\]/[3.0e-5, $STEPS, 1.0e-6]/" -e "s/^max_seq_length: [0-9]+/max_seq_length: 1024/" -e "s/^grad_checkpoint: false/grad_checkpoint: true/" \
      $D/configs/basics_${L}_r2.yaml > $D/configs/candidate_${L}_rp.yaml
  echo "== $L: train candidate_${L}_rp ($STEPS steps)"
  rm -rf $D/adapters/candidate_${L}_rp
  (cd $D && $PY -m mlx_lm lora -c configs/candidate_${L}_rp.yaml --data data/train_rp_$L \
      --adapter-path adapters/candidate_${L}_rp > logs_train_${L}_rp.log 2>&1)
  grep -E "val" $D/logs_train_${L}_rp.log | sed 's/\x1b\[[0-9;]*m//g' | tail -3
  echo "== $L: scores, candidate"
  $PY scripts/teach_roleplay.py eval --lang $L --adapter adapters/candidate_${L}_rp 2>&1 | grep -v Warning | tail -1
  $PY scripts/eval_basics.py --lang $L --adapter adapters/candidate_${L}_rp 2>&1 | tail -1
  echo "== $L: basics, live (for comparison)"
  $PY scripts/eval_basics.py --lang $L --adapter adapters/$LIVE 2>&1 | tail -1
done
