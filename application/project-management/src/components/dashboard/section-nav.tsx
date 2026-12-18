export function SectionNav({ myWork, work, warnings, members }: { myWork?: boolean; work: number; warnings: number; members: number | null }) {
  const links = [
    ...(myWork ? [{ href: "#my-work", label: "내 할 일" }] : []),
    { href: "#trace", label: "추적표" },
    { href: "#work", label: "작업", count: work },
    { href: "#charts", label: "차트" },
    { href: "#warnings", label: "경고", count: warnings },
    { href: "#members", label: "멤버", count: members },
  ];
  // top-24 on mobile sits below the app header and the sticky repo-menu row (both h-12).
  return (
    <nav aria-label="섹션" className="sticky top-24 md:top-12 z-10 -mx-6 border-b bg-background/95 px-6 py-2 supports-backdrop-filter:backdrop-blur motion-reduce:bg-background">
      <ul className="flex gap-2 overflow-x-auto text-sm whitespace-nowrap">
        {links.map((l) => (
          <li key={l.href}>
            <a href={l.href} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {l.label}
              {l.count != null && (
                <>
                  {" "}
                  <span className="font-mono tabular-nums">{l.count}</span>
                </>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
