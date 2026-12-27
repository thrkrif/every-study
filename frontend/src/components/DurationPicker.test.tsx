import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { formatDuration } from "@/app/studies/new/rules";
import { DurationPicker, clampDuration } from "./DurationPicker";

function Harness({
  initial = 120,
  max = 600,
}: {
  initial?: number;
  max?: number;
}) {
  const [value, setValue] = useState(initial);
  return (
    <DurationPicker
      label="진행 시간"
      value={value}
      min={30}
      max={max}
      step={10}
      format={formatDuration}
      onChange={setValue}
    />
  );
}

describe("DurationPicker", () => {
  it("값을 누르면 시간·분 휠이 있는 시트가 열리고, 고른 뒤 확인하면 반영된다", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "진행 시간" }));

    const sheet = screen.getByRole("dialog", { name: "진행 시간" });
    const hours = within(sheet).getByRole("listbox", { name: "시간" });
    const minutes = within(sheet).getByRole("listbox", { name: "분" });
    expect(
      within(hours).getByRole("option", { name: "2시간" }),
    ).toHaveAttribute("aria-selected", "true");

    await userEvent.click(within(hours).getByRole("option", { name: "4시간" }));
    await userEvent.click(
      within(minutes).getByRole("option", { name: "30분" }),
    );
    await userEvent.click(within(sheet).getByRole("button", { name: "확인" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("4시간 30분")).toBeInTheDocument();
  });

  it("닫기를 누르면 바꾸지 않는다", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "진행 시간" }));
    const sheet = screen.getByRole("dialog");
    await userEvent.click(
      within(within(sheet).getByRole("listbox", { name: "시간" })).getByRole(
        "option",
        { name: "5시간" },
      ),
    );
    await userEvent.click(within(sheet).getByRole("button", { name: "닫기" }));

    expect(screen.getByText("2시간")).toBeInTheDocument();
  });

  it("최소 길이보다 짧게 고르면 최소 길이로 맞춘다", async () => {
    render(<Harness initial={60} />);
    await userEvent.click(screen.getByRole("button", { name: "진행 시간" }));
    const sheet = screen.getByRole("dialog");
    await userEvent.click(
      within(within(sheet).getByRole("listbox", { name: "시간" })).getByRole(
        "option",
        { name: "0시간" },
      ),
    );

    expect(
      within(within(sheet).getByRole("listbox", { name: "분" })).getByRole(
        "option",
        { name: "30분" },
      ),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("시간 칸은 자정 전에 끝나는 길이까지만 있다", async () => {
    render(<Harness max={150} />);
    await userEvent.click(screen.getByRole("button", { name: "진행 시간" }));
    const hours = screen.getByRole("listbox", { name: "시간" });
    expect(
      within(hours)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["0시간", "1시간", "2시간"]);
  });

  it("위·아래 화살표로도 고른다", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "진행 시간" }));
    const minutes = screen.getByRole("listbox", { name: "분" });
    minutes.focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(
      within(minutes).getByRole("option", { name: "20분" }),
    ).toHaveAttribute("aria-selected", "true");
  });
});

describe("clampDuration", () => {
  it("범위와 단위에 맞춘다", () => {
    expect(clampDuration(0, 30, 600, 10)).toBe(30);
    expect(clampDuration(615, 30, 600, 10)).toBe(600);
    expect(clampDuration(125, 30, 600, 10)).toBe(120);
    // 자정까지 남은 시간이 최소보다 짧으면 최소 (제출할 때 따로 막는다)
    expect(clampDuration(60, 30, 10, 10)).toBe(30);
  });
});
