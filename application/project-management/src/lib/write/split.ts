import { isRetired } from "@/lib/pm/lifecycle";
import { can } from "@/lib/pm/permissions";
import { createDocument } from "@/lib/pm/okf-write";
import { nextDocId, newDocPath } from "@/lib/pm/ids";
import { VcsAuthError, VcsChangeRequestPartialError, VcsConflictError, type VcsClient } from "@/lib/vcs";
import { withNumberingRetry } from "./direct";
import { branchLink, branchName, contentT, discardBranch, permissionContext, reviewPath, validateTitleBody, type RepoState } from "./context";
import { PARTIAL_MESSAGE, forbidden, invalid, koText, toWriteError, type ResultLink, type WriteResult } from "./result";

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

export async function splitRequirement(
  vcs: VcsClient,
  state: RepoState,
  input: { reqPath: string; items: SplitItem[] },
): Promise<SplitOutcome> {
  const { ref, repo, viewer } = state;
  const reject = (error: WriteResult): SplitOutcome => ({ results: [], error });
  const d = can("requirement.split", permissionContext(state));
  if (!d.allowed) return reject(forbidden(d.reason));
  const req = state.docs.find((doc) => doc.path === input.reqPath);
  if (!req || req.type !== "requirement" || isRetired(req)) return reject(invalid("원본 요구사항을 찾을 수 없습니다"));
  if (req.status !== "accepted") return reject(invalid("수락된 요구사항만 분리할 수 있습니다"));
  if (input.items.length < 1 || input.items.length > MAX_SPLIT_ITEMS) {
    return reject(invalid(`항목은 1~${MAX_SPLIT_ITEMS}개여야 합니다`));
  }
  const items = input.items.map((i) => ({ ...i, title: i.title.trim() }));
  for (const [n, item] of items.entries()) {
    const problem = validateTitleBody(item.title, item.body);
    if (problem) return reject(invalid(`항목 ${n + 1}: ${koText(problem)}`));
  }

  const head = await vcs.getBranchHead(ref, repo.defaultBranch).catch((e) => e);
  if (head instanceof Error) return reject(toWriteError(head));
  if (!head) return reject(invalid("기본 브랜치를 찾을 수 없습니다"));
  try {
    await vcs.ensureLabels(ref, ["pm:requirement"]);
  } catch (e) {
    return reject(toWriteError(e));
  }

  const reqId = req.id ?? req.path;
  const reqLink = `/requirements/${req.path.split("/").pop()}`;
  const issue = typeof req.fields["x-pm-issue"] === "string" ? req.fields["x-pm-issue"] : undefined;
  const used = [...state.allDocPaths];
  const results: SplitOutcome["results"] = [];

  for (const item of items) {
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
          await vcs.commitFiles(ref, branch, { message: contentT(state).t("content.splitCommit", { id }), files: [{ path, content, baseBlobSha: null }] });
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
        const pr = await vcs.createChangeRequest(ref, {
          head: branch,
          base: repo.defaultBranch,
          title: `[${id}] ${item.title}`,
          body: `${contentT(state).t("content.splitSource", { id: reqId })}${issue ? `\n${issue}` : ""}`,
          labels: ["pm:requirement"],
        });
        results.push({
          item,
          result: {
            ok: true,
            message: `${id} 변경 요청을 만들었습니다`,
            links: [{ label: "PR", url: pr.url }],
            redirectTo: reviewPath(ref, pr.id),
          },
        });
      } catch (e) {
        if (e instanceof VcsAuthError) throw e;
        if (e instanceof VcsChangeRequestPartialError) created.push({ label: "PR", url: e.changeRequest.url });
        console.error(`split partial failure for ${id}`, e);
        results.push({ item, result: { ok: false, code: "partial", message: PARTIAL_MESSAGE(id), links: created } });
      }
    } catch (e) {
      if (e instanceof VcsAuthError) throw e;
      let result: WriteResult;
      try {
        result = toWriteError(e, created);
      } catch {
        console.error(`split failure for ${id || item.title}`, e);
        result = { ok: false, code: "partial", message: `${id || item.title} 등록에 실패했습니다. 서버 로그를 확인하세요.`, links: created };
      }
      results.push({ item, result });
    }
  }
  return { results };
}
