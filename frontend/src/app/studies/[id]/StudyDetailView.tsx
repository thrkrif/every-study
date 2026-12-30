"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import buttonStyles from "@/components/Button.module.css";
import { PlaceMap, kakaoMapLink } from "@/components/PlaceMap";
import { Button } from "@/components/Button";
import { RecentEntrants } from "@/components/RecentEntrants";
import { ReportForm } from "@/components/ReportForm";
import { SeatRow } from "@/components/SeatRow";
import { StatusChip } from "@/components/StatusChip";
import { StudyCover } from "@/components/StudyCover";
import { isApiError } from "@/lib/api/errors";
import { districtsOf } from "@/lib/api/meta";
import {
  leaveSeatText,
  meetingEnterLabel,
  meetingRoomName,
  roomLimitText,
  venueTags,
} from "@/lib/meeting";
import { loginHref } from "@/lib/returnTo";
import { fetchStudy, recordMeetingEntry } from "@/lib/api/studies";
import { useMetaOptions, useSession } from "@/lib/session";
import {
  codeNames,
  entryCriteriaTexts,
  formatClockAfter,
  formatClockOf,
  formatLongWhen,
  hasFinished,
  hostFact,
  nicknameOf,
  phaseOf,
  trustText,
} from "@/lib/studyFormat";
import { formatDuration } from "../new/rules";
import { JoinedMeetingCard } from "./JoinedMeetingCard";
import { KickMemberConfirm } from "./KickMemberConfirm";
import { ShareStudyButton } from "./ShareStudyButton";
import { StudyActions } from "./StudyActions";
import styles from "./StudyDetailView.module.css";
import venueStyles from "@/components/VenueTag.module.css";

/** 진행 방식을 비대면으로 골라 둔 만들기 화면 (PRD 4.15 v0.43) */
const CREATE_ONLINE_PATH = "/studies/new?kind=online";

type DetailViewProps = {
  /** 주소의 id. 숫자가 아니면 없는 스터디로 본다 */
  id: string;
  /** 지금 시각. 테스트에서 바꿔 끼운다 */
  now?: () => Date;
};

/**
 * 스터디 상세 (PRD 4.3, DESIGN 6장 상세). 비회원도 본다.
 * 휴대폰은 한 열에 하단 고정 안내, PC 는 왼쪽 본문 + 오른쪽 따라다니는 카드(일시·인원 막대·안내).
 * 참여·대기·나가기는 `StudyActions` 가 맡는다 (PLAN T-024).
 * 비대면 상시 공부방(PRD 4.15)은 일시·인원 막대 대신 "언제든 열려 있어요"와 최근 입장 인원을 보이고,
 * 회의방 들어가기를 누르면 링크를 열면서 입장을 남긴다.
 */
