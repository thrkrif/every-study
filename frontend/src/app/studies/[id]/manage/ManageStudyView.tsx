"use client";

import {
  meetingGuide,
  meetingRoomName,
  meetingServiceNames,
  meetingServiceOf,
  withJosa,
} from "@/lib/meeting";
import { MeetingLinkGuide } from "@/components/MeetingLinkGuide";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import buttonStyles from "@/components/Button.module.css";
import { PlacePicker } from "@/components/PlacePicker";
import { DateSelect } from "@/components/DateSelect";
import { TimeSelect } from "@/components/TimeSelect";
import { DurationPicker } from "@/components/DurationPicker";
import { Stepper } from "@/components/Stepper";
import { TextAreaField } from "@/components/TextAreaField";
import { TextField } from "@/components/TextField";
import { isApiError } from "@/lib/api/errors";
import {
  changeStudyCapacity,
  closeStudy,
  fetchStudy,
  leaveStudy,
  updateStudy,
  type StudyDetail,
} from "@/lib/api/studies";
import type { PlaceResult } from "@/lib/kakaoMap";
import { useMetaOptions, useSession } from "@/lib/session";
import {
  canCancelStudy,
  canCloseRoom,
  closeRoomErrorText,
  manageErrorText,
} from "@/lib/studyActions";
import { formatLongWhen, nicknameOf } from "@/lib/studyFormat";
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  dateOptions,
  descriptionProblem,
  formatClock,
  formatDuration,
  isPastStart,
  titleProblem,
  toStartAt,
  type StudyRules,
} from "../../new/rules";
import styles from "./ManageStudyView.module.css";

type Props = {
  /** 주소의 id. 숫자가 아니면 없는 스터디로 본다 */
  id: string;
  /** 장소 검색. 테스트에서 바꿔 끼운다 */
  searchPlaces?: (keyword: string) => Promise<PlaceResult[]>;
  /** 지금 시각. 테스트에서 고정한다 */
  now?: () => Date;
};

/**
 * 내 스터디 관리 (PRD 5장 화면 6, PLAN T-026). 주최자만 쓴다. 제목·소개와 정원은 언제든 바꾸고, 일정·장소는
 * 참여자가 없고 시작 전일 때만 바꾼다(`scheduleEditable`). 참여자 목록과 대기 인원도 여기서 본다.
 * 비대면 상시 공부방(PRD 4.15)은 일정·정원·대기가 없고, 회의 링크를 언제든 바꾸며 "공부방 닫기"로 닫는다.
 */
export function ManageStudyView({ id, searchPlaces, now }: Props) {
  const studyId = /^\d+$/.test(id) ? Number(id) : undefined;
  const session = useSession();
  const meta = useMetaOptions();
  const study = useQuery({
    queryKey: ["study", studyId],
    queryFn: ({ signal }) => fetchStudy(studyId!, signal),
    enabled: studyId !== undefined && session.status === "member",
    retry: (count, error) => !isApiError(error, "NOT_FOUND") && count < 2,
  });

  if (studyId === undefined || isApiError(study.error, "NOT_FOUND")) {
    return <Message text="스터디를 찾을 수 없어요." />;
  }
  if (session.status === "anonymous") {
    return (
      <Message
        text="로그인한 주최자만 관리할 수 있어요."
        href="/login"
        cta="로그인"
      />
    );
  }
  if (study.isError || session.status === "error") {
    return (
      <Message
        text={"스터디를 불러오지 못했어요.\n잠시 뒤 새로고침해 주세요."}
      />
    );
  }
  if (!study.data || !meta.data) {
    return (
      <main className={styles.page} aria-busy="true">
        <p className={styles.sub}>불러오는 중…</p>
      </main>
    );
  }
  const data = study.data;
  if (data.myState !== "HOST" || data.status !== "ACTIVE") {
    return (
      <Message
        text={
          data.myState !== "HOST"
            ? "주최자만 관리할 수 있어요."
            : "끝났거나 열리지 않은 스터디는 바꿀 수 없어요."
        }
        href={`/studies/${data.id}`}
        cta="스터디 보기"
      />
    );
  }
  return (
    <ManageForm
      study={data}
      rules={
        // 비대면은 정원 상한(PRD 4.14 v0.35)과 개설 범위(PRD 4.2 v0.38)가 따로 있다
        data.kind === "ONLINE"
          ? {
              ...meta.data.study,
              capacityMax: meta.data.online.capacityMax,
              openableDays: meta.data.online.openableDays,
            }
          : meta.data.study
      }
      searchPlaces={searchPlaces}
      now={now}
    />
  );
}

