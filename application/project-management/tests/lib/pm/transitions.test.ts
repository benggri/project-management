import { tr } from "../../helpers/i18n";
import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/pm/members";
import { canTransition, finalStatus, type BoardType } from "@/lib/pm/transitions";

const OK = { allowed: true, via: "user" };
const no = (reason: string) => ({ allowed: false, reason });
const t = (type: BoardType, from: string | null, to: string, roles: Role[], assignee: string | null = "dev1", viewer = "dev1") =>
  canTransition({ type, from, to, assignee, viewer, roles });

describe("canTransition", () => {
  it("finalStatus", () => {
    expect([finalStatus("task"), finalStatus("bug"), finalStatus("ops-task")]).toEqual(["done", "closed", null]);
  });
  it("developer assignee moves task todo→testing and testing→review", () => {
    expect(t("task", "todo", "testing", ["developer"])).toEqual(OK);
    expect(t("task", "testing", "review", ["developer"])).toEqual(OK);
  });
  it("developer cannot finish task", () => {
    expect(tr(t("task", "testing", "done", ["developer"]))).toEqual(no("완료(done) 전환은 qa만 할 수 있습니다"));
    expect(tr(t("task", "testing", "done", ["manager"]))).toEqual(no("완료(done) 전환은 qa만 할 수 있습니다"));
  });
  it("qa finishes only from testing", () => {
    expect(t("task", "testing", "done", ["qa"], null)).toEqual(OK);
    expect(tr(t("task", "review", "done", ["qa"], null))).toEqual(no("테스트(testing) 상태에서만 완료할 수 있습니다"));
  });
  it("qa reopens done only to in-progress", () => {
    expect(t("task", "done", "in-progress", ["qa"], null)).toEqual(OK);
    expect(tr(t("task", "done", "todo", ["qa"], null))).toEqual(no("다시 열기는 진행 중(in-progress)으로만 할 수 있습니다"));
    expect(tr(t("task", "done", "in-progress", ["developer"]))).toEqual(no("다시 열기는 qa만 할 수 있습니다"));
  });
  it("qa sends testing back to in-progress without assignment", () => {
    expect(t("task", "testing", "in-progress", ["qa"], null)).toEqual(OK);
    expect(t("bug", "testing", "in-progress", ["qa"], null)).toEqual(OK);
  });
  it("qa cannot move todo→in-progress unassigned", () => {
    expect(tr(t("task", "todo", "in-progress", ["qa"], null))).toEqual(no("담당자가 없는 항목은 manager만 바꿀 수 있습니다"));
  });
  it("bug closed only by qa from testing", () => {
    expect(tr(t("bug", "testing", "closed", ["developer"]))).toEqual(no("닫기(closed) 전환은 qa만 할 수 있습니다"));
    expect(t("bug", "testing", "closed", ["qa"], null)).toEqual(OK);
    expect(tr(t("bug", "open", "closed", ["qa"], null))).toEqual(no("테스트(testing) 상태에서만 닫을 수 있습니다"));
  });
  it("ops assignee without developer role finishes ops", () => {
    expect(t("ops-task", "in-progress", "done", ["qa"])).toEqual(OK);
    expect(t("ops-task", "in-progress", "done", ["manager"], null)).toEqual(OK);
    expect(t("ops-task", "done", "todo", ["manager"], null)).toEqual(OK);
  });
  it("non-assignee developer is refused", () => {
    expect(tr(t("task", "todo", "in-progress", ["developer"], "other"))).toEqual(no("담당자만 상태를 바꿀 수 있습니다"));
  });
  it("non-assignee and unassigned ops-task are refused", () => {
    expect(tr(t("ops-task", "in-progress", "done", ["developer"], "other"))).toEqual(no("담당자만 상태를 바꿀 수 있습니다"));
    expect(tr(t("ops-task", "todo", "in-progress", ["developer"], null))).toEqual(no("담당자가 없는 항목은 manager만 바꿀 수 있습니다"));
  });
  it("assignee compared case-insensitively", () => {
    expect(t("task", "todo", "in-progress", ["developer"], "Dev1", "dev1")).toEqual(OK);
  });
  it("unknown status only manager to non-final", () => {
    expect(t("task", "blocked", "todo", ["manager"], null)).toEqual(OK);
    expect(tr(t("task", null, "todo", ["qa"], null))).toEqual(no("상태가 없는 항목은 manager만 바꿀 수 있습니다"));
    expect(tr(t("task", "blocked", "done", ["manager"], null))).toEqual(no("상태가 없는 항목은 manager만 바꿀 수 있습니다"));
  });
  it("rejects unknown target and same status", () => {
    expect(tr(t("task", "todo", "closed", ["manager"]))).toEqual(no("이 유형에 없는 상태입니다"));
    expect(tr(t("task", "todo", "todo", ["manager"]))).toEqual(no("같은 상태입니다"));
  });
});
