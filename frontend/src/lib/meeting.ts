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

/** 그림으로 보여 주는 링크 만들기 한 단계. 그림은 `public/` 아래에 있고 누를 곳을 빨간 네모로 표시했다 */
export type MeetingGuideStep = {
  text: string;
  image: { src: string; width: number; height: number; alt: string };
};

/**
 * 서비스를 고르면 회의 링크 칸에 보이는 예시와 링크 받는 방법 (DESIGN 6장 개설).
 * `steps` 가 있으면 "링크 만드는 방법"을 그림으로 펼쳐 볼 수 있다.
 */
export type MeetingGuide = {
  placeholder: string;
  howTo: string;
  /** 한 회의방에 함께 들어올 수 있는 인원 (PRD 4.15 v0.43). 상세에서도 같은 글을 쓴다 */
  capacity?: string;
  /** 주최자가 미리 알아야 할 내보내는 방법과 그 서비스의 한계. 만들기·관리 화면에만 보인다 (PRD 4.13 v0.44) */
  caution?: string;
  steps?: MeetingGuideStep[];
};

const GUIDES: Record<string, MeetingGuide> = {
  DISCORD: {
    placeholder: "https://discord.gg/초대코드",
    howTo:
      "공부방으로 쓸 채널의 초대 링크를 잔여 유효 기간 '만료되지 않음'으로 만들어 넣어 주세요.\n그대로 두면 정해진 기간(지금은 30일)이 지나 링크가 만료되고, 그 뒤로는 아무도 들어오지 못해요.",
    // 카메라 25명·화면 공유 50명은 2026-12 디스코드 고객센터에서 확인했다. 음성만 쓰면 제한이 없다는 안내는 사용자 요청이다
    capacity:
      "디스코드 음성 채널은 한 명이라도 카메라를 켜면 25명, 카메라 없이 화면 공유만 하면 50명까지 들어올 수 있어요.\n음성만 쓰면 인원 제한이 없어요.",
    caution:
      "디스코드는 '추방'하면 링크로 다시 들어올 수 있어 '차단'을 써야 해요.",
    // 디스코드 화면 이름을 그대로 쓴다 (2026-12-29 사용자가 보낸 화면)
    steps: [
      {
        text: "공부방으로 쓸 채널 이름 옆 톱니바퀴(채널 편집)를 눌러요.",
        image: {
          src: "/guides/discord/1-channel-settings.webp",
          width: 644,
          height: 222,
          alt: "디스코드 채널 목록에서 공부방 채널 옆 톱니바퀴 아이콘에 빨간 네모 표시",
        },
      },
      {
        text: "왼쪽에서 '초대'를 누르고, 오른쪽 문장의 '만들기'를 눌러요.",
        image: {
          src: "/guides/discord/2-invites.webp",
          width: 960,
          height: 214,
          alt: "채널 설정의 왼쪽 메뉴 '초대'와 오른쪽 문장의 '만들기'에 빨간 네모 표시",
        },
      },
      {
        text: "'잔여 유효 기간'을 '만료되지 않음'으로 바꾸고 '새 링크 만들기'를 눌러 나온 링크를 복사해요.",
        image: {
          src: "/guides/discord/3-expiry.webp",
          width: 960,
          height: 972,
          alt: "서버 초대 링크 설정 창의 '잔여 유효 기간' 칸에 빨간 네모 표시",
        },
      },
    ],
  },
  ZEP: {
    placeholder: "https://zep.us/play/스페이스코드",
    howTo:
      "ZEP 스페이스에서 '초대 링크 복사'로 받은 링크를 넣어 주세요.\n스페이스 주소는 계속 그대로예요.",
    // 스페이스의 모든 맵을 합쳐 센다 (2026-12 ZEP 요금 안내 확인)
    capacity: "ZEP 무료 스페이스는 동시에 10명까지 들어올 수 있어요.",
    // 비밀번호와 로그인한 사람만 받기는 유료다. 로그인하지 않은 사람은 강퇴하면 IP로 막는다 (2026-12 ZEP 호스트 설정 안내 확인, 사용자 요청)
    caution:
      "ZEP은 '강퇴'로 내보내요.\n무료 스페이스는 로그인 없이 링크만으로 들어오고, 비밀번호를 걸 수 없어요.\n로그인하지 않은 사람은 강퇴해도 인터넷(와이파이·데이터)을 바꾸면 다시 들어올 수 있어요.\n방해하는 사람을 확실히 막아야 한다면 계정으로 차단할 수 있는 디스코드가 나아요.",
  },
};

/** 서비스별 안내. 모르는 서비스면 첫 호스트로 예시만 만든다. 줌은 v0.43에 빼서 안내가 없다 */
export function meetingGuide(service: MeetingService): MeetingGuide {
  return (
    GUIDES[service.code] ?? {
      placeholder: `https://${service.hosts[0]}/...`,
      howTo: `${service.name}의 https 링크를 넣어 주세요.`,
    }
  );
}

/** 그 서비스의 회의방에 함께 들어올 수 있는 인원 안내. 없으면 undefined (PRD 4.15 v0.43) */
export function meetingCapacityNote(code: string | null): string | undefined {
  return code ? GUIDES[code]?.capacity : undefined;
}

/**
 * 바깥 회의 공간의 이름. "회의방"은 모두의 스터디의 채팅방인지 디스코드·ZEP의 공간인지 모호해, 그 앱이 부르는
 * 이름을 그대로 쓴다 (PRD 4.15 v0.48, 2026-12-30 사용자 결정). 우리 서비스 쪽은 "채팅방"·"공부방"이다.
 */
