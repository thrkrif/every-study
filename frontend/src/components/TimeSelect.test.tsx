import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TimeSelect } from "./TimeSelect";
import { pickWheel } from "./wheelTesting";

function renderSelect(hour12: number | undefined) {
  const handlers = {
    onPeriodChange: vi.fn(),
    onHourChange: vi.fn(),
    onMinuteChange: vi.fn(),
  };
  render(
    <TimeSelect
      label="시작 시각"
      period="PM"
      hour12={hour12}
      minute={0}
      minuteUnit={10}
      {...handlers}
    />,
  );
  return handlers;
}

describe("TimeSelect", () => {
  it("시를 고르기 전에는 안내가 보이고, 분 칸에는 단위에 맞는 값만 있다", async () => {
    renderSelect(undefined);
    expect(screen.getByText("시각을 골라 주세요")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "시작 시각" }));
    const minutes = within(screen.getByRole("listbox", { name: "분" }))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(minutes).toEqual(["00분", "10분", "20분", "30분", "40분", "50분"]);
  });

  it("세 칸을 굴려 고르고 확인하면 바뀐 값을 알린다", async () => {
    const handlers = renderSelect(2);
    expect(screen.getByText("오후 2시 00분")).toBeInTheDocument();

    await pickWheel(userEvent, "시작 시각", {
      "오전/오후": "오전",
      시: "12시",
      분: "40분",
    });

    expect(handlers.onPeriodChange).toHaveBeenCalledWith("AM");
    expect(handlers.onHourChange).toHaveBeenCalledWith(12);
    expect(handlers.onMinuteChange).toHaveBeenCalledWith(40);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("닫기를 누르면 알리지 않는다", async () => {
    const handlers = renderSelect(2);
    await userEvent.click(screen.getByRole("button", { name: "시작 시각" }));
    await userEvent.click(screen.getByRole("option", { name: "5시" }));
    await userEvent.click(screen.getByRole("button", { name: "닫기" }));

    expect(handlers.onHourChange).not.toHaveBeenCalled();
  });
});
