#!/usr/bin/env bash
# 최신 게임 소스(Artifact 원본)를 배포용 index.html로 감싸요.
# 사용법: scripts/sync.sh [게임 소스 html 경로]
#   기본 경로: game/game.html  (Artifact에서 가져온 원본을 여기 넣어 두면 돼요)
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-game/game.html}"
mkdir -p game
[ "$SRC" != "game/game.html" ] && cp "$SRC" game/game.html

HASH=$(sha1sum game/game.html | cut -c1-7)
VERSION="$(date -u +%Y%m%d)-$HASH"

{
cat <<HEAD
<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="game-version" content="$VERSION">
<meta name="description" content="훈련하고, 오르고, 더 높은 그레이드로. 클라이밍 성장 웹 게임 클라이머 키우기.">
<meta property="og:title" content="클라이머 키우기">
<meta property="og:description" content="훈련하고, 오르고, 더 높은 그레이드로. V0부터 V9까지 내 클라이머를 키워 보세요.">
<meta property="og:type" content="website">
<meta name="theme-color" content="#1d6b86">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231d6b86'/%3E%3Cpath d='M5 26 13 11l5 8 4-5 6 12z' fill='%23fff'/%3E%3Ccircle cx='23' cy='8' r='3' fill='%23ff5a36'/%3E%3C/svg%3E">
<style>body{margin:0;-webkit-text-size-adjust:100%}</style>
<script src="analytics.js"></script>
</head>
<body>
HEAD
# Artifact 전용 태그는 빼고 본문만 넣어요
grep -v 'name="claude:' game/game.html
cat <<'TAIL'
</body>
</html>
TAIL
} > index.html

echo "index.html 생성 완료 (game-version $VERSION)"
