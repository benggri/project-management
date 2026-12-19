import { msg } from "@/i18n/types";
import { isRetired } from "@/lib/pm/lifecycle";
import { can } from "@/lib/pm/permissions";
import { createDocument } from "@/lib/pm/okf-write";
import { nextDocId, newDocPath } from "@/lib/pm/ids";
import { VcsAuthError, VcsChangeRequestPartialError, VcsConflictError, type VcsClient } from "@/lib/vcs";
import { withNumberingRetry } from "./direct";
import {
  branchLink,
  branchName,
  contentT,
  discardBranch,
  permissionContext,
  reviewPath,
  validateTitleBody,
  type RepoState,
} from "./context";
import { PARTIAL_MESSAGE, forbidden, invalid, toWriteError, type ResultLink, type WriteResult } from "./result";

export interface SplitItem {
  kind: "FR" | "NFR";
  title: string;
  body: string;
}

export const MAX_SPLIT_ITEMS = 20;
const TYPE_OF = { FR: "functional-requirement", NFR: "non-functional-requirement" } as const;

export interface SplitOutcome {
  results: { item: SplitItem; result: WriteResult }[];
  // 항목을 시작하기 전에 거절된 경우(권한·상태·입력 오류)
  error?: WriteResult;
}

type SplitCtx = {
  vcs: VcsClient;
  state: RepoState;
  head: string;
  reqId: string;
  reqLink: string;
  issue: string | undefined;
  used: string[];
};

function checkSplit(state: RepoState, input: { reqPath: string; items: SplitItem[] }) {
  const d = can("requirement.split", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const req = state.docs.find((doc) => doc.path === input.reqPath);
  if (req?.type !== "requirement" || isRetired(req)) return invalid(msg("write.split.sourceNotFound"));
  if (req.status !== "accepted") return invalid(msg("write.split.notAccepted"));
  if (input.items.length < 1 || input.items.length > MAX_SPLIT_ITEMS) {
    return invalid(msg("write.split.itemCount", { max: String(MAX_SPLIT_ITEMS) }));
  }
  const items = input.items.map((i) => ({ ...i, title: i.title.trim() }));
  for (const [n, item] of items.entries()) {
    const problem = validateTitleBody(item.title, item.body);
    if (problem) return invalid(msg("write.split.itemProblem", { n: String(n + 1), problem }));
  }
  return { req, items };
}

async function splitOne(c: SplitCtx, item: SplitItem): Promise<WriteResult> {
  const { vcs, state, head, reqId, reqLink, issue, used } = c;
  const { ref, repo, viewer } = state;
  const created: ResultLink[] = [];
  let id = "";
  try {
    let path = "";
    let branch = "";
    await withNumberingRetry(async () => {
      created.length = 0;
      id = nextDocId(item.kind, used);
      path = newDocPath(item.kind, id, item.title);
      branch = branchName(id);
      const content = createDocument(
        [
          ["type", TYPE_OF[item.kind]],
          ["title", item.title],
          ["x-pm-status", "in-review"],
          ["x-pm-author", viewer.login],
          ["x-pm-requirement", reqLink],
          ["x-pm-issue", issue],
        ],
        item.body,
      );
      try {
        // 이미 존재하는 경로는 브랜치를 만들기 전에 걸러 고아 브랜치를 남기지 않는다.
        if (await vcs.readFile(ref, repo.defaultBranch, path)) throw new VcsConflictError("path exists");
        await vcs.createBranch(ref, branch, head);
        created.push(branchLink(ref, branch));
        await vcs.commitFiles(
          ref,
          branch,
          { message: contentT(state).t("content.splitCommit", { id }), files: [{ path, content, baseBlobSha: null }] },
        );
      } catch (e) {
        if (created.length > 0) {
          await discardBranch(vcs, ref, branch, repo.defaultBranch);
          created.length = 0;
        }
        throw e;
      }
    }, { isConflict: (e) => e instanceof VcsConflictError, onRetry: () => used.push(path) });
    used.push(path);
    try {
      const sourceNote = contentT(state).t("content.splitSource", { id: reqId });
      const pr = await vcs.createChangeRequest(ref, {
        head: branch,
        base: repo.defaultBranch,
        title: `[${id}] ${item.title}`,
        body: issue ? `${sourceNote}\n${issue}` : sourceNote,
        labels: ["pm:requirement"],
      });
      return {
        ok: true,
        message: msg("write.split.created", { id }),
        links: [{ label: "PR", url: pr.url }],
        redirectTo: reviewPath(ref, pr.id),
      };
    } catch (e) {
      if (e instanceof VcsAuthError) throw e;
      if (e instanceof VcsChangeRequestPartialError) created.push({ label: "PR", url: e.changeRequest.url });
      console.error(`split partial failure for ${id}`, e);
      return { ok: false, code: "partial", message: PARTIAL_MESSAGE(id), links: created };
    }
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    try {
      return toWriteError(e, created);
    } catch {
      console.error(`split failure for ${id || item.title}`, e);
      return {
        ok: false,
        code: "partial",
        message: msg("write.split.failedSeeLog", { what: id || item.title }),
        links: created,
      };
    }
  }
}

export async function splitRequirement(
  vcs: VcsClient,
  state: RepoState,
  input: { reqPath: string; items: SplitItem[] },
): Promise<SplitOutcome> {
  const { ref, repo } = state;
  const reject = (error: WriteResult): SplitOutcome => ({ results: [], error });
  const checked = checkSplit(state, input);
  if ("ok" in checked) return reject(checked);
  const { req, items } = checked;

  const head = await vcs.getBranchHead(ref, repo.defaultBranch).catch((e) => e);
  if (head instanceof Error) return reject(toWriteError(head));
  if (!head) return reject(invalid(msg("write.noDefaultBranch")));
  try {
    await vcs.ensureLabels(ref, ["pm:requirement"]);
  } catch (e) {
    return reject(toWriteError(e));
  }

  const issueField = req.fields["x-pm-issue"];
  const c: SplitCtx = {
    vcs,
    state,
    head,
    reqId: req.id ?? req.path,
    reqLink: `/requirements/${req.path.split("/").pop()}`,
    issue: typeof issueField === "string" ? issueField : undefined,
    used: [...state.allDocPaths],
  };
  const results: SplitOutcome["results"] = [];
  for (const item of items) results.push({ item, result: await splitOne(c, item) });
  return { results };
}