function ManageForm({
  study,
  rules,
  searchPlaces,
  now = () => new Date(),
}: {
  study: StudyDetail;
  rules: StudyRules;
  searchPlaces?: Props["searchPlaces"];
  now?: () => Date;
}) {
  const queryClient = useQueryClient();
  const refresh = (data: StudyDetail) => {
    queryClient.setQueryData(["study", study.id], data);
    void queryClient.invalidateQueries({ queryKey: ["studies"] });
    void queryClient.invalidateQueries({ queryKey: ["my-studies"] });
  };

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <Link href={`/studies/${study.id}`} className={styles.back}>
          ← 스터디로 돌아가기
        </Link>
        <h1 className={styles.title}>스터디 관리</h1>
        <p className={styles.sub}>{study.title}</p>
      </header>

      <TextSection study={study} onSaved={refresh} />
      {study.kind === "ONLINE" && (
        <MeetingSection study={study} now={now} onSaved={refresh} />
      )}
      {!study.alwaysOpen && (
        <>
          <ScheduleSection
            study={study}
            rules={rules}
            searchPlaces={searchPlaces}
            now={now}
            onSaved={refresh}
          />
          <CapacitySection study={study} rules={rules} onSaved={refresh} />

          <Section title={`대기 ${study.waitingCount ?? 0}명`}>
            <p className={styles.sub}>
              {(study.waitingCount ?? 0) > 0
                ? "정원을 늘리면 대기 중인 분들에게 자리가 났다고 알려요."
                : "대기 중인 분이 없어요."}
            </p>
          </Section>
        </>
      )}

      <Section title={`참여자 ${study.memberCount}명`}>
        <ul className={styles.members}>
          {study.members.map((member) => (
            <li key={member.userId} className={styles.member}>
              <span>
                {nicknameOf(member.nickname)}
                {member.userId === study.host.userId && (
                  <span className={styles.hostMark}>주최</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      {canCancelStudy(study, now()) && <CancelSection study={study} />}
      {canCloseRoom(study) && <CloseRoomSection study={study} />}
    </main>
  );
}

type Saved = { text: string; tone: "ok" | "error" } | null;

function useSave<T>(
  study: Pick<StudyDetail, "memberCount" | "kind">,
  request: (input: T) => Promise<StudyDetail>,
  onSaved: (data: StudyDetail) => void,
  okText: string,
) {
  const [saved, setSaved] = useState<Saved>(null);
  const mutation = useMutation({
    mutationFn: request,
    onSuccess: (data) => {
      onSaved(data);
      setSaved({ text: okText, tone: "ok" });
    },
    onError: (error) =>
      setSaved({
        text: manageErrorText(
          error,
          study.memberCount,
          study.kind === "ONLINE",
        ),
        tone: "error",
      }),
  });
  return { saved, setSaved, mutation };
}

function ResultLine({ saved }: { saved: Saved }) {
  if (!saved) return null;
  return (
    <p
      role={saved.tone === "error" ? "alert" : "status"}
      className={styles.result}
      data-tone={saved.tone}
    >
      {saved.text}
    </p>
  );
}

/** 제목·소개: 진행 중이면 언제든 바꿀 수 있다 */
function TextSection({
  study,
  onSaved,
}: {
  study: StudyDetail;
  onSaved: (data: StudyDetail) => void;
}) {
  const [title, setTitle] = useState(study.title);
  const [description, setDescription] = useState(study.description);
  const [touched, setTouched] = useState(false);
  const { saved, setSaved, mutation } = useSave(
    study,
    (input: { title?: string; description?: string }) =>
      updateStudy(study.id, input),
    onSaved,
    "저장했어요.",
  );
  const titleError = touched ? titleProblem(title) : undefined;
  const descriptionError = touched
    ? descriptionProblem(description)
    : undefined;
  const changed =
    title.trim() !== study.title || description.trim() !== study.description;

  return (
    <Section title="기본 정보">
      <TextField
        label="제목"
        value={title}
        onChange={(value) => {
          setTitle(value);
          setSaved(null);
        }}
        maxLength={TITLE_MAX}
        error={titleError}
      />
      <TextAreaField
        label="소개"
        optional
        value={description}
        onChange={(value) => {
          setDescription(value);
          setSaved(null);
        }}
        maxLength={DESCRIPTION_MAX}
        error={descriptionError}
      />
      <ResultLine saved={saved} />
      <Button
        variant="primary"
        disabled={!changed}
        pending={mutation.isPending}
        pendingLabel="저장하는 중…"
        onClick={() => {
          setTouched(true);
          if (titleProblem(title) || descriptionProblem(description)) return;
          mutation.mutate({
            ...(title.trim() !== study.title && { title: title.trim() }),
            ...(description.trim() !== study.description && {
              description: description.trim(),
            }),
          });
        }}
      >
        저장
      </Button>
    </Section>
  );
}

/**
 * 비대면 회의 링크. 상시 공부방은 참여자가 있어도 언제든 바꾸고, 바꾸면 서버가 채팅방에 알린다 (PRD 4.15).
 * 날짜를 정해 만든 예전 비대면은 주최자 혼자이고 시작 전일 때만 바꾼다 (PRD 4.2 v0.38).
 */
function MeetingSection({
  study,
  now,
  onSaved,
}: {
  study: StudyDetail;
  now: () => Date;
  onSaved: (data: StudyDetail) => void;
}) {
  const meta = useMetaOptions();
  const services = meta.data?.online.meetingServices ?? [];
  const [url, setUrl] = useState(study.meetingUrl ?? "");
  const [touched, setTouched] = useState(false);
  const { saved, setSaved, mutation } = useSave(
    study,
    (meetingUrl: string) => updateStudy(study.id, { meetingUrl }),
    onSaved,
    "회의 링크를 바꿨어요.",
  );
  // 상시 공부방은 링크를 오래 쓰므로 바꿀 때도 만료되지 않는 링크를 만드는 방법을 보인다 (PRD 4.15)
  const guideService = services.find(
    (service) =>
      service.code ===
      (meetingServiceOf(url, services) ?? study.meetingService),
  );
  const problem = !url.trim()
    ? "회의 링크를 넣어 주세요."
    : meetingServiceOf(url, services)
      ? undefined
      : `${meetingServiceNames(services)}의 https 링크만 넣을 수 있어요.`;
  // 예전 비대면은 참여자가 있으면 링크를 못 바꾼다. 참여자를 서로 다른 방으로 나누지 못하게 하기 위해서다 (PRD 4.2 v0.38)
  if (!study.alwaysOpen && !study.scheduleEditable) {
    return (
      <Section title="회의 링크">
        <p className={styles.lockedLink}>{study.meetingUrl}</p>
        <p className={styles.band} role="note">
          {lockedText(study, now(), "회의 링크는")}
        </p>
      </Section>
    );
  }
  return (
    <Section title="회의 링크">
      <TextField
        label="회의 링크"
        type="url"
        inputMode="url"
        value={url}
        onChange={(value) => {
          setUrl(value);
          setSaved(null);
        }}
        hint={
          study.alwaysOpen
            ? "참여한 사람에게만 보여요.\n바꾸면 채팅방에 링크가 바뀌었다고 알려요."
            : "참여가 확정된 사람에게만 보여요.\n참여자가 생기면 바꿀 수 없어요."
        }
        error={touched ? problem : undefined}
      />
      {study.alwaysOpen && guideService && (
        <MeetingLinkGuide guide={meetingGuide(guideService)} />
      )}
      <ResultLine saved={saved} />
      <Button
        variant="primary"
        disabled={url.trim() === (study.meetingUrl ?? "")}
        pending={mutation.isPending}
        pendingLabel="저장하는 중…"
        onClick={() => {
          setTouched(true);
          if (problem) return;
          mutation.mutate(url.trim());
        }}
      >
        저장
      </Button>
    </Section>
  );
}

/**
 * 일정·장소·회의 링크를 못 바꾸는 이유와 할 일 (PRD 4.2). "참여자가 있거나 이미 시작해서"처럼 뭉뚱그리지 않고 지금 이유를
 * 말한다. 아래에서 스터디를 취소할 수 있으면 취소하고 새로 만들기를(참여자가 있으면 채팅방에 먼저 알리기를), 대면에 참여자가
 * 있으면 주최 넘기기를 안내한다. 시간을 정한 비대면은 승계하지 않아 참여자가 있어도 취소할 수 있다 (PRD 4.13 v0.42).
 */
function lockedText(study: StudyDetail, now: Date, what: string): string {
  const started = now.getTime() >= new Date(study.startAt).getTime();
  const alone = study.memberCount <= 1;
  const reason = started ? "이미 시작해서" : "참여자가 있어서";
  const next = canCancelStudy(study, now)
    ? alone
      ? "바꾸려면 아래에서 스터디를 취소하고 새로 만들어 주세요."
      : "바꾸려면 채팅방에 알린 뒤 아래에서 스터디를 취소하고 새로 만들어 주세요."
    : alone || study.kind === "ONLINE"
      ? "바꾸려면 새 스터디를 만들어 주세요."
      : "바꾸려면 주최를 넘기고 새 스터디를 만들어 주세요.";
  return `${reason} ${what} 바꿀 수 없어요.\n${next}`;
}

/** KST 날짜·시각을 화면 입력값(날짜, 오전/오후, 시, 분)으로 나눈다 */
function startParts(startAt: string) {
  const kst = new Date(new Date(startAt).getTime() + 9 * 60 * 60 * 1000);
  const hour = kst.getUTCHours();
  return {
    date: kst.toISOString().slice(0, 10),
    period: hour < 12 ? ("AM" as const) : ("PM" as const),
    hour12: hour % 12 === 0 ? 12 : hour % 12,
    minute: kst.getUTCMinutes(),
  };
}

/**
 * 일정·장소. 참여자가 있거나 시작했으면 잠그고 새 스터디를 안내한다 (PRD 4.2). 서버도 같은 규칙으로 막으므로
 * (`SCHEDULE_LOCKED`) 화면이 오래된 상태여도 안전하다.
 */
function ScheduleSection({
  study,
  rules,
  searchPlaces,
  now,
  onSaved,
}: {
  study: StudyDetail;
  rules: StudyRules;
  searchPlaces?: Props["searchPlaces"];
  now: () => Date;
  onSaved: (data: StudyDetail) => void;
}) {
  const initial = useMemo(() => startParts(study.startAt), [study.startAt]);
  const dates = useMemo(
    () => dateOptions(now(), rules.openableDays),
    // 화면을 연 날을 기준으로 한 번만 만든다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules.openableDays],
  );
  const [date, setDate] = useState(initial.date);
  const [period, setPeriod] = useState<"AM" | "PM">(initial.period);
  const [hour12, setHour12] = useState(initial.hour12);
  const [minute, setMinute] = useState(initial.minute);
  const [duration, setDuration] = useState(
    study.durationMin ?? rules.durationMinMinutes,
  );
  // 지금 장소를 처음 값으로 둔다. 새로 고르기 전까지는 같은 값을 다시 보낸다. 비대면은 장소가 없다
  const [place, setPlace] = useState<PlaceResult | undefined>(
    study.place
      ? {
          id: "current",
          name: study.place.name,
          address: study.place.address,
          roadAddress: "",
          latitude: study.place.latitude,
          longitude: study.place.longitude,
        }
      : undefined,
  );
  const online = study.kind === "ONLINE";
  const sectionTitle = online ? "일정" : "일정·장소";
  const [problem, setProblem] = useState<string>();
  const { saved, setSaved, mutation } = useSave(
    study,
    (input: Parameters<typeof updateStudy>[1]) => updateStudy(study.id, input),
    onSaved,
    "일정과 장소를 저장했어요.",
  );

  if (!study.scheduleEditable) {
    return (
      <Section title={sectionTitle}>
        <p className={`${styles.locked} num`}>
          {formatLongWhen(study.startAt)} ·{" "}
          {formatDuration(study.durationMin ?? 0)}
        </p>
        {study.place && <p className={styles.sub}>{study.place.name}</p>}
        <p className={styles.band} role="note">
          {lockedText(study, now(), online ? "일정은" : "일정·장소는")}
        </p>
        <Link
          href="/studies/new"
          className={buttonStyles.button}
          data-variant="secondary"
        >
          새 스터디 만들기
        </Link>
      </Section>
    );
  }

  const minuteOfDay =
    ((hour12 % 12) + (period === "PM" ? 12 : 0)) * 60 + minute;
  const durationMax = rules.durationMaxMinutes;
  const effectiveDuration = Math.min(duration, durationMax);

  const save = () => {
    if (isPastStart(date, minuteOfDay, now())) {
      setProblem("지금보다 이후 시각을 골라 주세요.");
      return;
    }
    setProblem(undefined);
    mutation.mutate({
      startAt: toStartAt(date, minuteOfDay),
      durationMin: effectiveDuration,
      ...(place && {
        place: {
          name: place.name,
          address: place.roadAddress || place.address,
          latitude: place.latitude,
          longitude: place.longitude,
        },
      }),
    });
  };
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setSaved(null);
      setProblem(undefined);
    };

  return (
    <Section title={sectionTitle}>
      <p className={styles.band}>
        참여자가 한 명이라도 생기면 {online ? "일정은" : "일정과 장소는"} 바꿀
        수 없어요.
      </p>
      <DateSelect
        label="날짜"
        options={dates}
        value={date}
        onChange={edit(setDate)}
      />
      <TimeSelect
        label="시작 시각"
        period={period}
        hour12={hour12}
        minute={minute}
        minuteUnit={rules.startMinuteUnit}
        onPeriodChange={edit(setPeriod)}
        onHourChange={edit(setHour12)}
        onMinuteChange={edit(setMinute)}
      />
      <p className={`${styles.picked} num`} aria-live="polite">
        {formatClock(minuteOfDay)}
      </p>
      <DurationPicker
        label="진행 시간"
        value={effectiveDuration}
        min={rules.durationMinMinutes}
        max={durationMax}
        step={rules.durationMinuteUnit}
        format={formatDuration}
        onChange={edit(setDuration)}
      />
      {!online && (
        <PlacePicker
          value={place}
          onChange={edit(setPlace)}
          search={searchPlaces}
        />
      )}
      {problem && (
        <p className={styles.result} role="alert" data-tone="error">
          {problem}
        </p>
      )}
      <ResultLine saved={saved} />
      <Button
        variant="primary"
        pending={mutation.isPending}
        pendingLabel="저장하는 중…"
        onClick={save}
      >
        {sectionTitle} 저장
      </Button>
    </Section>
  );
}

/** 정원: 늘리면 대기자에게 알림이 가고, 참여자 수보다 줄일 수 없다 */
function CapacitySection({
  study,
  rules,
  onSaved,
}: {
  study: StudyDetail;
  rules: StudyRules;
  onSaved: (data: StudyDetail) => void;
}) {
  const [capacity, setCapacity] = useState(study.capacity ?? rules.capacityMin);
  const { saved, setSaved, mutation } = useSave(
    study,
    (value: number) => changeStudyCapacity(study.id, value),
    onSaved,
    "정원을 바꿨어요.",
  );
  return (
    <Section title="정원">
      <Stepper
        label="정원 (나를 포함)"
        value={capacity}
        min={rules.capacityMin}
        max={rules.capacityMax}
        format={(value) => `${value}명`}
        onChange={(value) => {
          setCapacity(value);
          setSaved(null);
        }}
      />
      <p className={styles.sub}>
        지금 참여자는 {study.memberCount}명이에요.{"\n"}그보다 적게 줄일 수
        없어요.
      </p>
      <ResultLine saved={saved} />
      <Button
        variant="primary"
        disabled={capacity === study.capacity}
        pending={mutation.isPending}
        pendingLabel="바꾸는 중…"
        onClick={() => mutation.mutate(capacity)}
      >
        정원 바꾸기
      </Button>
    </Section>
  );
}

/**
 * 주최자 혼자일 때 스터디 취소 (PRD 4.13A). 서버는 주최자 나가기와 같고(남은 참여자가 없으면 파투) 기록·감점이 없다.
 * 링크나 설정을 잘못 넣었을 때 아무도 없으면 고치거나 취소하고, 참여자가 있으면 나가서 새로 만든다 (PRD 4.2 v0.38).
 */
function CancelSection({ study }: { study: StudyDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () => leaveStudy(study.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["study", study.id] });
      router.push(`/studies/${study.id}`);
    },
  });
  return (
    <Section title="스터디 취소">
      <p className={styles.sub}>
        {study.memberCount > 1
          ? // 시간을 정한 비대면은 승계하지 않아 참여자가 있어도 취소할 수 있다 (PRD 4.13 v0.42)
            "지금 취소하면 참여 중인 분들에게 알리고 채팅방도 닫혀요.\n기록이나 감점은 없어요."
          : "아직 참여자가 없어 지금 취소하면 스터디가 바로 없어져요.\n기록이나 감점은 없어요."}
      </p>
      {confirming ? (
        <div role="alertdialog" aria-label="스터디를 취소할까요?">
          <p className={styles.sub}>스터디를 취소할까요?</p>
          {cancel.isError && (
            <p role="alert" className={styles.sub}>
              {manageErrorText(cancel.error, study.memberCount)}
            </p>
          )}
          <Button
            variant="secondary"
            disabled={cancel.isPending}
            onClick={() => setConfirming(false)}
          >
            돌아가기
          </Button>
          <Button
            variant="primary"
            pending={cancel.isPending}
            pendingLabel="취소하는 중…"
            onClick={() => cancel.mutate()}
          >
            스터디 취소
          </Button>
        </div>
      ) : (
        <Button variant="secondary" onClick={() => setConfirming(true)}>
          스터디 취소하기
        </Button>
      )}
    </Section>
  );
}

