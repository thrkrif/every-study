import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SeatRow } from "./SeatRow";

describe("SeatRow", () => {
  it("정원과 참여 인원, 남은 자리를 글로 보여 준다", () => {
    render(<SeatRow capacity={6} memberCount={3} />);
    expect(
      screen.getByRole("img", { name: "정원 6명 중 3명 참여" }),
    ).toBeInTheDocument();
    expect(screen.getByText("3/6명")).toBeInTheDocument();
    expect(screen.getByText("3자리 남음")).toBeInTheDocument();
  });

  it("참여 비율만큼 막대를 채운다", () => {
    const { container } = render(<SeatRow capacity={4} memberCount={1} />);
    const fill = container.querySelector("[data-fill]") as HTMLElement;
    expect(fill.style.transform).toBe("scaleX(0.25)");
  });

  it("정원이 차면 마감으로 표시하고 정원보다 많이 채우지 않는다", () => {
    const { container } = render(<SeatRow capacity={4} memberCount={5} />);
    const row = screen.getByRole("img", { name: "정원 4명 중 4명 참여" });
    expect(row).toHaveAttribute("data-full");
    expect(screen.getByText("마감")).toBeInTheDocument();
    const fill = container.querySelector("[data-fill]") as HTMLElement;
    expect(fill.style.transform).toBe("scaleX(1)");
  });

  it("compact 면 숫자·막대·남은 자리를 한 줄에 둔다", () => {
    render(<SeatRow capacity={5} memberCount={2} compact />);
    const row = screen.getByRole("img", { name: "정원 5명 중 2명 참여" });
    expect(row).toHaveAttribute("data-compact");
    expect(screen.getByText("2/5명")).toBeInTheDocument();
    expect(screen.getByText("3자리 남음")).toBeInTheDocument();
  });
});
