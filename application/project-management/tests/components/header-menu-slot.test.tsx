// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { HeaderMenuPortal, HeaderMenuSlot } from "@/components/shell/header-menu-slot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounts: ReturnType<typeof createRoot>[] = [];
const mount = (node: React.ReactNode) => {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  mounts.push(root);
  act(() => root.render(node));
  return root;
};

afterEach(() => {
  act(() => mounts.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = "";
});

describe("HeaderMenuSlot", () => {
  it("portals into the registered slot", () => {
    mount(
      <>
        <HeaderMenuSlot />
        <HeaderMenuPortal>
          <b id="menu" />
        </HeaderMenuPortal>
      </>,
    );
    expect(document.querySelector("#header-menu-slot #menu")).not.toBeNull();
  });

  it("an unmounting older slot does not clear the current one", () => {
    const first = mount(<HeaderMenuSlot />);
    mount(
      <>
        <HeaderMenuSlot />
        <HeaderMenuPortal>
          <b id="menu" />
        </HeaderMenuPortal>
      </>,
    );
    act(() => first.unmount());
    expect(document.querySelector("#menu")).not.toBeNull();
  });

  it("clears the slot when the current one unmounts", () => {
    const root = mount(<HeaderMenuSlot />);
    const portal = mount(
      <HeaderMenuPortal>
        <b id="menu" />
      </HeaderMenuPortal>,
    );
    expect(document.querySelector("#menu")).not.toBeNull();
    act(() => root.unmount());
    expect(document.querySelector("#menu")).toBeNull();
    act(() => portal.unmount());
  });
});
