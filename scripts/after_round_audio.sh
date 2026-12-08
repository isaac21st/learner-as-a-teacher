#!/bin/zsh
# Waits for the role-play round to finish (it has the GPU), then records the Mandarin lines that are still missing
# audio (the Shanghai trip and the show-this cards). Run detached:
#   nohup zsh scripts/after_round_audio.sh > ~/project_teacher_data/after_round_audio.log 2>&1 &
T=${0:A:h:h}
while pgrep -f "scripts/roleplay_round.sh" >/dev/null; do sleep 60; done
echo "round finished $(date)"
cd $T && ~/project_tailor_data/finetune/venv/bin/python scripts/make_audio.py --lang zh 2>&1 | grep -v Warning | tail -3
echo "audio done $(date)"
