import { getT } from "@/i18n/server";

export default async function DocNotFound() {
  const { t } = await getT();
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-title font-semibold">{t("shell.docNotFound.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("shell.docNotFound.description")}</p>
    </div>
  );
}
