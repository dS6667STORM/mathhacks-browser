#!/usr/bin/env bash
# Push this project to GitHub:  ./push.sh "what changed"
set -e
cd "$(dirname "$0")"
REPO="https://github.com/dS6667STORM/mathhacks-browser.git"
MSG="${1:-Update Math Hacks}"
[ -d .git ] || { git init -q; git branch -M main; }
git remote get-url origin >/dev/null 2>&1 && git remote set-url origin "$REPO" || git remote add origin "$REPO"
git add -A
git diff --cached --quiet && echo "Nothing new to commit." || git commit -m "$MSG"
git push -u origin "$(git branch --show-current)"
echo "Pushed to $REPO"
