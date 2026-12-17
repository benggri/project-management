import type { Announcements } from "@dnd-kit/core";

export function buildAnnouncements(labelOf: (id: string) => string): Announcements {
  const name = (id: string | number) => labelOf(String(id));
  return {
    onDragStart: ({ active }) => `${name(active.id)} 열을 집었습니다.`,
    onDragOver: ({ active, over }) =>
      over ? `${name(active.id)} 열이 ${name(over.id)} 열 위치로 이동했습니다.` : `${name(active.id)} 열이 열 영역 밖에 있습니다.`,
    onDragEnd: ({ active, over }) =>
      over ? `${name(active.id)} 열을 ${name(over.id)} 열 위치에 놓았습니다.` : `${name(active.id)} 열 이동을 취소했습니다.`,
    onDragCancel: ({ active }) => `${name(active.id)} 열 이동을 취소했습니다.`,
  };
}
