import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { statusLabel } from "@/components/dashboard/status-labels";
import { docHrefIn } from "@/lib/pm/detail";
import type { MyWorkItem, MyWorkList } from "@/lib/pm/my-work";

const moreLink = (href: MyWorkList["moreHref"], repoPath: string) =>
  ({
    "board-me": `/repos/${repoPath}/board?assignee=me`,
    "board-testing": `/repos/${repoPath}/board?assignee=all`,
    reviews: `/repos/${repoPath}/reviews`,
    trace: "#trace",
  })[href];

function Item({ item, repoPath }: { item: MyWorkItem; repoPath: string }) {
  const href =
    item.href === "review"
      ? `/repos/${repoPath}/reviews/${encodeURIComponent(item.reviewId ?? "")}`
      : docHrefIn(repoPath, item.path);
  const label = statusLabel(item.status);
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <Link href={href} className="underline">
        {item.id} {item.title}
      </Link>
      {label ? (
        <StatusBadge tone={label.tone} icon={label.icon}>
          {label.label}
        </StatusBadge>
      ) : null}
      {item.meta ? <span className="text-muted-foreground">{item.meta}</span> : null}
    </li>
  );
}

export function MyWork({ lists, repoPath }: { lists: MyWorkList[]; repoPath: string }) {
  return (
    <section id="my-work" aria-labelledby="my-work-heading" className="flex scroll-mt-14 flex-col gap-3">
      <h2 id="my-work-heading" className="text-lg font-semibold">
        내 할 일
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {lists.map((list) => (
          <section key={list.role} aria-label={list.title} className="flex flex-col gap-2 rounded-lg border p-4">
            <h3 className="font-medium">{list.title}</h3>
            {list.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">할 일이 없습니다</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {list.items.map((item) => (
                  <Item key={`${item.href}:${item.reviewId ?? item.path}`} item={item} repoPath={repoPath} />
                ))}
              </ul>
            )}
            {list.more > 0 ? (
              <Link href={moreLink(list.moreHref, repoPath)} className="text-sm underline">
                외 {list.more}건 더 보기
              </Link>
            ) : null}
          </section>
        ))}
      </div>
    </section>
  );
}
