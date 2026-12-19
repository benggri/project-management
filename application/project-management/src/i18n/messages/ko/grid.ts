export const grid = {
  columnRole: "이동 가능한 열",
  instructions: "스페이스바로 열을 집고 좌우 화살표로 이동한 뒤 스페이스바로 놓습니다. Esc 키로 취소할 수 있습니다.",
  moveColumn: "열 이동: {label}",
  resetOrder: "열 순서 초기화",
  resetOrderFor: "{label} 열 순서 초기화",
  announce: {
    pickUp: "{name} 열을 집었습니다.",
    over: "{name} 열이 {target} 열 위치로 이동했습니다.",
    outside: "{name} 열이 열 영역 밖에 있습니다.",
    drop: "{name} 열을 {target} 열 위치에 놓았습니다.",
    cancel: "{name} 열 이동을 취소했습니다.",
  },
} as const;
