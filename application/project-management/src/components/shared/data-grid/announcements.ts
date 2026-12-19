import type { Announcements } from "@dnd-kit/core";
import type { Translator } from "@/i18n/translate";

export function buildAnnouncements(labelOf: (id: string) => string, { t }: Pick<Translator, "t">): Announcements {
  const name = (id: string | number) => labelOf(String(id));
  return {
    onDragStart: ({ active }) => t("grid.announce.pickUp", { name: name(active.id) }),
    onDragOver: ({ active, over }) =>
      over
        ? t("grid.announce.over", { name: name(active.id), target: name(over.id) })
        : t("grid.announce.outside", { name: name(active.id) }),
    onDragEnd: ({ active, over }) =>
      over
        ? t("grid.announce.drop", { name: name(active.id), target: name(over.id) })
        : t("grid.announce.cancel", { name: name(active.id) }),
    onDragCancel: ({ active }) => t("grid.announce.cancel", { name: name(active.id) }),
  };
}
