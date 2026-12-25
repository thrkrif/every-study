import { describe, expect, it, vi } from "vitest";
import { shareLink } from "./share";

const target = { title: "모각코", url: "https://every-study.kr/studies/12" };

describe("shareLink", () => {
  it("기기 공유 창이 있으면 제목과 주소를 넘긴다", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    await expect(
      shareLink(target, { share, clipboard: { writeText } }),
    ).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith(target);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("공유 창을 닫으면 복사하지 않고 취소로 끝난다", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("닫음", "AbortError"));
    const writeText = vi.fn();
    await expect(
      shareLink(target, { share, clipboard: { writeText } }),
    ).resolves.toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("공유 창이 없으면 주소를 복사한다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(shareLink(target, { clipboard: { writeText } })).resolves.toBe(
      "copied",
    );
    expect(writeText).toHaveBeenCalledWith(target.url);
  });

  it("공유가 다른 이유로 실패하면 복사로 대신한다", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("막힘", "NotAllowedError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(
      shareLink(target, { share, clipboard: { writeText } }),
    ).resolves.toBe("copied");
  });

  it("복사도 할 수 없으면 실패를 알린다", async () => {
    await expect(shareLink(target, {})).resolves.toBe("failed");
    const writeText = vi.fn().mockRejectedValue(new Error("거부"));
    await expect(shareLink(target, { clipboard: { writeText } })).resolves.toBe(
      "failed",
    );
  });
});
