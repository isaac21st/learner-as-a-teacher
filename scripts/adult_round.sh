#!/bin/zsh
# One round of adult-persona lessons: keep old phrases and exercises, replace the old practice talks with new ones
# written for an adult persona, then retrain and score each student. Run from anywhere:
#   zsh scripts/adult_round.sh en:r4 zh:r3
set -e
T=${0:A:h:h}; D=~/project_teacher_data; PY=~/project_tailor_data/finetune/venv/bin/python
launchctl bootout gui/$(id -u)/com.projecttailor.wordings 2>/dev/null || true   # free memory for the teacher
trap 'launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.projecttailor.wordings.plist 2>/dev/null; echo "wordings restarted"' EXIT
for job in "$@"; do
  L=${job%%:*}; R=${job##*:}
  echo "== $L: drop old talks"
  [ -f $D/data/basics_$L.before_adult.jsonl ] || cp $D/data/basics_$L.jsonl $D/data/basics_$L.before_adult.jsonl
  $PY - $D/data/basics_$L.before_adult.jsonl $D/data/basics_$L.jsonl <<'PYEOF'
import json, sys
rows = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8") if l.strip()]
with open(sys.argv[2], "w", encoding="utf-8") as f:
    for d in rows:
        d["talk"] = []
        f.write(json.dumps(d, ensure_ascii=False) + "\n")
print(len(rows), "old lessons kept without their talks")
PYEOF
  cd $T
  echo "== $L: teacher writes adult lessons"; $PY scripts/teach_basics.py write --lang $L --n 200 | tail -1
  echo "== $L: check"; $PY scripts/teach_basics.py check --lang $L
  echo "== $L: split"; $PY scripts/teach_basics.py split --lang $L
  N=$(( ($(wc -l < $D/data/train_basics_$L/train.jsonl) * 2 + 7) / 8 ))
  sed -E -e "s/^iters: [0-9]+/iters: $N/" -e "s/\[3.0e-5, [0-9]+, 1.0e-6\]/[3.0e-5, $N, 1.0e-6]/" \
      $D/configs/basics_${L}_r2.yaml > $D/configs/basics_${L}_$R.yaml
  echo "== $L: train basics_${L}_$R ($N steps)"
  (cd $D && $PY -m mlx_lm lora -c configs/basics_${L}_$R.yaml --data data/train_basics_$L \
      --adapter-path adapters/basics_${L}_$R > logs_train_${L}_$R.log 2>&1)
  grep -E "val" $D/logs_train_${L}_$R.log | sed 's/\x1b\[[0-9;]*m//g' | tail -4
  echo "== $L: score"; $PY scripts/eval_basics.py --lang $L --adapter adapters/basics_${L}_$R 2>&1 | tail -1
done
