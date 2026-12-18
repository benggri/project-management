import { buttonVariants } from "@/components/shared/ui";

export function InstallLink({
  href,
  button = false,
  label = "App 설치하기",
}: {
  href: string;
  button?: boolean;
  label?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={button ? buttonVariants({ variant: "outline" }) : "underline underline-offset-4"}
    >
      {label} ↗
    </a>
  );
}
