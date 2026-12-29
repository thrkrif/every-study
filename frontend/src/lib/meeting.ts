import type { MeetingService } from "./api/meta";

/**
 * 비대면 회의 링크의 서비스 코드 (서버 `OnlineMeetingProperties.serviceOf`와 같은 규칙, PRD 4.2).
 * `https` 이고 계정 정보가 없으며, 호스트가 목록의 호스트이거나 그 하위 도메인이어야 한다. 받을 수 없으면 undefined.
 * 화면이 미리 막는 용도이고, 저장하는 서비스는 서버가 정한다.
 */
export function meetingServiceOf(
  url: string,
  services: readonly MeetingService[],
): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    return undefined;
  const host = parsed.hostname.toLowerCase();
  return acceptingServices(services).find((service) =>
    service.hosts.some((allowed) => {
      const value = allowed.toLowerCase();
      return host === value || host.endsWith(`.${value}`);
    }),
  )?.code;
}

/** 새 링크로 받는 서비스 (화면 순서). 더 받지 않는 서비스는 뺀다 */
export function acceptingServices(
  services: readonly MeetingService[],
): MeetingService[] {
  return services.filter((service) => !service.retired);
}

/** 서비스를 고르면 회의 링크 칸에 보이는 예시와 링크 받는 방법 (DESIGN 6장 개설) */
export type MeetingGuide = { placeholder: string; howTo: string };

const GUIDES: Record<string, MeetingGuide> = {
  DISCORD: {
    placeholder: "https://discord.gg/초대코드",
    howTo:
      "디스코드 서버에서 '초대하기'를 누르고 아래의 '초대 링크 편집하기'에서 만료 기간을 '만료되지 않음'으로 바꾼 뒤 복사해 주세요. 그대로 두면 정해진 기간(지금은 30일)이 지나 링크가 만료되고, 그 뒤로는 아무도 들어오지 못해요.",
  },
  ZOOM: {
    placeholder: "https://zoom.us/j/회의번호",
    howTo:
      "줌의 개인 회의실(PMI) 초대 링크를 넣으면 계속 같은 방을 쓸 수 있어요. 예약한 회의 링크는 나중에 만료될 수 있어요.",
  },
  ZEP: {
    placeholder: "https://zep.us/play/스페이스코드",
    howTo:
      "ZEP 스페이스에서 '초대 링크 복사'로 받은 링크를 넣어 주세요. 스페이스 주소는 계속 그대로예요.",
  },
};

/** 서비스별 안내. 모르는 서비스면 첫 호스트로 예시만 만든다 */
export function meetingGuide(service: MeetingService): MeetingGuide {
  return (
    GUIDES[service.code] ?? {
      placeholder: `https://${service.hosts[0]}/...`,
      howTo: `${service.name}의 https 링크를 넣어 주세요.`,
    }
  );
}

/** 서비스 코드 → 화면 이름 (예: DISCORD → 디스코드). 모르면 코드 그대로 */
export function meetingServiceName(
  code: string | null,
  services: readonly MeetingService[],
): string {
  if (!code) return "";
  return services.find((service) => service.code === code)?.name ?? code;
}

/** 받는 서비스 이름을 이어 쓴 안내 (예: "디스코드·줌") */
export function meetingServiceNames(
  services: readonly MeetingService[],
): string {
  return acceptingServices(services)
    .map((service) => service.name)
    .join("·");
}

/** 비대면 카드·상세의 지역 자리 글자 (예: "비대면 · 디스코드") */
export function onlineLabel(
  code: string | null,
  services: readonly MeetingService[],
): string {
  const name = meetingServiceName(code, services);
  return name ? `비대면 · ${name}` : "비대면";
}

/**
 * 카드·상세의 조건 칩 줄 앞에 두는 진행 방식 칩 (T-093). `tone` 은 색 구분용이다.
 * 회의 서비스 칩도 비대면과 같은 색을 쓴다 (2026-12-15 사용자 결정: 서비스별 색 대신 "보라 = 비대면")
 */
export type VenueTag = { text: string; tone: "offline" | "online" };

export function venueTags(
  kind: "OFFLINE" | "ONLINE",
  meetingService: string | null,
  services: readonly MeetingService[],
): VenueTag[] {
  if (kind === "OFFLINE") return [{ text: "대면", tone: "offline" }];
  const name = meetingServiceName(meetingService, services);
  return [
    { text: "비대면", tone: "online" },
    ...(name ? [{ text: name, tone: "online" as const }] : []),
  ];
}
