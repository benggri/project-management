"use client";

import Link from "next/link";
import type { HelpTipId } from "@/lib/help/sections";
import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import type { MessageKey } from "@/i18n/types";
import type { ComponentProps, ReactNode } from "react";
import { stringify } from "yaml";
import { LAYER_LABEL, STATUS_LABEL, statusLabel } from "@/components/dashboard/status-labels";
import { MarkdownView } from "@/components/editor/markdown-view";
import { LifecycleBanner } from "@/components/detail/lifecycle-banner";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { StatusBadge } from "@/components/shared/status-badge";
import { docHrefIn, type DocDetail, type DocRef } from "@/lib/pm/detail";
import { cn } from "@/lib/utils";

const FIELD_KEYS = new Set(["x-pm-requirement", "x-pm-requirements", "x-pm-tests", "x-pm-tasks"]);

const text = (v: unknown) => (typeof v === "string" ? v : null);

function docLabel(doc: DocDetail["doc"]): string {
  if (!doc.id) return doc.title ?? doc.path;
  return doc.title && doc.title !== doc.id ? `${doc.id} ${doc.title}` : doc.id;
}

function renderValue(v: unknown): string {
  if (v !== null && typeof v === "object") return stringify(v).trimEnd();
  return String(v);
}

function RefLink({ repoPath, doc }: Readonly<{ repoPath: string; doc: DocRef }>) {
  return (
    <Link href={docHrefIn(repoPath, doc.path)} className={cn("underline", doc.id && "font-mono text-[13px] font-medium tabular-nums")}>
      {doc.id ?? doc.title}
    </Link>
  );
}

function RefItem({ repoPath, doc }: Readonly<{ repoPath: string; doc: DocRef }>) {
  return (
    <li>
      <RefLink repoPath={repoPath} doc={doc} />
      {doc.id ? <span> {doc.title}</span> : null}
    </li>
  );
}

function Section({ title, tip, children }: Readonly<{ title: string; tip?: HelpTipId; children: ReactNode }>) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className="text-section font-semibold">{title}</h2>
        {tip ? <HelpTip tip={tip} /> : null}
      </div>
      {children}
    </section>
  );
}

function DocTitle({ doc }: Readonly<{ doc: DocDetail["doc"] }>) {
  if (!doc.id) return <>{docLabel(doc)}</>;
  return (
    <>
      <span className="font-mono tabular-nums">{doc.id}</span>
      {doc.title && doc.title !== doc.id ? ` ${doc.title}` : null}
    </>
  );
}

