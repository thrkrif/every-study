/**
 * 개인정보 처리방침 (PLAN T-066, 개인정보 보호법 제30조). 처리방침 글의 원본은 이 파일 하나다.
 *
 * 아직 초안이다. 아래 빈칸(운영자 이름·연락 이메일·시행일·Grafana Cloud 지역)을 사람이 채워야 공개한다.
 * 빈칸이 하나라도 남아 있으면 운영 빌드에서는 `/privacy` 가 없는 화면(404)이고 링크도 보이지 않는다.
 * 로컬 개발 서버에서는 빈칸을 [ ] 로 표시한 초안을 볼 수 있다.
 *
 * 이용자가 읽는 글이라 개발 용어(해시·HTTPS·토큰 등)와 동작 방식은 쓰지 않고, 무엇을 모아 얼마나 두고 어디로 보내는지만 쉬운 말로 적는다.
 * 동작의 자세한 설명은 개발 문서(DATA-MODEL, ARCHITECTURE 9.1)가 원본이다.
 * 다만 실제로 모으는 항목과 보관 기간 숫자, 해외로 보내는 곳은 빠뜨리지 않는다. 저장 항목이나 보관 기간이 바뀌면 함께 고친다.
 * 웹 푸시(T-044)는 아직 없어 적지 않았다. 만들면 모으는 항목과 맡기는 회사(브라우저 회사)에 더한다.
 * 문장마다 줄을 바꾸는 문구 규칙(DESIGN 7장)을 따라 한 문장을 한 줄(배열 한 칸, 표 칸은 `\n`)로 둔다.
 */

/** 개인정보 보호책임자. 개인 운영자라 운영자가 맡는다. 연락처는 서비스 전용 이메일을 권한다 */
export const PRIVACY_OWNER: { name: string | null; email: string | null } = {
  name: null,
  email: null,
};

/** 시행일 (예: "2027년 1월 1일") */
export const PRIVACY_EFFECTIVE_DATE: string | null = null;

/** Grafana Cloud 스택이 있는 나라 (Grafana Cloud > 스택 상세에서 확인, 예: "미국") */
export const MONITORING_REGION: string | null = null;

export type PolicyBlock =
  | { kind: "p"; lines: string[] }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] };

export type PolicySection = { title: string; blocks: PolicyBlock[] };

/** 빈칸이 모두 채워졌는가. 채워지기 전에는 운영에 공개하지 않는다 */
export function privacyPolicyReady(): boolean {
  return Boolean(
    PRIVACY_OWNER.name &&
    PRIVACY_OWNER.email &&
    PRIVACY_EFFECTIVE_DATE &&
    MONITORING_REGION,
  );
}

const blank = (value: string | null, label: string) => value ?? `[${label}]`;

export function privacyPolicyIntro(): string[] {
  return [
    `모두의 스터디(이하 "서비스")를 운영하는 ${blank(PRIVACY_OWNER.name, "운영자 이름")}(이하 "운영자")는 「개인정보 보호법」에 따라 이용자의 개인정보를 어떻게 다루는지 알려 드립니다.`,
  ];
}

