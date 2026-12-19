# Technical Skills & Algorithm Implementation Guide (skills.md)

이 문서는 aSc TimeTables 수준의 자동 시간표 생성기와 조작 UI를 구현하기 위해 필요한 핵심 기술 스택 및 알고리즘 설계 명세다.

## 1. 시간표 자동 생성 엔진 (CSP + Metaheuristic)
단순 무작위 배치는 학교 규모가 커지면 실패하므로, 아래 **2단계 하이브리드 알고리즘**을 구현한다.

### 1단계: 휴리스틱 기반 초기 배치 (Constructive Heuristic)
* **MRV (Minimum Remaining Values):** 배치 가능한 슬롯 수가 가장 적은 `Card`부터 먼저 배치한다.
  * 우선순위: `3연강/2연강` > `특별실 필수` > `교사 2명 이상 공동수업` > `Time off 제약이 많은 교사/학급` > `일반 단일 수업`
* **Forward Checking:** 특정 카드를 슬롯에 배치했을 때 인접한 다른 카드의 가능 슬롯이 0개가 되면 즉시 백트래킹(Backtracking)한다.

### 2단계: 국소 탐색 및 최적화 (Local Search / Simulated Annealing / Kempe Chain)
* **미배치 카드 해결 (Ejection Chain / Repair):** 빈 슬롯에 들어갈 수 없는 카드가 남으면, 그 슬롯을 차지하고 있는 기존 카드를 다른 빈 슬롯으로 밀어내고(Swap/Shift) 연쇄적으로 해결한다.
* **Soft Constraint 최적화 (Simulated Annealing):**
  * Hard Constraint 위반이 0인 상태를 유지하면서, 두 카드의 위치를 교환(`Swap`)하거나 한 카드를 빈 슬롯으로 이동(`Move`)한다.
  * 총 벌점(Penalty Score)이 낮아지면 즉시 수락하고, 높아지더라도 초기에는 확률적으로 수락하여 지역 최적해(Local Optimum)에서 탈출한다.

## 2. 초고속 충돌 검사 자료구조 (O(1) Lookup)
수만~수백만 번의 시뮬레이션을 위해 문자열 비교 대신 정수 배열 또는 비트마스크(Bitmask / `Uint8Array`)를 사용한다.

```ts
// 예시: 빠른 점유 상태 체크 테이블
interface OccupancyMatrix {
  teacherBusy: Uint8Array;   // index = teacherIdx * totalSlots + slotIdx
  classBusy: Uint8Array;     // index = classIdx * totalSlots + slotIdx
  roomBusy: Uint8Array;      // index = roomIdx * totalSlots + slotIdx
}

function canPlaceCard(
  card: CompiledCard,
  startSlot: number,
  matrix: OccupancyMatrix,
  constraints: CompiledConstraints
): boolean {
  for (let offset = 0; offset < card.length; offset++) {
    const slot = startSlot + offset;
    // 1. Time off (Hard X) 체크
    if (constraints.isForbidden(card, slot)) return false;
    // 2. 교사, 학급, 교실 중복 체크 (O(1))
    for (const t of card.teacherIndices) {
      if (matrix.teacherBusy[t * totalSlots + slot] > 0) return false;
    }
    for (const c of card.classIndices) {
      if (matrix.classBusy[c * totalSlots + slot] > 0) return false;
    }
    if (card.roomIndex !== -1) {
      if (matrix.roomBusy[card.roomIndex * totalSlots + slot] > 0) return false;
    }
  }
  return true;
}
```

## 3. UI/UX 인터랙션 기술
* **Drag & Drop:**
  * HTML5 Native Drag API 또는 `@dnd-kit/core`를 사용해 부드러운 카드 이동 구현.
  * 드래그 중 마우스가 올라간(Hover) 셀이 유효하지 않은 경우, 툴팁으로 **충돌 이유**를 즉시 표시.
* **연강(Double/Triple) 카드 렌더링:**
  * CSS Grid `grid-column: span ${card.length}`를 사용해 가로로 병합된 카드로 시각적 직관성을 확보.
* **가상화 및 메모이제이션:**
  * 전체 학급 뷰(30학급 × 35교시 = 1,050셀)에서 드래그 시 전체 리렌더링을 막기 위해 `React.memo`와 셀 단위 상태 구독을 적용.

## 4. 데이터 직렬화 및 내보내기
* **JSON Import/Export:** 스키마 버전(`version: "1.0"`)을 포함해 하위 호환성 유지.
* **Excel/CSV Export:** UTF-8 BOM(`\uFEFF`)을 포함하여 한글이 Excel에서 깨지지 않도록 출력.
* **인쇄(Print View):** `@media print` CSS로 툴바와 트레이를 숨기고, A4 가로(Landscape) 용지에 학급별/교사별로 깔끔하게 페이지 나눔(`page-break-after: always`) 적용.