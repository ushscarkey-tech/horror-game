# 그믐골 마을 지도 (블렌더 작업용)

게임 코드(`server/map.js`, `public/world.js`)에서 그대로 뽑은 지도다. 손으로 옮겨 그린 것이 아니라 게임이 실제로 쓰는 값이다.
다시 만들려면 게임 서버를 켜고 `python3 tools/export_map.py --url http://localhost:3000 --seed 1`.

## 파일

| 파일 | 내용 |
|---|---|
| `geumeumgol_map.png` | 측량 지도 그림. 1m = 25px, 1m/5m/10m 격자, 모든 물체에 좌표·크기·번호 |
| `geumeumgol_map.svg` | 같은 지도(벡터). 확대해도 깨지지 않는다. 충돌 범위는 `id="colliders"` 그룹 |
| `geumeumgol_map.json` | 모든 배치와 치수. 블렌더 MCP에 넘길 기준 자료 |
| `geumeumgol_village.glb` | 지금 게임 마을 3D 모형(텍스처 포함). 블렌더 File > Import > glTF 2.0 |

## 좌표

- 단위는 미터. 마을은 120m × 120m.
- **게임 좌표**: x 동쪽(0~120), y 남쪽(0~120), 높이 h. 지도 그림과 JSON의 `x`, `y`가 이것.
- **블렌더 좌표**: `X = x`, `Y = -y`, `Z = h`. 마을은 X 0~120, Y -120~0. 북쪽이 블렌더 +Y.
  glb를 블렌더로 가져오면 이 좌표에 그대로 놓인다. JSON의 `location`, `rotation_euler`(XYZ, 라디안), `scale`, `*_blender`도 이 좌표다.
- 땅 높이는 모두 0(평지). 굴 바위만 0.6m 아래로 묻혀 있다.

## JSON 구성

- `semantic`: 게임 규칙에 쓰는 배치
  - `ground`(마을 땅, 바깥 숲 바닥, 북쪽 숲 다각형, 개울 동쪽 갈 수 없는 곳), `yard`(중앙 마당)
  - `paths`(P0~P14, 폭 2.4, 꺾이는 점 목록, 숲길 여부, 길이), `stream`(폭 5.2, 중심선 점)
  - `buildings`(9채: 바닥 사각형, 기와/초가, 용마루 방향, 기단 0.6 + 벽 3 + 지붕 높이, 처마 내밈, 남쪽 창호문, 마루 위치·크기·높이, 불 켜진 집)
  - `walls`(W0~W8: 흙담 두께 0.5·높이 2.2·위에 기와, 돌담 두께 0.9·높이 1.2, 꼭짓점과 조각별 길이·각도), `gates`(담장 사이 문과 폭), `fence`(싸리 울타리)
  - `dangsan_tree`, `shrine`(호식총 터), `well`, `clue_board`, `caves`(호랑이 굴 두 곳, 감옥, 구출 구역), `jangseung`, `entrance`
  - `human_starts`(20), `ghost_starts`(5), `lamps`(L0~L7), `tools`(도구 5종 × 후보지 3곳, ① 기본), `herb_spots`(E0~E5)
  - `hiding_spots`(H0~H48: 덤불, 짚더미, 장독, 마루), `bushes`, `haystacks`, `jangdok`
  - `trees`(T번호별 위치와 크기, 마을 안/밖), `colliders`(실제 충돌 원·사각형·선분), `grass_blades`(풀 개수)
- `scene_objects`: 장면의 단일 물체(건물, 우물, 굴 바위, 장승, 등불 기둥 등)의 위치·회전·크기·실제 경계 상자·색과 부품 목록
- `instanced`: 여러 개 찍힌 물체(소나무 줄기와 잎, 덤불 덩어리, 짚더미, 항아리, 개울가 돌, 굴 바위, 울타리 기둥, 풀 등)의 개별 위치·회전·크기·색

## 블렌더 MCP에 맡길 때

1. `geumeumgol_village.glb`를 먼저 가져와 기준 모형(참고용 컬렉션)으로 두고, 그 위에 새 모델을 겹쳐 만들게 하면 위치가 어긋나지 않는다.
2. 배치는 `geumeumgol_map.json`의 `semantic` 값을 그대로 쓰게 한다. 게임 판정(충돌, 숨을 곳, 상호작용 반경)이 이 값에 맞춰져 있으므로, 건물 바닥 사각형, 담장 선, 문 폭, 숨을 곳 위치는 바꾸지 않는 것이 좋다.
3. 모양(지붕 곡선, 나무, 바위 등)은 자유롭게 바꿔도 된다. 경계 상자(`world_bbox`)를 크게 벗어나면 충돌과 어긋날 수 있다.
4. 장식(숲 나무, 덤불 덩어리, 돌 위치)은 seed에 따라 달라진다. 이 파일은 seed 1 기준.

예시 요청:
> geumeumgol_map.json을 읽어. 블렌더 좌표(X = x, Y = -y, Z = 높이)로 semantic.buildings의 9채를 바닥 사각형 그대로 세우고, 기와집은 기와지붕·회벽, 초가는 둥근 짚 지붕·흙벽으로 만들어. 남쪽(-Y 쪽) 벽에 창호문, maru가 있으면 남쪽에 마루(높이 0.5, 깊이 1.4)를 붙여. 다음으로 walls를 두께·높이대로, gates 자리는 비워 둬.
