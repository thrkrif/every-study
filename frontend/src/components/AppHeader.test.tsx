import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppHeader } from "./AppHeader";

describe("AppHeader", () => {
  it("로고는 장식으로 숨기고 서비스 이름으로 첫 화면 링크를 알린다", () => {
    const { container } = render(<AppHeader />);

    const home = screen.getByRole("link", { name: "모두의 스터디" });
    expect(home).toHaveAttribute("href", "/");
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