const ROOM_NAMES: Record<string, string> = {
  DISCORD: "디스코드 채널",
  ZEP: "ZEP 스페이스",
  // 더 받지 않는 서비스로 만든 예전 스터디 (PRD 4.2 v0.37·v0.43)
  ZOOM: "줌 회의",
  GOOGLE_MEET: "구글 미트 회의",
};

/** 서비스를 아직 모를 때(만들기 화면에서 서비스를 고르기 전) 쓰는 이름 */
export const ANY_ROOM_NAME = "디스코드 채널이나 ZEP 스페이스";

/** 들어가기 버튼에 쓰는 짧은 서비스 이름 */
const ENTER_NAMES: Record<string, string> = {
  DISCORD: "디스코드",
  ZEP: "ZEP",
  ZOOM: "줌",
  GOOGLE_MEET: "구글 미트",
};

/** 서비스 코드 → 바깥 회의 공간 이름 (예: DISCORD → 디스코드 채널). 모르면 {@link ANY_ROOM_NAME} */
export function meetingRoomName(code: string | null): string {
  return (code && ROOM_NAMES[code]) || ANY_ROOM_NAME;
}

/** 회의 링크를 여는 버튼 이름 (예: 디스코드 들어가기) */
export function meetingEnterLabel(code: string | null): string {
  const name = code && ENTER_NAMES[code];
  return name ? `${name} 들어가기` : "회의 들어가기";
}

/**
 * 받침에 맞는 조사를 붙인다 (예: 디스코드 채널이, ZEP 스페이스가). 끝 글자가 한글이어야 맞다.
 * 영어로 끝나는 말(예: ZEP)은 읽는 소리를 알 수 없어 받침이 없는 것으로 보니 쓰지 않는다.
 * `pair` 는 "받침 있을 때/없을 때" 순서다: "이/가", "은/는", "을/를"
 */
export function withJosa(
  word: string,
  pair: "이/가" | "은/는" | "을/를",
): string {
  const [withBatchim, without] = pair.split("/");
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasBatchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  return word + (hasBatchim ? withBatchim : without);
}

/**
 * 시간을 정한 비대면 참여자에게. 바깥 공간에서 나간 것은 우리 서비스가 알 수 없어 자리가 그대로 남으니,
 * 공부를 마치면 직접 나가기로 비워 달라고 한다. 상세 회의 칸과 참여 직후 카드가 함께 쓴다 (PRD 4.14 v0.46)
 */
export function leaveSeatText(code: string | null): string {
  return `공부를 마쳤다면, ${meetingRoomName(code)}에서 나갈 때 모두의 스터디에서도 '나가기'를 눌러 주세요.\n그래야 기다리는 사람이 해당 스터디에 참여할 수 있어요.`;
}

/** 바깥 공간에서 다시 못 들어오게 막는 방법 (PRD 4.13). 디스코드는 추방하면 링크로 다시 들어와 차단을 쓴다 */
const BLOCK_HOW: Record<string, string> = {
  DISCORD: "디스코드에서 '차단'해 주세요.",
  ZEP: "ZEP에서 '강퇴'해 주세요.",
};

/**
 * 비대면 주최자에게 참여자 목록 아래에서 두 내보내기의 차이를 알린다 (PRD 4.13 v0.40).
 * 모두의 스터디에서 내보내도 이미 받은 링크로 바깥 공간에는 다시 들어갈 수 있어, 그곳에서 막는 방법까지 쓴다
 * (2026-12-30 사용자 요청)
 */
export function kickHintText(code: string | null): string {
  const room = meetingRoomName(code);
  return [
    `${room}에서 방해하는 사람은 거기서 내보내 주세요.`,
    "모두의 스터디에서 내보내면 채팅방에서도 내보내지고, 해당 스터디에 다시 들어올 수 없어요.",
    `하지만 이미 받은 링크로 ${room}에는 다시 들어갈 수 있어요.`,
    `막으려면 ${(code && BLOCK_HOW[code]) || "그곳에서도 내보내 주세요."}`,
  ].join("\n");
}

/**
 * 시간을 정한 비대면 참여자에게 나가기 버튼 바로 위(휴대폰은 화면 아래 영역)에서 한 번 더 알리는 짧은 글.
 * 이 영역은 휴대폰 화면을 가려 한 줄로 줄였다 (PRD 4.14 v0.47)
 */
export const LEAVE_SEAT_REMINDER =
  "공부를 마쳤다면 모두의 스터디에서도 '나가기'를 눌러 주세요.";

/**
 * 상시 공부방에서 주최자가 아닌 사람에게. 바깥 공간의 인원은 우리 서비스가 알 수 없어 꽉 찼을 수 있다 (PRD 4.15 v0.43).
 * 서비스의 인원 한계가 있으면 함께 알린다. 상세 회의 칸과 참여 직후 카드가 함께 쓴다
 */
export function roomLimitText(code: string | null): string {
  const room = meetingRoomName(code);
  return [
    `${room}에 지금 몇 명이 있는지는 모두의 스터디에서 알 수 없어요.`,
    `그래서 ${withJosa(room, "이/가")} 이미 꽉 찼을 수도 있어요.`,
    meetingCapacityNote(code),
    "들어가지 못하면 직접 비대면 스터디를 열 수 있어요.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** 서비스 코드 → 화면 이름 (예: DISCORD → 디스코드). 모르면 코드 그대로 */
export function meetingServiceName(
  code: string | null,
  services: readonly MeetingService[],
): string {
  if (!code) return "";
  return services.find((service) => service.code === code)?.name ?? code;
}

/** 받는 서비스 이름을 이어 쓴 안내 (예: "디스코드·ZEP") */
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
