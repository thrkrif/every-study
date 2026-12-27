import { afterEach, describe, expect, it } from "vitest";
import {
  loginHref,
  rememberReturnTo,
  safeReturnPath,
  takeReturnTo,
} from "./returnTo";

afterEach(() => window.sessionStorage.clear());

describe("safeReturnPath", () => {
  it("서비스 안의 경로는 그대로 받는다", () => {
    expect(safeReturnPath("/studies/12")).toBe("/studies/12");
    expect(safeReturnPath("/studies/12?tab=a")).toBe("/studies/12?tab=a");
  });

  it("다른 사이트로 가는 주소는 받지 않는다", () => {
    expect(safeReturnPath("https://evil.example")).toBeUndefined();
    expect(safeReturnPath("//evil.example")).toBeUndefined();
    expect(safeReturnPath("/\\evil.example")).toBeUndefined();
    expect(safeReturnPath("javascript:alert(1)")).toBeUndefined();
  });

  it("목록·로그인·온보딩은 돌아갈 곳으로 두지 않는다", () => {
    expect(safeReturnPath("/")).toBeUndefined();
    expect(safeReturnPath("/login?next=/x")).toBeUndefined();
    expect(safeReturnPath("/onboarding")).toBeUndefined();
    expect(safeReturnPath(null)).toBeUndefined();
  });
});

describe("loginHref", () => {
  it("돌아갈 경로를 next 로 붙인다", () => {
    expect(loginHref("/studies/12")).toBe("/login?next=%2Fstudies%2F12");
  });

  it("받을 수 없는 경로면 붙이지 않는다", () => {
    expect(loginHref("//evil.example")).toBe("/login");
    expect(loginHref()).toBe("/login");
  });
});

describe("rememberReturnTo / takeReturnTo", () => {
  it("적어 둔 경로를 한 번만 꺼낸다", () => {
    rememberReturnTo("/studies/12");
    expect(takeReturnTo()).toBe("/studies/12");
    expect(takeReturnTo()).toBeUndefined();
  });

  it("받을 수 없는 경로를 적으면 이전 값도 지운다", () => {
    rememberReturnTo("/studies/12");
    rememberReturnTo("https://evil.example");
    expect(takeReturnTo()).toBeUndefined();
  });

  it("저장소 값이 바뀌어 있어도 다시 검사한다", () => {
    window.sessionStorage.setItem("everystudy.returnTo", "//evil.example");
    expect(takeReturnTo()).toBeUndefined();
  });
});
