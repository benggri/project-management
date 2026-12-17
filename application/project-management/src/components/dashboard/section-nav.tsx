export function SectionNav({ warnings, members }: { warnings: number; members: number | null }) {
  const links = [
    { href: "#trace", label: "추적표" },
    { href: "#warnings", label: `경고 ${warnings}` },
    ...(members !== null ? [{ href: "#members", label: `멤버 ${members}` }] : []),
  ];
  return (
    <nav aria-label="섹션" className="sticky top-0 z-10 -mx-6 border-b bg-background/95 px-6 py-2 backdrop-blur">
      <ul className="flex gap-4 text-sm">
        {links.map((l) => (
          <li key={l.href}>
            <a href={l.href} className="rounded px-1 py-0.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
