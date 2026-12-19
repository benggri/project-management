import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

type HeadingProps = React.ComponentProps<"h2">;
const DEMOTED = {
  h1: ({ children }: HeadingProps) => <h2>{children}</h2>,
  h2: ({ children }: HeadingProps) => <h3>{children}</h3>,
  h3: ({ children }: HeadingProps) => <h4>{children}</h4>,
  h4: ({ children }: HeadingProps) => <h5>{children}</h5>,
  h5: ({ children }: HeadingProps) => <h6>{children}</h6>,
};

export function MarkdownView({ source, demoteHeadings = false }: Readonly<{
  source: string;
  demoteHeadings?: boolean;
}>) {
  return (
    <div className="flex flex-col gap-3 text-[15px]/[26px] [&_a]:text-primary [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:bg-muted [&_pre]:p-3 [&_table]:border-collapse [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc [&_ul]:pl-5">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml components={demoteHeadings ? DEMOTED : undefined}>
        {source}
      </Markdown>
    </div>
  );
}
