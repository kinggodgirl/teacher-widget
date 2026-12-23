// 저장해 둔 창 위치가 지금 모니터 안에 있는지 보고, 없으면 주 모니터 오른쪽 위로 (메인 프로세스)
// 빔프로젝터나 두 번째 모니터에 두었다가 선을 빼면 위젯이 안 보이던 문제를 막습니다.
const GAP = 20;
const GRAB = { width: 60, height: 30 }; // 위 막대가 이만큼은 보여야 마우스로 끌 수 있음

const defaultBounds = (wa, width = 380, height = 560) => ({ x: wa.x + wa.width - width - GAP, y: wa.y + GAP, width, height });

function fitBounds(b, workAreas, primary) {
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return defaultBounds(primary);
  const reachable = workAreas.some((wa) => Math.min(b.x + b.width, wa.x + wa.width) - Math.max(b.x, wa.x) >= GRAB.width
    && b.y >= wa.y - GRAB.height / 2 && b.y + GRAB.height <= wa.y + wa.height);
  if (reachable) return b;
  return defaultBounds(primary, Math.min(b.width, primary.width - GAP * 2), Math.min(b.height, primary.height - GAP * 2));
}

module.exports = { fitBounds, defaultBounds };
