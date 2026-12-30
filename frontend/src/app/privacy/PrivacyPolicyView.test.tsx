import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrivacyPolicyView } from "./PrivacyPolicyView";

describe("PrivacyPolicyView", () => {
  it("초안이면 빈칸을 채우기 전에는 공개하지 않는다는 안내와 함께 13개 항목을 보인다", () => {
    render(<PrivacyPolicyView draft />);

    expect(
      screen.getByRole("heading", { level: 1, name: "개인정보 처리방침" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("초안이에요.");
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(13);
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "11. 개인정보 보호책임자",
      }),
    ).toBeInTheDocument();
  });

  it("공개본에는 초안 안내가 없다", () => {
    render(<PrivacyPolicyView draft={false} />);

    expect(screen.queryByRole("note")).toBeNull();
  });
});
