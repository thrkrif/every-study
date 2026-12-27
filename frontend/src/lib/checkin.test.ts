import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./api/errors";
import {
  checkinErrorText,
  checkinWindowOf,
  locationFailureOf,
  retryOnceOnLockTimeout,
  showsCheckinLink,
} from "./checkin";

const WINDOW = {
  checkinOpensAt: "2026-11-20T04:50:00Z",
  checkinClosesAt: "2026-11-20T05:30:00Z",
};

describe("checkinWindowOf", () => {
  it("열리기 전이면 before 다", () => {
    expect(checkinWindowOf(WINDOW, new Date("2026-11-20T04:49:59Z"))).toBe(
      "before",
    );
  });

  it("여는 시각부터 닫는 시각 전까지 open 이다", () => {
    expect(checkinWindowOf(WINDOW, new Date("2026-11-20T04:50:00Z"))).toBe(
      "open",
    );
    expect(checkinWindowOf(WINDOW, new Date("2026-11-20T05:29:59Z"))).toBe(
      "open",
    );
  });

  it("닫는 시각부터 closed 다", () => {
    expect(checkinWindowOf(WINDOW, new Date("2026-11-20T05:30:00Z"))).toBe(
      "closed",
    );
  });
});

describe("showsCheckinLink", () => {
  const study = {
    ...WINDOW,
    status: "ACTIVE" as const,
    myState: "MEMBER" as const,
  };
  const open = new Date("2026-11-20T04:55:00Z");

  it("참여자·주최자에게 체크인 시간 안에만 보인다", () => {
    expect(showsCheckinLink(study, open)).toBe(true);
    expect(showsCheckinLink({ ...study, myState: "HOST" }, open)).toBe(true);
    expect(showsCheckinLink(study, new Date("2026-11-20T04:49:00Z"))).toBe(
      false,
    );
  });

  it("참여하지 않은 사람·끝난 스터디에는 보이지 않는다", () => {
    expect(showsCheckinLink({ ...study, myState: "NONE" }, open)).toBe(false);
    expect(showsCheckinLink({ ...study, status: "ENDED" }, open)).toBe(false);
  });

  it("비대면은 체크인 시각이 없어 보이지 않는다 (PRD 4.6 v0.35)", () => {
    expect(
      showsCheckinLink(
        { ...study, checkinOpensAt: null, checkinClosesAt: null },
        open,
      ),
    ).toBe(false);
  });
});

describe("locationFailureOf", () => {
  it("권한 거부는 denied, 그 밖의 실패는 unavailable 이다", () => {
    expect(locationFailureOf({ code: 1 })).toBe("denied");
    expect(locationFailureOf({ code: 2 })).toBe("unavailable");
    expect(locationFailureOf({ code: 3 })).toBe("unavailable");
    expect(locationFailureOf(new Error("모름"))).toBe("unavailable");
  });
});

describe("checkinErrorText", () => {
  it("반경 밖이면 반경 수치를 넣어 안내한다", () => {
    expect(
      checkinErrorText(
        new ApiError({ status: 422, code: "CHECKIN_OUT_OF_RANGE" }),
        150,
      ),
    ).toContain("150m");
  });

  it("코드 오류는 다시 확인하라고 안내한다", () => {
    expect(
      checkinErrorText(
        new ApiError({ status: 422, code: "CHECKIN_CODE_INVALID" }),
        150,
      ),
    ).toContain("코드");
  });

  it("주최자 미체크인은 주최자를 기다리라고 안내한다", () => {
    expect(
      checkinErrorText(
        new ApiError({ status: 422, code: "HOST_NOT_CHECKED_IN" }),
        150,
      ),
    ).toContain("주최자");
  });

  it("비대면의 체크인 거절은 비대면에는 체크인이 없다고 안내한다", () => {
    expect(
      checkinErrorText(
        new ApiError({ status: 422, code: "CHECKIN_METHOD_NOT_ALLOWED" }),
        150,
      ),
    ).toContain("체크인이 없어요");
  });

  it("모르는 오류는 다시 시도하라고 한다", () => {
    expect(checkinErrorText(new Error("x"), 150)).toBe(
      "잠시 뒤 다시 시도해 주세요.",
    );
  });
});

describe("retryOnceOnLockTimeout", () => {
  const lockTimeout = () => new ApiError({ status: 409, code: "LOCK_TIMEOUT" });

  it("LOCK_TIMEOUT 이면 같은 요청을 한 번 더 보낸다", async () => {
    const send = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(lockTimeout())
      .mockResolvedValueOnce("ok");

    await expect(retryOnceOnLockTimeout(send)).resolves.toBe("ok");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("두 번째도 LOCK_TIMEOUT 이면 그 오류를 던진다", async () => {
    const send = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(lockTimeout());

    await expect(retryOnceOnLockTimeout(send)).rejects.toMatchObject({
      code: "LOCK_TIMEOUT",
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("다른 오류는 다시 보내지 않는다", async () => {
    const send = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(
        new ApiError({ status: 422, code: "CHECKIN_OUT_OF_RANGE" }),
      );

    await expect(retryOnceOnLockTimeout(send)).rejects.toMatchObject({
      code: "CHECKIN_OUT_OF_RANGE",
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
