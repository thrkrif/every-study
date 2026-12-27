import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { previewMetadata, studyPreviewMetadata } from "./studyPreview";

const study = {
  title: "모각코",
  kind: "OFFLINE" as const,
  startAt: "2026-11-25T05:00:00Z",
  status: "ACTIVE" as const,
};

describe("previewMetadata", () => {
  it("제목·일시·진행 방식을 미리보기에 싣는다", () => {
    const meta = previewMetadata(study);
    expect(meta.title).toBe("모각코 | 모두의 스터디");
    expect(meta.description).toBe("11월 25일 수요일 오후 2:00 · 대면");
    expect(meta.openGraph).toMatchObject({
      title: "모각코",
      description: "11월 25일 수요일 오후 2:00 · 대면",
    });
  });

  it("비대면과 취소된 스터디를 구분해 적는다", () => {
    expect(previewMetadata({ ...study, kind: "ONLINE" }).description).toBe(
      "11월 25일 수요일 오후 2:00 · 비대면",
    );
    expect(previewMetadata({ ...study, status: "CANCELLED" }).description).toBe(
      "11월 25일 수요일 오후 2:00 · 대면 · 취소됨",
    );
  });
});

describe("studyPreviewMetadata", () => {
  beforeEach(() =>
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example/"),
  );
  afterEach(() => vi.unstubAllEnvs());

  it("공개 상세 API 를 불러 미리보기를 만든다", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(study));
    const meta = await studyPreviewMetadata("12", fetcher);
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.example/api/v1/studies/12",
      expect.objectContaining({ next: { revalidate: 60 } }),
    );
    expect(meta.title).toBe("모각코 | 모두의 스터디");
  });

  it("없는 스터디·서버 오류·잘못된 번호면 기본 제목을 쓴다", async () => {
    const notFound = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    expect((await studyPreviewMetadata("12", notFound)).title).toBe(
      "스터디 | 모두의 스터디",
    );

    const broken = vi.fn().mockRejectedValue(new Error("연결 실패"));
    expect((await studyPreviewMetadata("12", broken)).title).toBe(
      "스터디 | 모두의 스터디",
    );

    const unused = vi.fn();
    expect((await studyPreviewMetadata("../admin", unused)).title).toBe(
      "스터디 | 모두의 스터디",
    );
    expect(unused).not.toHaveBeenCalled();
  });
});