export function privacyPolicySections(): PolicySection[] {
  const ownerName = blank(PRIVACY_OWNER.name, "운영자 이름");
  const ownerEmail = blank(PRIVACY_OWNER.email, "연락 이메일");
  const effectiveDate = blank(PRIVACY_EFFECTIVE_DATE, "시행일");
  return [
    {
      title: "1. 개인정보를 쓰는 목적",
      blocks: [
        {
          kind: "list",
          items: [
            "회원 가입과 로그인",
            "스터디 만들기·참여·채팅 등 서비스 제공",
            "대면 스터디의 출석 확인과 출석률 계산",
            "노쇼·비매너 이용 제한과 신고·건의 처리",
            "서비스를 좋게 만들기 위한 통계(방문자 수 등 숫자만)",
          ],
        },
      ],
    },
    {
      title: "2. 모으는 개인정보",
      blocks: [
        {
          kind: "table",
          head: ["언제", "모으는 것"],
          rows: [
            [
              "가입할 때",
              "카카오·구글 계정 번호, 닉네임, 직군, 내 지역\n이메일(선택, 카카오·구글에서 제공에 동의한 경우)",
            ],
            [
              "서비스를 쓸 때",
              "참여한 스터디, 출석 기록, 채팅, 신고·건의 내용",
            ],
            ["대면 스터디를 만들 때", "모임 장소"],
            ["대면 스터디에 체크인할 때", "지금 있는 위치"],
            ["접속할 때 자동으로", "접속 IP 주소, 브라우저 종류, 오류 기록"],
          ],
        },
        {
          kind: "p",
          lines: [
            "체크인 위치는 모임 장소까지의 거리를 재는 데만 쓰고 저장하지 않습니다.",
            "위치 권한을 허용하지 않아도 주최자가 알려 주는 코드로 체크인할 수 있습니다.",
          ],
        },
      ],
    },
    {
      title: "3. 보관 기간과 지우는 방법",
      blocks: [
        {
          kind: "table",
          head: ["무엇을", "얼마나"],
          rows: [
            ["회원 정보", "탈퇴할 때까지\n탈퇴하면 바로 지웁니다."],
            [
              "스터디 참여·출석·신고 기록",
              '다른 회원의 출석 기록에도 필요해 서비스를 운영하는 동안 둡니다.\n탈퇴하면 "탈퇴한 사용자"로 바꿔 누구인지 알 수 없게 합니다.',
            ],
            ["채팅", "채팅방이 닫히고 7일 뒤 지웁니다."],
            ["접속한 날짜(통계용)", "400일"],
            ["로그인 유지 정보, 오류 기록", "14일"],
            [
              "접속 IP 주소, 브라우저 종류",
              "저장하지 않습니다.\n방문자 수를 세고 지나친 요청을 막는 데만 씁니다.",
            ],
          ],
        },
        {
          kind: "p",
          lines: [
            "보관 기간이 지나면 바로 지우고, 지운 정보는 되살릴 수 없습니다.",
          ],
        },
      ],
    },
    {
      title: "4. 다른 곳에 주는 경우 (제3자 제공)",
      blocks: [
        {
          kind: "p",
          lines: [
            "이용자의 개인정보를 다른 회사나 사람에게 주지 않습니다.",
            "법에 따라 수사기관 등이 정해진 절차로 요청하는 경우만 예외입니다.",
          ],
        },
      ],
    },
    {
      title: "5. 처리를 맡기는 회사와 해외로 가는 정보 (위탁·국외 이전)",
      blocks: [
        {
          kind: "p",
          lines: ["서비스를 운영하려고 아래 회사의 서비스를 씁니다."],
        },
        {
          kind: "table",
          head: ["회사(나라)", "하는 일", "보내는 정보", "보관 기간"],
          rows: [
            [
              "Amazon Web Services\n(대한민국 서울)",
              "서버 운영",
              "서비스의 모든 정보",
              "3번과 같음",
            ],
            [
              `Grafana Labs\n(${blank(MONITORING_REGION, "Grafana Cloud 지역")})`,
              "서비스 상태 확인",
              "오류 기록(이메일·IP·위치는 가려서 보냅니다), 방문자 수 같은 숫자",
              "14일",
            ],
            [
              "Discord\n(미국)",
              "건의 내용을 운영자에게 전달",
              "건의 내용, 회원 번호",
              "운영자가 지울 때까지",
            ],
            [
              "카카오\n(대한민국)",
              "장소 검색과 지도",
              "주최자가 입력한 장소 검색어, 지도를 볼 때의 접속 정보",
              "카카오가 정한 기간",
            ],
          ],
        },
        {
          kind: "p",
          lines: [
            "해외 회사로는 서비스를 쓸 때마다 인터넷으로 바로 전달됩니다.",
            "건의하기를 쓰지 않으면 Discord로는 정보가 가지 않습니다.",
          ],
        },
      ],
    },
    {
      title: "6. 이용자의 권리",
      blocks: [
        {
          kind: "list",
          items: [
            "내 정보는 마이페이지에서 보고 고칠 수 있습니다.",
            "회원 탈퇴를 하면 개인정보를 지웁니다.",
            `그 밖에 내 정보를 보거나 고치거나 지우거나 처리를 멈춰 달라는 요청은 ${ownerEmail}로 보내 주세요.`,
          ],
        },
      ],
    },
    {
      title: "7. 개인정보를 지키는 방법 (안전성 확보 조치)",
      blocks: [
        {
          kind: "list",
          items: [
            "주고받는 모든 정보를 암호화합니다.",
            "로그인 정보는 알아볼 수 없는 형태로 바꿔 저장합니다.",
            "개인정보가 있는 서버에는 운영자만 들어갈 수 있습니다.",
            "오류 기록에는 개인정보를 남기지 않습니다.",
          ],
        },
      ],
    },
    {
      title: "8. 쿠키",
      blocks: [
        {
          kind: "list",
          items: [
            "로그인과 보안에 필요한 쿠키만 씁니다.",
            "광고나 추적을 위한 쿠키는 쓰지 않습니다.",
            "브라우저 설정에서 쿠키를 막을 수 있지만, 그러면 로그인할 수 없습니다.",
          ],
        },
      ],
    },
    {
      title: "9. 개인정보 보호책임자",
      blocks: [
        {
          kind: "list",
          items: [`이름: ${ownerName}`, `연락처: ${ownerEmail}`],
        },
        {
          kind: "p",
          lines: ["개인정보에 관한 문의나 불만은 위 연락처로 보내 주세요."],
        },
      ],
    },
    {
      title: "10. 피해를 입었을 때 도움받을 곳",
      blocks: [
        {
          kind: "list",
          items: [
            "개인정보분쟁조정위원회: 1833-6972 (www.kopico.go.kr)",
            "개인정보침해신고센터: 118 (privacy.kisa.or.kr)",
            "대검찰청: 1301 (www.spo.go.kr)",
            "경찰청: 182 (ecrm.police.go.kr)",
          ],
        },
      ],
    },
    {
      title: "11. 처리방침이 바뀔 때",
      blocks: [
        {
          kind: "p",
          lines: [
            "내용이 바뀌면 시행하기 전에 이 화면에서 알립니다.",
            `이 처리방침은 ${effectiveDate}부터 적용합니다.`,
          ],
        },
      ],
    },
  ];
}