export function StudyDetailView({
  id,
  now = () => new Date(),
}: DetailViewProps) {
  const studyId = /^\d+$/.test(id) ? Number(id) : undefined;
  const meta = useMetaOptions();
  const session = useSession();
  /** 펼친 신고 폼: 스터디 신고("study") 또는 함께 참여한 사람의 id */
  const [reportTarget, setReportTarget] = useState<"study" | number | null>(
    null,
  );
  /** 내보내기 확인 창을 연 참여자 id, 내보낸 뒤 안내 (비대면 주최자, T-126) */
  const [kickTarget, setKickTarget] = useState<number | null>(null);
  const [kicked, setKicked] = useState(false);
  // 비대면에 참여한 직후 한 번 띄우는 카드 (2026-12-30 사용자 요청)
  const [joinedCard, setJoinedCard] = useState(false);
  const queryClient = useQueryClient();
  const study = useQuery({
    queryKey: ["study", studyId],
    queryFn: ({ signal }) => fetchStudy(studyId!, signal),
    enabled: studyId !== undefined,
    retry: (count, error) => !isApiError(error, "NOT_FOUND") && count < 2,
  });

  const names = useMemo(
    () =>
      meta.data
        ? codeNames([
            ...meta.data.topics,
            ...meta.data.jobs,
            ...meta.data.regions,
          ])
        : new Map<string, string>(),
    [meta.data],
  );
  const meetingServices = meta.data?.online.meetingServices ?? [];
  const districtLabel = (code: string) =>
    (meta.data ? districtsOf(meta.data.regions) : []).find(
      (district) => district.code === code,
    )?.label ??
    names.get(code) ??
    code;

  if (studyId === undefined || isApiError(study.error, "NOT_FOUND")) {
    return (
      <Message
        text={
          "스터디를 찾을 수 없어요.\n주소를 확인하거나 목록에서 다시 골라 주세요."
        }
      />
    );
  }
  if (study.isError) {
    return (
      <Message
        text={"스터디를 불러오지 못했어요.\n잠시 뒤 새로고침해 주세요."}
      />
    );
  }
  if (!study.data) {
    return (
      <main className={styles.page}>
        <p className={styles.sub}>불러오는 중…</p>
      </main>
    );
  }

  const data = study.data;
  const current = now();
  const meId = session.status === "member" ? session.me.id : null;
  const joined = data.myState === "MEMBER" || data.myState === "HOST";
  // 비매너 참여자 신고는 함께 참여한 사람이 스터디가 시작된 뒤에만 한다 (PRD 4.11 v0.31)
  const canReportMembers =
    meId !== null &&
    joined &&
    new Date(data.startAt).getTime() <= current.getTime();
  const reportedMember =
    typeof reportTarget === "number"
      ? data.members.find((member) => member.userId === reportTarget)
      : undefined;
  const phase = phaseOf(data, current);
  const online = data.kind === "ONLINE";
  // 비대면 주최자는 열린 동안 참여자를 내보낼 수 있다 (PRD 4.13 v0.35)
  const canKick =
    online &&
    data.myState === "HOST" &&
    data.status === "ACTIVE" &&
    !hasFinished(data, current);
  const kickedMember =
    kickTarget === null
      ? undefined
      : data.members.find((member) => member.userId === kickTarget);
  const jobs = data.targetJobCodes.map((code) => names.get(code) ?? code);
  const recentEntryDays = meta.data?.online.recentEntryDays;
  // 닫힌 상시 공부방(주최자가 닫음·파투·강제 종료)은 "열려 있어요"와 최근 입장 인원을 보이지 않는다
  const closedRoom = data.alwaysOpen && data.status !== "ACTIVE";
  const roomWhen = closedRoom ? "닫힌 공부방이에요" : "언제든 열려 있어요";
  const roomLimit = roomLimitText(data.meetingService);
  // 바깥 회의 공간은 그 앱이 부르는 이름으로 쓴다 (예: 디스코드 채널, PRD 4.15 v0.48)
  const room = meetingRoomName(data.meetingService);
  const enterLabel = meetingEnterLabel(data.meetingService);
  const leaveSeat = leaveSeatText(data.meetingService);
  // 내보낸 뒤: 그 서비스에서 막는 방법만 보인다 (PRD 4.13)
  const kickedText = [
    "내보냈어요.",
    `${room}에서도 막아 주세요.`,
    ...(data.meetingService === "DISCORD"
      ? ["'추방'하면 링크로 다시 들어올 수 있어 '차단'을 쓰세요."]
      : []),
    ...(data.meetingService === "ZEP"
      ? [
          "'강퇴'를 쓰세요.",
          "로그인하지 않은 사람은 강퇴해도 인터넷을 바꾸면 다시 들어올 수 있어요.",
        ]
      : []),
  ].join("\n");
  // 회의방 들어가기: 새 창으로 링크를 열고, 기다리지 않고 입장을 남긴다. 다시 돌아오면 최근 입장 인원이 바뀌어 있다 (PRD 4.15)
  const enterMeeting = () => {
    recordMeetingEntry(data.id)
      .then(() =>
        queryClient.invalidateQueries({ queryKey: ["study", studyId] }),
      )
      .catch(() => {});
  };
  const seats = closedRoom ? null : data.alwaysOpen ? (
    <RecentEntrants
      count={data.recentEntrantCount ?? 0}
      days={recentEntryDays}
      roomName={room}
    />
  ) : (
    <SeatRow capacity={data.capacity ?? 0} memberCount={data.memberCount} />
  );

  return (
    <main className={styles.page}>
      <div className={styles.layout}>
        <article className={styles.body}>
          <header className={styles.top}>
            <StudyCover topicCode={data.topicCode} variant="detail" priority />
            <div className={styles.chips}>
              <StatusChip phase={phase} />
              <span className={styles.sub}>
                {names.get(data.topicCode) ?? data.topicCode}
                {data.kind === "OFFLINE" &&
                  ` · ${districtLabel(data.districtCode ?? "")}`}
              </span>
              <ShareStudyButton studyId={data.id} title={data.title} />
            </div>
            <h1 className={styles.title}>{data.title}</h1>
            {data.alwaysOpen ? (
              <>
                <p className={`${styles.when} num`}>{roomWhen}</p>
                <p className={styles.sub}>
                  {!closedRoom
                    ? "날짜 없이 주최자가 닫을 때까지 열려 있는 비대면 공부방이에요."
                    : data.status === "ENDED"
                      ? "주최자가 공부방을 닫았어요."
                      : "더 이상 열려 있지 않아요."}
                </p>
              </>
            ) : (
              <>
                <p className={`${styles.when} num`}>
                  {formatLongWhen(data.startAt)}
                </p>
                <p className={styles.sub}>
                  {formatDuration(data.durationMin ?? 0)} 진행 ·{" "}
                  {online
                    ? `${formatClockAfter(data.startAt, data.joinClosesAt ?? data.startAt)}까지 언제든 들어올 수 있어요`
                    : `신청 마감 ${formatClockOf(data.joinClosesAt ?? data.startAt)}`}
                </p>
              </>
            )}
            {seats && <div className={styles.seats}>{seats}</div>}
          </header>

          {data.description && (
            <Section title="소개">
              <p className={styles.description}>{data.description}</p>
            </Section>
          )}

          <Section title="참여 조건">
            <ul className={styles.conditions}>
              {venueTags(data.kind, data.meetingService, meetingServices).map(
                (tag) => (
                  <li
                    key={tag.text}
                    className={`${styles.condition} ${venueStyles[tag.tone]}`}
                    data-tone={tag.tone}
                  >
                    {tag.text}
                  </li>
                ),
              )}
              {entryCriteriaTexts(data.entryCriteria).map((text) => (
                <li key={text} className={styles.condition}>
                  {text === "누구나" ? "입장 기준 없음" : text}
                </li>
              ))}
              {jobs.length === 0 ? (
                <li className={styles.condition}>직군 무관</li>
              ) : (
                jobs.map((job) => (
                  <li key={job} className={styles.condition}>
                    {job}
                  </li>
                ))
              )}
            </ul>
          </Section>

          {data.place ? (
            <Section title="장소">
              <p className={styles.placeName}>{data.place.name}</p>
              <p className={styles.sub}>{data.place.address}</p>
              <PlaceMap place={data.place} />
              <a
                className={styles.link}
                href={kakaoMapLink(data.place)}
                target="_blank"
                rel="noopener noreferrer"
              >
                카카오맵에서 보기
              </a>
            </Section>
          ) : (
            // 진행 방식과 회의 서비스는 참여 조건 칩이 이미 보여 여기서 다시 쓰지 않는다 (2026-12-30 사용자 요청)
            <Section title="회의">
              {data.meetingUrl ? (
                <a
                  className={styles.link}
                  href={data.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={enterMeeting}
                >
                  {enterLabel}
                </a>
              ) : (
                <p className={styles.sub}>
                  참여가 확정되면 회의 링크가 보여요.
                </p>
              )}
              {data.alwaysOpen &&
                !closedRoom &&
                (data.myState === "HOST" ? (
                  <p className={styles.sub}>
                    지금 누가 있는지는 {room}에서 볼 수 있어요.
                  </p>
                ) : (
                  // 정원이 없어 참여는 되는데 회의방이 꽉 차 못 들어갈 수 있다. 직접 여는 길을 함께 보인다 (PRD 4.15 v0.43)
                  <>
                    <p className={styles.sub}>{roomLimit}</p>
                    <Link
                      href={
                        meId !== null
                          ? CREATE_ONLINE_PATH
                          : loginHref(CREATE_ONLINE_PATH)
                      }
                      className={buttonStyles.button}
                      data-variant="secondary"
                    >
                      비대면 스터디 만들기
                    </Link>
                  </>
                ))}
              {online &&
                !data.alwaysOpen &&
                data.myState === "MEMBER" &&
                data.status === "ACTIVE" &&
                !hasFinished(data, current) && (
                  // 참여자가 꼭 봐야 해 회색 글씨가 아니라 파란 띠로 둔다 (2026-12-30 사용자 요청)
                  <p className={styles.band} role="note">
                    {leaveSeat}
                  </p>
                )}
            </Section>
          )}

          <Section title={`참여자 ${data.memberCount}명`}>
            <ul className={styles.members}>
              {data.members.map((member) => (
                <li key={member.userId} className={styles.member}>
                  <span className={styles.nickname}>
                    <Link
                      href={`/users/${member.userId}`}
                      className={styles.profileLink}
                    >
                      {nicknameOf(member.nickname)}
                    </Link>
                    {member.userId === data.host.userId && (
                      <span className={styles.hostMark}>주최</span>
                    )}
                  </span>
                  <span className={styles.memberSide}>
                    <span className={styles.sub}>
                      {trustText(member.trust)}
                    </span>
                    {canReportMembers &&
                      member.userId !== meId &&
                      member.nickname !== null && (
                        <Button
                          variant="text"
                          aria-label={`${member.nickname} 신고`}
                          onClick={() => setReportTarget(member.userId)}
                        >
                          신고
                        </Button>
                      )}
                    {canKick && member.userId !== data.host.userId && (
                      <Button
                        variant="text"
                        aria-label={`${nicknameOf(member.nickname)} 내보내기`}
                        onClick={() => {
                          setKicked(false);
                          setKickTarget(member.userId);
                        }}
                      >
                        내보내기
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {/* 주최자 직전 이탈은 대면의 일이다. 비대면은 주최자가 나가도 회의방이 그대로라 보이지 않는다 (2026-12-27) */}
            {!online && (
              <p className={styles.fact}>{hostFact(data.host.stats)}</p>
            )}
            {kickedMember && (
              <KickMemberConfirm
                key={kickedMember.userId}
                studyId={data.id}
                userId={kickedMember.userId}
                nickname={nicknameOf(kickedMember.nickname)}
                roomName={room}
                onCancel={() => setKickTarget(null)}
                onDone={() => {
                  setKickTarget(null);
                  setKicked(true);
                }}
              />
            )}
            {canKick && !kickedMember && !kicked && (
              <p className={styles.sub}>
                {`${room}에서 방해하는 사람은 거기서 내보내 주세요.\n여기서 내보내면 채팅방에서도 나가고 이 스터디에 다시 참여할 수 없어요.`}
              </p>
            )}
            {kicked && (
              <p role="status" className={styles.guide}>
                {kickedText}
              </p>
            )}
            {reportedMember && (
              <ReportForm
                key={reportedMember.userId}
                targetType="USER"
                targetId={reportedMember.userId}
                targetLabel={`${nicknameOf(reportedMember.nickname)} 님`}
                onClose={() => setReportTarget(null)}
              />
            )}
            {/* 스터디(모집글) 신고는 참여하지 않은 회원에게만. 참여한 사람은 위에서 사람을 신고한다 */}
            {meId !== null && !joined && (
              <div>
                {reportTarget === "study" ? (
                  <ReportForm
                    targetType="STUDY"
                    targetId={data.id}
                    targetLabel="이 스터디"
                    onClose={() => setReportTarget(null)}
                  />
                ) : (
                  <Button
                    variant="text"
                    onClick={() => setReportTarget("study")}
                  >
                    이 스터디 신고
                  </Button>
                )}
              </div>
            )}
          </Section>
        </article>

        <aside className={styles.panel} aria-label="참여">
          <div className={styles.panelSummary}>
            <p className={`${styles.panelWhen} num`}>
              {data.alwaysOpen ? roomWhen : formatLongWhen(data.startAt)}
            </p>
            {seats}
          </div>
          <StudyActions
            study={data}
            now={current}
            names={names}
            onJoined={() => {
              if (online) setJoinedCard(true);
            }}
          />
        </aside>
      </div>
      {joinedCard && online && (
        <JoinedMeetingCard
          text={data.alwaysOpen ? roomLimit : leaveSeat}
          enterLabel={enterLabel}
          meetingUrl={data.meetingUrl}
          onEnter={() => {
            enterMeeting();
            setJoinedCard(false);
          }}
          onClose={() => setJoinedCard(false)}
        />
      )}
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {children}
    </section>
  );
}

function Message({ text }: { text: string }) {
  return (
    <main className={styles.page}>
      <div className={styles.message}>
        <p>{text}</p>
        <Link href="/" className={buttonStyles.button} data-variant="secondary">
          목록으로
        </Link>
      </div>
    </main>
  );
}
