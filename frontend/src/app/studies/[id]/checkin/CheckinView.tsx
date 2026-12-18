"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import buttonStyles from "@/components/Button.module.css";
import { TextField } from "@/components/TextField";
import {
  checkInByCode,
  checkInByLocation,
  fetchAttendance,
  issueCheckinCode,
  type AttendanceStatus,
  type CheckinMethod,
} from "@/lib/api/checkins";
import { isApiError } from "@/lib/api/errors";
import { fetchStudy, type StudyDetail } from "@/lib/api/studies";
import {
  browserPosition,
  checkinErrorText,
  checkinResultLabel,
  checkinWindowOf,
  locationFailureOf,
  retryOnceOnLockTimeout,
  type GetPosition,
  type LocationFailure,
} from "@/lib/checkin";
import { useMetaOptions, useSession } from "@/lib/session";
import { formatClockOf, formatLongWhen, nicknameOf } from "@/lib/studyFormat";
import styles from "./CheckinView.module.css";

type Props = {
  /** 주소의 id. 숫자가 아니면 없는 스터디로 본다 */
  id: string;
  /** 지금 시각. 테스트에서 고정한다 */
  now?: () => Date;
  /** 위치 한 번 받기. 테스트에서 바꿔 끼운다 */
  getPosition?: GetPosition;
};

/** 시간창 경계를 지나면 버튼 상태가 바뀌도록 화면 시각을 다시 읽는 간격(ms) */
const CLOCK_TICK_MS = 15_000;

/**
 * 체크인 (PRD 5장 SCR-07, PLAN T-029·T-089). 참여자·주최자가 쓴다.
 * - 대면: 버튼을 누른 순간에만 위치를 받아 보내고, 위치를 쓸 수 없으면(권한 거부·GPS 실패) 주최자가 보여 주는
 *   일회용 코드로 체크인한다(PRD 4.6). 주최자는 체크인한 뒤 코드를 받아 보여 준다.
 * - 비대면: 위치를 묻지 않는다. 주최자는 "체크인하고 코드 받기" 한 번으로 체크인과 코드 발급을 하고(API 5장),
 *   참여자는 화상 통화에서 들은 코드를 입력한다.
 * 주최자는 참여자의 체크인 여부를 본다.
 */
export function CheckinView({
  id,
  now = () => new Date(),
  getPosition = browserPosition,
}: Props) {
  const studyId = /^\d+$/.test(id) ? Number(id) : undefined;
  const session = useSession();
  const meta = useMetaOptions();
  const study = useQuery({
    queryKey: ["study", studyId],
    queryFn: ({ signal }) => fetchStudy(studyId!, signal),
    enabled: studyId !== undefined && session.status === "member",
    retry: (count, error) => !isApiError(error, "NOT_FOUND") && count < 2,
  });
  const member =
    study.data?.myState === "MEMBER" || study.data?.myState === "HOST";
  const attendance = useQuery({
    queryKey: ["attendance", studyId],
    queryFn: ({ signal }) => fetchAttendance(studyId!, signal),
    enabled: member && study.data?.status === "ACTIVE",
  });

  if (studyId === undefined || isApiError(study.error, "NOT_FOUND")) {
    return <Message text="스터디를 찾을 수 없어요." />;
  }
  if (session.status === "anonymous") {
    return (
      <Message
        text="로그인한 참여자만 체크인할 수 있어요."
        href="/login"
        cta="로그인"
      />
    );
  }
  if (study.isError || session.status === "error" || attendance.isError) {
    return (
      <Message
        text={"체크인 정보를 불러오지 못했어요.\n잠시 뒤 새로고침해 주세요."}
      />
    );
  }
  if (!study.data || !meta.data) return <Loading />;

  const data = study.data;
  const back = { href: `/studies/${data.id}`, cta: "스터디 보기" };
  if (!member) {
    return (
      <Message text="이 스터디의 참여자만 체크인할 수 있어요." {...back} />
    );
  }
  if (data.status !== "ACTIVE") {
    return <Message text="끝났거나 열리지 않은 스터디예요." {...back} />;
  }
  if (!attendance.data) return <Loading />;

  return (
    <CheckinPanel
      study={data}
      attendance={attendance.data}
      radiusM={meta.data.checkin.radiusMeters}
      now={now}
      getPosition={getPosition}
    />
  );
}