function LinkedBody({
  detail,
  repoPath,
  fieldLabel,
}: Readonly<{ detail: DocDetail; repoPath: string; fieldLabel: (f: string) => string }>) {
  const { t } = useT();
  const { outgoing, incoming, children, lifecycle } = detail;
  return (
    <div className="flex flex-col gap-3 text-sm">
      {outgoing.length > 0 ? (
        <div>
          <h3 className="font-medium">{t("detail.outgoing")}</h3>
          {outgoing.map((o) => (
            <div key={o.field} className="mt-1">
              <p className="text-muted-foreground">{fieldLabel(o.field)}</p>
              <ul className="list-disc pl-5">
                {o.links.map((l, idx) =>
                  l.target ? (
                    <RefItem key={`${idx}:${l.raw}`} repoPath={repoPath} doc={l.target} />
                  ) : (
                    <li key={`${idx}:${l.raw}`}>
                      <code>{l.raw}</code> <span className="text-muted-foreground">{t("detail.broken")}</span>
                    </li>
                  ),
                )}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      {incoming.length > 0 ? (
        <div>
          <h3 className="font-medium">{t("detail.incoming")}</h3>
          {incoming.map((i) => (
            <div key={i.field} className="mt-1">
              <p className="text-muted-foreground">{fieldLabel(i.field)}</p>
              <ul className="list-disc pl-5">
                {i.sources.map((s) => (
                  <RefItem key={s.path} repoPath={repoPath} doc={s} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      {lifecycle.replaces.length > 0 ? (
        <div>
          <h3 className="font-medium">{t("detail.replaces")}</h3>
          <ul className="list-disc pl-5">
            {lifecycle.replaces.map((r) => (
              <RefItem key={r.path} repoPath={repoPath} doc={r} />
            ))}
          </ul>
        </div>
      ) : null}
      {children.length > 0 ? (
        <div>
          <h3 className="font-medium">{t("detail.children")}</h3>
          <ul className="list-disc pl-5">
            {children.map((c) => (
              <RefItem key={c.path} repoPath={repoPath} doc={c} />
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function DocDetailView({
  detail,
  repoPath,
  actions,
  pending = null,
  reviewHref = null,
}: Readonly<{
  detail: DocDetail;
  repoPath: string;
  actions?: ReactNode;
  pending?: ComponentProps<typeof LifecycleBanner>["pending"];
  reviewHref?: string | null;
}>) {
  const { t } = useT();
  const fieldLabel = (f: string) => {
    const name = FIELD_KEYS.has(f) ? t(`detail.field.${f}` as MessageKey) : f;
    return `${name} (${f})`;
  };
  const { doc, ancestors, computedStatus, outgoing, incoming, children, external, warnings } = detail;
  const shownStatus = computedStatus ?? doc.status;
  const badge = statusLabel(shownStatus);
  const assignee = text(doc.fields["x-pm-assignee"]);
  const layer = text(doc.fields["x-pm-layer"]);
  const { lifecycle } = detail;
  const hasLinks = outgoing.length > 0 || incoming.length > 0 || children.length > 0 || lifecycle.replaces.length > 0;

  return (
    <article className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        {ancestors.length > 0 ? (
          <nav
            aria-label={t("detail.breadcrumb")}
            className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground"
          >
            {ancestors.map((a) => (
              <span key={a.path} className="flex items-center gap-1">
                <RefLink repoPath={repoPath} doc={a} />
                {a.id && a.title !== a.id ? <span>{" "}{a.title}</span> : null}
                <span aria-hidden>▸</span>
              </span>
            ))}
            <span>
              <DocTitle doc={doc} />
            </span>
          </nav>
        ) : null}
        <div className="flex items-center gap-2">
          <h1 className="text-title font-semibold">
            <DocTitle doc={doc} />
          </h1>
          <PageHelp section="screen-doc" page={t("detail.page")} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <dl className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex gap-1">
              <dt className="text-muted-foreground">{t("detail.type")}</dt>
              <dd>{doc.type}</dd>
            </div>
            {assignee ? (
              <div className="flex gap-1">
                <dt className="text-muted-foreground">{t("forms.assignee")}</dt>
                <dd>{assignee}</dd>
              </div>
            ) : null}
            {layer ? (
              <div className="flex gap-1">
                <dt className="text-muted-foreground">{t("forms.layer")}</dt>
                <dd>
                  <MsgText msg={LAYER_LABEL[layer] ?? layer} />
                </dd>
              </div>
            ) : null}
          </dl>
          {shownStatus ? (
            <span className="flex items-center gap-1">
              <StatusBadge tone={(badge ?? STATUS_LABEL.none).tone} icon={(badge ?? STATUS_LABEL.none).icon}>
                <MsgText msg={badge?.label ?? shownStatus} />
              </StatusBadge>
              {computedStatus ? <span className="text-muted-foreground">{t("detail.computed")}</span> : null}
            </span>
          ) : null}
          {doc.review ? (
            <a href={doc.review.url} target="_blank" rel="noreferrer" className="underline">
              {t("detail.reviewing", { id: doc.review.changeRequestId })}
            </a>
          ) : null}
        </div>
        <LifecycleBanner lifecycle={lifecycle} pending={pending} repoPath={repoPath} reviewHref={reviewHref} />
        {actions}
      </header>

      <MarkdownView source={doc.body} demoteHeadings />

      <Section title="front-matter">
        <table className="w-full border-collapse text-sm">
          <tbody>
            {Object.entries(doc.fields).map(([key, value]) => (
              <tr key={key} className="border-b align-top">
                <th scope="row" className="w-48 py-1.5 pr-3 text-left align-top font-mono text-xs font-normal text-muted-foreground">
                  {key}
                </th>
                <td className="py-1.5">
                  <pre className="whitespace-pre-wrap font-mono text-[13px]">{renderValue(value)}</pre>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title={t("detail.linked")} tip="doc-trace">
        {hasLinks ? (
          <LinkedBody detail={detail} repoPath={repoPath} fieldLabel={fieldLabel} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("detail.noLinks")}</p>
        )}
      </Section>

      <Section title={t("detail.issuePr")}>
        {external.length > 0 || doc.review ? (
          <ul className="flex flex-col gap-1 text-sm">
            {external.map((e) => (
              <li key={e.label}>
                {e.label}:{" "}
                <a href={e.url} target="_blank" rel="noreferrer" className="break-all underline">
                  {e.url} ↗
                </a>
              </li>
            ))}
            {doc.review ? (
              <li>
                <a href={doc.review.url} target="_blank" rel="noreferrer" className="underline">
                  PR #{doc.review.changeRequestId} ↗
                </a>
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("detail.noIssuePr")}</p>
        )}
      </Section>

      <Section title={t("detail.warnings")}>
        {warnings.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {warnings.map((w, i) => (
              <li key={`${i}:${JSON.stringify(w)}`} className="rounded-md border p-2">
                <MsgText msg={w} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("detail.noWarnings")}</p>
        )}
      </Section>
    </article>
  );
}
