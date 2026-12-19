import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TimeSelect } from "./TimeSelect";

describe("TimeSelect", () => {
  it("분은 단위에 맞는 값만 있고, 시를 고르기 전에는 '시' 안내가 보인다", () => {
    render(
      <TimeSelect
        label="시작 시각"
        period="PM"
        hour12={undefined}
        minute={0}
        minuteUnit={10}
        onPeriodChange={vi.fn()}
        onHourChange={vi.fn()}
        onMinuteChange={vi.fn()}
      />,
    );

    const minutes = within(screen.getByRole("combobox", { name: "분" }))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(minutes).toEqual(["00분", "10분", "20분", "30분", "40분", "50분"]);
    expect(screen.getByRole("combobox", { name: "시" })).toHaveValue("");
    expect(
      screen.getByRole("group", { name: "시작 시각" }),
    ).toBeInTheDocument();
  });

  it("고르면 바뀐 값을 숫자로 알린다", async () => {
    const onHourChange = vi.fn();
    const onPeriodChange = vi.fn();
    render(
      <TimeSelect
        label="시작 시각"
        period="PM"
        hour12={2}
        minute={0}
        minuteUnit={10}
        onPeriodChange={onPeriodChange}
        onHourChange={onHourChange}
        onMinuteChange={vi.fn()}
      />,
    );
    const user = userEvent.setup();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "시" }),
      "12",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "오전/오후" }),
      "AM",
    );

    expect(onHourChange).toHaveBeenCalledWith(12);
    expect(onPeriodChange).toHaveBeenCalledWith("AM");
  });
});
