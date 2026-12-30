import { describe, expect, it } from "vitest";
import {
  privacyPolicyIntro,
  privacyPolicyReady,
  privacyPolicySections,
} from "./privacyPolicy";

describe("privacyPolicy", () => {
  it("운영자 이름·연락 이메일·시행일·모니터링 지역이 비어 있으면 공개하지 않고, 초안에는 빈칸을 [ ] 로 표시한다 (PLAN T-066)", () => {
    expect(privacyPolicyReady()).toBe(false);
    const text = JSON.stringify([
      privacyPolicyIntro(),
      privacyPolicySections(),
    ]);
    expect(text).toContain("[운영자 이름]");
    expect(text).toContain("[연락 이메일]");
    expect(text).toContain("[시행일]");
    expect(text).toContain("[Grafana Cloud 지역]");
  });

  it("실제로 처리하는 것을 빠뜨리지 않는다: 위치 좌표는 저장하지 않고, 쿠키는 로그인용만, 외부로 보내는 곳을 적는다", () => {
    const text = JSON.stringify(privacyPolicySections());
    expect(text).toContain("위치 좌표는 저장하지 않습니다");
    expect(text).toContain("광고나 추적을 위한 쿠키는 쓰지 않습니다");
    for (const name of [
      "Amazon Web Services",
      "Grafana Labs",
      "Discord Inc.",
      "카카오 (카카오맵)",
    ])
      expect(text).toContain(name);
  });
});
