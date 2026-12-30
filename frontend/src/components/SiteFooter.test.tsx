import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SiteFooter } from "./SiteFooter";

const policy = vi.hoisted(() => ({ ready: false }));
vi.mock("@/lib/privacyPolicy", () => ({
  privacyPolicyReady: () => policy.ready,
}));

describe("SiteFooter", () => {
  beforeEach(() => {
    policy.ready = false;
  });

  it("처리방침을 공개하면 홈 맨 아래에 처리방침 링크를 둔다", () => {
    policy.ready = true;
    render(<SiteFooter />);

    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "개인정보 처리방침" }),
    ).toHaveAttribute("href", "/privacy");
  });

  it("빈칸을 채워 공개하기 전에는 아무것도 그리지 않는다", () => {
    const { container } = render(<SiteFooter />);

    expect(container).toBeEmptyDOMElement();
  });
});
