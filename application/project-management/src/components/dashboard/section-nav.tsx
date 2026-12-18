export function SectionNav({ myWork, work, warnings, members }: { myWork?: boolean; work: number; warnings: number; members: number | null }) {
  const links = [
    ...(myWork ? [{ href: "#my-work", label: "내 할 일" }] : []),
    { href: "#charts", label: "차트" },
    { href: "#trace", label: "추적표" },
    { href: "#work", label: `작업 ${work}` },
    { href: "#warnings", label: `경고 ${warnings}` },
    { href: "#members", label: members !== null ? `멤버 ${members}` : "멤버" },
  ];
  return (
    <nav aria-label="섹션" className="sticky top-0 z-10 -mx-6 border-b bg-background/95 px-6 py-2 supports-backdrop-filter:backdrop-blur motion-reduce:bg-background">
      <ul className="flex gap-4 overflow-x-auto text-sm whitespace-nowrap">
        {links.map((l) => (
          <li key={l.href}>
            <a href={l.href} className="rounded-sm px-1 py-0.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