type Position = Awaited<ReturnType<GetPosition>>;

/** 위치를 받지 못한 것. 서버 오류(`ApiError`)와 나누어 코드 입력으로 넘긴다 */
class LocationUnavailable extends Error {
  constructor(readonly failure: LocationFailure) {
    super(failure);
  }
}

type Notice = { text: string; tone: "ok" | "error" };

function CheckinPanel({
  study,
  attendance,
  radiusM,
  now,
  getPosition,
}: {
  study: StudyDetail;
  attendance: AttendanceStatus;
  radiusM: number;
  now: () => Date;
  getPosition: GetPosition;
}) {
  const queryClient = useQueryClient();
  const host = study.myState === "HOST";
  const [current, setCurrent] = useState(now);
  useEffect(() => {
    const timer = setInterval(() => setCurrent(now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, [now]);

  const [notice, setNotice] = useState<Notice | null>(null);
  /** 위치를 쓸 수 없어 코드 입력으로 넘어간 이유. 없으면 위치 체크인 화면이다 */
  const [codeReason, setCodeReason] = useState<LocationFailure | null>(null);
  const [code, setCode] = useState("");
  /** 두 번 연속 락 대기 초과로 실패한 요청. 재시도 버튼이 같은 요청을 다시 보낸다 */
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const lastPosition = useRef<Position | undefined>(undefined);
  const [issued, setIssued] = useState<{
    code: string;
    expiresAt: string;
  } | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["attendance", study.id] });
  };
  const fail = (error: unknown, again: () => void) => {
    setNotice({ text: checkinErrorText(error, radiusM), tone: "error" });
    setRetry(isApiError(error, "LOCK_TIMEOUT") ? () => again : null);
    if (
      isApiError(error, "STUDY_CLOSED") ||
      isApiError(error, "CHECKIN_METHOD_NOT_ALLOWED")
    ) {
      void queryClient.invalidateQueries({ queryKey: ["study", study.id] });
    }
  };

  const locate = useMutation({
    mutationFn: async (known?: Position) => {
      let position = known;
      if (!position) {
        try {
          position = await getPosition();
        } catch (error) {
          throw new LocationUnavailable(locationFailureOf(error));
        }
      }
      const sent = position;
      // 재시도는 위치를 다시 묻지 않고 같은 요청을 보낸다
      lastPosition.current = sent;
      const response = await retryOnceOnLockTimeout(() =>
        checkInByLocation(study.id, {
          latitude: sent.latitude,
          longitude: sent.longitude,
          accuracyM: sent.accuracy,
        }),
      );
      return { response, accuracy: sent.accuracy, position: sent };
    },
    onMutate: () => {
      setNotice(null);
      setRetry(null);
    },
    onSuccess: ({ response, accuracy }) => {
      setNotice({
        text: `${checkinResultLabel(response.result)}으로 체크인했어요.\n장소에서 ${response.distanceM}m (위치 오차 ±${Math.round(accuracy)}m)`,
        tone: "ok",
      });
      refresh();
    },
    onError: (error) => {
      if (error instanceof LocationUnavailable) {
        if (host) {
          // 주최자는 코드로 체크인할 수 없다 (코드는 주최자 체크인 뒤에만 발급된다, API 5장)
          setNotice({
            text: hostLocationText(error.failure),
            tone: "error",
          });
        } else {
          setCodeReason(error.failure);
        }
        return;
      }
      // 반경 밖은 코드로 넘기지 않는다. 코드는 위치 권한 거부·GPS 실패의 대체 수단이다 (PRD 4.6)
      const sent = lastPosition.current;
      fail(error, () => locate.mutate(sent));
    },
  });

  const byCode = useMutation({
    mutationFn: (value: string) =>
      retryOnceOnLockTimeout(() => checkInByCode(study.id, value)),
    onMutate: () => {
      setNotice(null);
      setRetry(null);
    },
    onSuccess: (response) => {
      setNotice({
        text: `${checkinResultLabel(response.result)}으로 체크인했어요.`,
        tone: "ok",
      });
      refresh();
    },
    onError: (error, value) => fail(error, () => byCode.mutate(value)),
  });

  const issue = useMutation({
    mutationFn: () => retryOnceOnLockTimeout(() => issueCheckinCode(study.id)),
    onMutate: () => {
      setNotice(null);
      setRetry(null);
    },
    onSuccess: (data) => {
      setIssued(data);
      // 비대면은 첫 발급이 주최자 체크인이기도 하다
      refresh();
    },
    onError: (error) => fail(error, () => issue.mutate()),
  });

  const online = study.kind === "ONLINE";
  const phase = checkinWindowOf(study, current);
  const mine = attendance.mine;
  const busy = locate.isPending || byCode.isPending || issue.isPending;
  const codeValid = /^\d{6}$/.test(code);

  const noticeLine = notice && (
    <p
      role={notice.tone === "error" ? "alert" : "status"}
      className={styles.result}
      data-tone={notice.tone}
    >
      {notice.text}
    </p>
  );
  const retryButton = retry && (
    <Button variant="secondary" disabled={busy} onClick={retry}>
      다시 시도
    </Button>
  );

  /** 코드 입력. 대면은 위치를 쓸 수 없을 때, 비대면 참여자는 처음부터 쓴다 */
  const codeForm = (guide: string, locationRetry: boolean) => (
    <form
      className={styles.codeForm}
      onSubmit={(event) => {
        event.preventDefault();
        if (codeValid) byCode.mutate(code);
      }}
    >
      <p className={styles.band}>{guide}</p>
      {noticeLine}
      <TextField
        label="체크인 코드"
        value={code}
        onChange={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        hint="숫자 6자리"
      />
      <Button
        type="submit"
        variant="primary"
        disabled={busy || !codeValid}
        pending={byCode.isPending}
        pendingLabel="확인하는 중…"
      >
        코드로 체크인
      </Button>
      {retryButton}
      {locationRetry && (
        <Button
          variant="text"
          disabled={busy}
          onClick={() => {
            setCodeReason(null);
            setNotice(null);
            setRetry(null);
          }}
        >
          위치로 다시 시도
        </Button>
      )}
    </form>
  );

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <Link href={`/studies/${study.id}`} className={styles.back}>
          ← 스터디로 돌아가기
        </Link>
        <h1 className={styles.title}>체크인</h1>
        <p className={styles.sub}>{study.title}</p>
      </header>

      <dl className={styles.facts}>
        <div>
          <dt>시작</dt>
          <dd>{formatLongWhen(study.startAt)}</dd>
        </div>
        <div>
          <dt>체크인</dt>
          <dd className="num">
            {formatClockOf(study.checkinOpensAt)} ~{" "}
            {formatClockOf(study.checkinClosesAt)}
          </dd>
        </div>
        {study.place && (
          <div>
            <dt>장소</dt>
            <dd>{study.place.name}</dd>
          </div>
        )}
        {online && (
          <div>
            <dt>진행</dt>
            <dd>
              비대면
              {study.meetingUrl && (
                <>
                  {" · "}
                  <a
                    href={study.meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                  >
                    회의 들어가기
                  </a>
                </>
              )}
            </dd>
          </div>
        )}
      </dl>

      <section className={styles.section} aria-label="내 체크인">
        {mine.checkedIn ? (
          <div className={styles.done}>
            <p className={styles.doneTitle}>
              {checkinResultLabel(mine.result)}으로 체크인했어요
            </p>
            <p className={styles.sub}>
              <span className="num">{formatClockOf(mine.checkedInAt)}</span> ·{" "}
              {methodLabel(mine.method)}
            </p>
            {notice?.tone === "ok" && noticeLine}
          </div>
        ) : phase === "before" ? (
          <>
            <Button variant="primary" disabled>
              체크인하기
            </Button>
            <p className={styles.guide}>
              {formatClockOf(study.checkinOpensAt)}부터 체크인할 수 있어요.
            </p>
          </>
        ) : phase === "closed" ? (
          <p className={styles.guide}>
            체크인 시간이 지났어요.
            {host
              ? ""
              : "\n체크인하지 않았으면 노쇼 후보가 되고, 알림을 받은 뒤 이의를 신청할 수 있어요."}
          </p>
        ) : online && host ? (
          <>
            <p className={styles.band}>
              누르면 체크인되고 참여자에게 알려 줄 코드가 나와요.
            </p>
            {noticeLine}
            <Button
              variant="primary"
              disabled={busy}
              pending={issue.isPending}
              pendingLabel="체크인하는 중…"
              onClick={() => issue.mutate()}
            >
              체크인하고 코드 받기
            </Button>
            {retryButton}
          </>
        ) : online ? (
          codeForm(
            "주최자가 화상 통화에서 알려 주는 코드 6자리를 입력해 주세요.",
            false,
          )
        ) : codeReason === null ? (
          <>
            <p className={styles.band}>
              버튼을 누를 때 한 번만 위치를 확인해요.
              {"\n"}장소에서 {radiusM}m 안이면 체크인돼요.
            </p>
            {noticeLine}
            <Button
              variant="primary"
              disabled={busy}
              pending={locate.isPending}
              pendingLabel="위치 확인하는 중…"
              onClick={() => locate.mutate(undefined)}
            >
              체크인하기
            </Button>
            {retryButton}
          </>
        ) : (
          codeForm(codeGuide(codeReason), true)
        )}
      </section>

      {host && mine.checkedIn && phase === "open" && (
        <section className={styles.section} aria-labelledby="checkin-code">
          <h2 id="checkin-code" className={styles.sectionTitle}>
            체크인 코드
          </h2>
          <p className={styles.sub}>
            {online
              ? "화상 통화에서 참여자에게 알려 주세요."
              : "위치가 안 잡히는 참여자에게 보여 주세요."}
          </p>
          {issued && (
            <>
              <p className={`${styles.code} num`} aria-label="발급한 코드">
                {issued.code}
              </p>
              <p className={styles.sub}>
                {formatClockOf(issued.expiresAt)}까지 쓸 수 있어요.
                {"\n"}새 코드를 받으면 이 코드는 쓸 수 없어요.
              </p>
            </>
          )}
          {notice?.tone === "error" && noticeLine}
          <Button
            variant={issued ? "secondary" : "primary"}
            disabled={busy}
            pending={issue.isPending}
            pendingLabel="받는 중…"
            onClick={() => issue.mutate()}
          >
            {issued ? "새 코드 받기" : "코드 보여 주기"}
          </Button>
          {retryButton}
        </section>
      )}

      {host && attendance.members && (
        <section className={styles.section} aria-labelledby="checkin-members">
          <h2 id="checkin-members" className={styles.sectionTitle}>
            체크인{" "}
            <span className="num">
              {attendance.members.filter((m) => m.checkedIn).length}/
              {attendance.members.length}명
            </span>
          </h2>
          <ul className={styles.members}>
            {attendance.members.map((person) => (
              <li key={person.userId} className={styles.member}>
                <span>{nicknameOf(person.nickname)}</span>
                <span
                  className={styles.memberState}
                  data-checked={person.checkedIn}
                >
                  {person.checkedIn ? "체크인함" : "아직"}
                </span>
              </li>
            ))}
          </ul>
          <Button variant="text" onClick={refresh}>
            새로고침
          </Button>
        </section>
      )}
    </main>
  );
}

function codeGuide(reason: LocationFailure): string {
  return reason === "denied"
    ? "위치 권한이 꺼져 있어요.\n주최자가 보여 주는 코드 6자리를 입력해 주세요."
    : "위치를 확인하지 못했어요.\n주최자가 보여 주는 코드 6자리를 입력해 주세요.";
}

function hostLocationText(failure: LocationFailure): string {
  return failure === "denied"
    ? "위치 권한이 꺼져 있어요.\n주최자는 위치로 체크인해야 코드를 받을 수 있어요.\n브라우저 설정에서 이 사이트의 위치 권한을 허용해 주세요."
    : "위치를 확인하지 못했어요.\n창가나 바깥에서 다시 눌러 주세요.";
}

function methodLabel(method: CheckinMethod): string {
  switch (method) {
    case "LOCATION":
      return "위치로 체크인";
    case "CODE":
      return "코드로 체크인";
    case "ONLINE_HOST":
      return "코드 발급으로 체크인";
  }
}

function Loading() {
  return (
    <main className={styles.page} aria-busy="true">
      <p className={styles.sub}>불러오는 중…</p>
    </main>
  );
}

function Message({
  text,
  href = "/",
  cta = "목록으로",
}: {
  text: string;
  href?: string;
  cta?: string;
}) {
  return (
    <main className={styles.page}>
      <div className={styles.message}>
        <p>{text}</p>
        <Link
          href={href}
          className={buttonStyles.button}
          data-variant="secondary"
        >
          {cta}
        </Link>
      </div>
    </main>
  );
}
