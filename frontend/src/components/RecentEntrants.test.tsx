import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecentEntrants } from "./RecentEntrants";

describe("RecentEntrants", () => {
  it("하루는 날짜가 아니라 지금부터 24시간이라 '최근 24시간'으로 쓴다 (PRD 4.15 v0.47)", () => {
    const { rerender } = render(
      <RecentEntrants count={2} days={1} roomName="디스코드 채널" />,
    );
    expect(
      screen.getByText("최근 24시간 동안 2명이 디스코드 채널에 들어왔어요"),
    ).toBeInTheDocument();

    rerender(<RecentEntrants count={0} days={1} roomName="ZEP 스페이스" />);
    expect(
      screen.getByText("최근 24시간 동안 ZEP 스페이스에 들어온 사람이 없어요"),
    ).toBeInTheDocument();

    rerender(<RecentEntrants count={3} days={1} compact />);
    expect(screen.getByText("최근 24시간 3명 입장")).toBeInTheDocument();
  });

  it("여러 날이면 일수로 쓰고, 일수를 모르면 '최근'만 쓴다", () => {
    const { rerender } = render(<RecentEntrants count={3} days={7} />);
    // 공간 이름을 모르면 "회의 공간"이라고 쓴다
    expect(
      screen.getByText("최근 7일 동안 3명이 회의 공간에 들어왔어요"),
    ).toBeInTheDocument();

    rerender(<RecentEntrants count={1} compact />);
    expect(screen.getByText("최근 1명 입장")).toBeInTheDocument();
  });
});
