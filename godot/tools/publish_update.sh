#!/usr/bin/env bash
# 새 게임 데이터(PCK)를 원본 저장소(horror-game)의 public/godot/ 에 올릴 준비를 한다.
# 쓰는 법: tools/publish_update.sh <horror-game 폴더> "한국어 설명" "日本語の説明"
#   1) project.godot 의 geumeumgol/build 를 1 올린다
#   2) PCK를 뽑아 <horror-game>/public/godot/game-<build>.pck 로 두고 예전 PCK는 지운다
#   3) manifest.json(build, engine, sha256, size, notes)을 쓴다
# 그다음 horror-game 에서 커밋하고 머지하면(Render 배포) 다음 실행부터 모든 PC가 자동으로 받는다.
# 주의: 실행 파일(엔진) 버전이 바뀌거나 project.godot 설정(렌더링, 창 크기 등)이나 boot.gd 를 바꾼 경우는
#       PCK로 전달되지 않으니 exe/Mac 앱을 새로 배포해야 한다.
set -euo pipefail
REPO="${1:?horror-game 폴더 경로}"
NOTE_KO="${2:-}"
NOTE_JA="${3:-}"
GODOT="${GODOT:-godot}"
cd "$(dirname "$0")/.."
OLD=$(sed -n 's/^build=\([0-9]*\)/\1/p' project.godot)
NEW=$((OLD + 1))
sed -i.bak "s/^build=$OLD\$/build=$NEW/" project.godot && rm -f project.godot.bak
ENGINE=$("$GODOT" --version | sed -E 's/^([0-9]+\.[0-9]+).*/\1/')
OUT="$REPO/public/godot"
mkdir -p "$OUT"
rm -f "$OUT"/game-*.pck
"$GODOT" --headless --path . --export-pack "Windows Desktop" "$OUT/game-$NEW.pck"
SHA=$( (sha256sum "$OUT/game-$NEW.pck" 2>/dev/null || shasum -a 256 "$OUT/game-$NEW.pck") | cut -d' ' -f1)
SIZE=$(wc -c < "$OUT/game-$NEW.pck" | tr -d ' ')
NOTE_KO="$NOTE_KO" NOTE_JA="$NOTE_JA" node -e '
const [b, e, sha, size] = process.argv.slice(1);
const m = { build: +b, engine: e, pck: `/godot/game-${b}.pck`, sha256: sha, size: +size,
  notes: { ko: process.env.NOTE_KO, ja: process.env.NOTE_JA } };
require("fs").writeFileSync(process.argv[5], JSON.stringify(m, null, 2) + "\n");
' "$NEW" "$ENGINE" "$SHA" "$SIZE" "$OUT/manifest.json"
echo "build $OLD -> $NEW, $OUT/game-$NEW.pck ($SIZE bytes)"