/**
 * 상시 공부방 닫기 (PRD 4.15). 참여자가 있어도 언제든 닫을 수 있고 감점이 없다. 닫으면 참여자에게 알리고 채팅방도 닫힌다.
 * 회의방(디스코드 등)은 우리 서비스 밖이라 그대로 남는다고 함께 알린다.
 */
function CloseRoomSection({ study }: { study: StudyDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const close = useMutation({
    mutationFn: () => closeStudy(study.id),
    onSuccess: async (data) => {
      queryClient.setQueryData(["study", study.id], data);
      await queryClient.invalidateQueries({ queryKey: ["studies"] });
      await queryClient.invalidateQueries({ queryKey: ["my-studies"] });
      router.push(`/studies/${study.id}`);
    },
  });
  const others = study.memberCount - 1;
  return (
    <Section title="공부방 닫기">
      <p className={styles.sub}>
        {others > 0
          ? `닫으면 참여 중인 ${others}명에게 알리고 채팅방도 닫혀요.\n기록이나 감점은 없어요.`
          : "닫으면 목록에서 사라지고 채팅방도 닫혀요.\n기록이나 감점은 없어요."}
      </p>
      {confirming ? (
        <div role="alertdialog" aria-label="공부방을 닫을까요?">
          <p className={styles.sub}>공부방을 닫을까요?</p>
          <p className={styles.sub}>
            {`닫은 공부방은 다시 열 수 없어요.\n${withJosa(meetingRoomName(study.meetingService), "은/는")} 그대로 남으니 필요하면 직접 지워 주세요.`}
          </p>
          {close.isError && (
            <p role="alert" className={styles.sub}>
              {closeRoomErrorText(close.error)}
            </p>
          )}
          <Button
            variant="secondary"
            disabled={close.isPending}
            onClick={() => setConfirming(false)}
          >
            돌아가기
          </Button>
          <Button
            variant="primary"
            pending={close.isPending}
            pendingLabel="닫는 중…"
            onClick={() => close.mutate()}
          >
            공부방 닫기
          </Button>
        </div>
      ) : (
        <Button variant="secondary" onClick={() => setConfirming(true)}>
          공부방 닫기
        </Button>
      )}
    </Section>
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
