"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BottomBar } from "@/components/BottomBar";
import { Button } from "@/components/Button";
import { CheckChips } from "@/components/CheckChips";
import { ChoiceChips } from "@/components/ChoiceChips";
import { PlacePicker } from "@/components/PlacePicker";
import { MeetingLinkGuide } from "@/components/MeetingLinkGuide";
import { ProgressSteps } from "@/components/ProgressSteps";
import { DateSelect } from "@/components/DateSelect";
import { TimeSelect } from "@/components/TimeSelect";
import { DurationPicker } from "@/components/DurationPicker";
import { Stepper } from "@/components/Stepper";
import { TextAreaField } from "@/components/TextAreaField";
import { TextField } from "@/components/TextField";
import { isApiError } from "@/lib/api/errors";
import { districtsOf, type MeetingService } from "@/lib/api/meta";
import { createStudy, type StudyKind } from "@/lib/api/studies";
import type { PlaceResult } from "@/lib/kakaoMap";
import {
  acceptingServices,
  meetingGuide,
  meetingRoomName,
  meetingServiceName,
  meetingServiceOf,
  withJosa,
} from "@/lib/meeting";
import { useMetaOptions, useSession } from "@/lib/session";
import {
  CREATE_STEPS,
  DESCRIPTION_MAX,
  TITLE_MAX,
  dateOptions,
  descriptionProblem,
  districtOfAddress,
  fieldTarget,
  formatClock,
  formatDuration,
  isPastStart,
  titleProblem,
  toStartAt,
  type CreateStep,
  type StudyRules,
} from "./rules";
import styles from "./CreateStudyFlow.module.css";

type Props = {
  /** 장소 검색. 테스트에서 바꿔 끼운다 */
  searchPlaces?: (keyword: string) => Promise<PlaceResult[]>;
  /** 지금 시각. 테스트에서 고정한다 */
  now?: () => Date;
  /** 처음 골라 둘 진행 방식. 없으면 대면 (주소의 `?kind=online`, PRD 4.15 v0.43) */
  initialKind?: StudyKind;
};

/**
 * 스터디 만들기 (PRD 4.2, 5장 화면 5, DESIGN 6장 개설). 한 화면에 질문 하나, 마지막에 요약을 보고 만든다.
 * 온보딩을 마친 회원만 쓸 수 있다.
 */
export function CreateStudyFlow(props: Props) {
  const session = useSession();
  const router = useRouter();
  const meta = useMetaOptions();

  useEffect(() => {
    if (session.status === "anonymous") router.replace("/login");
    if (session.status === "member" && !session.me.onboarded)
      router.replace("/onboarding");
  }, [session, router]);

  if (session.status === "error" || meta.isError) {
    return (
      <main className={styles.page}>
        <p className={styles.notice} role="alert">
          서버에 연결하지 못했어요.{"\n"}잠시 뒤 새로고침해 주세요.
        </p>
      </main>
    );
  }
  if (
    session.status !== "member" ||
    !session.me.onboarded ||
    meta.data === undefined
  ) {
    return <main className={styles.page} aria-busy="true" />;
  }
  return (
    <CreateStudyForm
      {...props}
      rules={meta.data.study}
      topics={meta.data.topics}
      jobs={meta.data.jobs}
      regions={meta.data.regions}
      meetingServices={meta.data.online.meetingServices}
      onlineCapacityMax={meta.data.online.capacityMax}
      onlineOpenableDays={meta.data.online.openableDays}
    />
  );
}

type FormProps = Props & {
  rules: StudyRules;
  topics: { code: string; name: string }[];
  jobs: { code: string; name: string }[];
  regions: Parameters<typeof districtsOf>[0];
  meetingServices: MeetingService[];
  /** 시간을 정한 비대면의 정원 상한 (PRD 4.14 v0.35). 대면은 `rules.capacityMax` */
  onlineCapacityMax: number;
  /** 시간을 정한 비대면의 개설 범위. 오늘부터 며칠 뒤까지 (PRD 4.2 v0.38) */
  onlineOpenableDays: number;
};

type Errors = Partial<Record<string, string>>;

function CreateStudyForm({
  rules,
  topics,
  jobs,
  regions,
  meetingServices,
  onlineCapacityMax,
  onlineOpenableDays,
  searchPlaces,
  now = () => new Date(),
  initialKind = "OFFLINE",
}: FormProps) {
  const router = useRouter();
  const districts = useMemo(() => districtsOf(regions), [regions]);
  const allDates = useMemo(
    () => dateOptions(now(), rules.openableDays),
    // 화면을 연 날을 기준으로 한 번만 만든다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules.openableDays],
  );

  const [step, setStep] = useState<CreateStep>("about");
  const [touched, setTouched] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [topic, setTopic] = useState<string>();
  const [targetJobs, setTargetJobs] = useState<string[]>([]);
  // 기본은 오늘 (T-111, 사용자 요청)
  const [date, setDate] = useState<string | undefined>(() => allDates[0]?.date);
  const [period, setPeriod] = useState<"AM" | "PM">("PM");
  const [hour12, setHour12] = useState<number>();
  const [minute, setMinute] = useState<number>(0);
  const [duration, setDuration] = useState(120);
  const [kind, setKind] = useState<StudyKind>(initialKind);
  // 비대면을 열어 두는 시간. 기본은 계속 열어 두는 상시 공부방이다 (PRD 4.15 v0.42)
  const [alwaysOpen, setAlwaysOpen] = useState(true);
  const [place, setPlace] = useState<PlaceResult>();
  const [meetingUrl, setMeetingUrl] = useState("");
  // 고른 회의 서비스. 고르면 그 서비스의 예시와 링크 받는 방법을 보인다 (DESIGN 6장 개설)
  const [pickedService, setPickedService] = useState<string>();
  const [capacity, setCapacity] = useState(
    Math.min(Math.max(4, rules.capacityMin), rules.capacityMax),
  );
  const [minRate, setMinRate] = useState<number | null>(null);
  const online = kind === "ONLINE";
  // 상시 공부방: 날짜·정원 없이 닫을 때까지 열린 비대면 (PRD 4.15)
  const roomOpen = online && alwaysOpen;
  const capacityMax = online ? onlineCapacityMax : rules.capacityMax;
  const onlineDates = allDates.slice(0, onlineOpenableDays + 1);
  // 시간을 정한 비대면은 초대 링크가 만료되기 전에 열리게 개설 범위가 짧다 (PRD 4.2 v0.38)
  const dates = online ? onlineDates : allDates;
  // 비대면에서 대면으로 바꾸면 정원이 상한을 넘을 수 있어 보낼 때 맞춘다
  const effectiveCapacity = Math.min(capacity, capacityMax);
  // 비대면은 일시를 진행 방식 단계에서 "정한 시간에만 열기"를 고른 자리에 바로 펼쳐 고르므로 일시 단계가 없다
  // (2026-12-30 사용자 요청). 상시 공부방은 날짜·정원이 없어 정원 단계도 건너뛴다 (PRD 4.15)
  const steps = online
    ? CREATE_STEPS.filter(
        (item) => item !== "schedule" && !(alwaysOpen && item === "people"),
      )
    : CREATE_STEPS;
  // 비대면은 출석과 무관한 열린 방이라 입장 기준이 없다 (PRD 4.2 v0.35)
  const effectiveMinRate = online ? null : minRate;

  const minuteOfDay =
    hour12 === undefined
      ? undefined
      : ((hour12 % 12) + (period === "PM" ? 12 : 0)) * 60 + minute;
  const durationMax = rules.durationMaxMinutes;
  const effectiveDuration = Math.min(duration, durationMax);
  const district = place
    ? districtOfAddress(place.address, districts)
    : undefined;
  const meetingService = meetingServiceOf(meetingUrl, meetingServices);
  const choosableServices = acceptingServices(meetingServices);
  const pickedServiceInfo = choosableServices.find(
    (service) => service.code === pickedService,
  );
  // 바깥 회의 공간 이름. 서비스를 고르기 전에는 "디스코드 채널이나 ZEP 스페이스" (PRD 4.15 v0.48)
  const room = meetingRoomName(pickedServiceInfo?.code ?? null);

  const clear = (key: string) =>
    setServerErrors((errors) => ({ ...errors, [key]: undefined }));
  // 고른 날짜가 범위 밖이면 오늘로 돌린다
  const keepDateWithin = (options: typeof allDates) => {
    if (date && !options.some((option) => option.date === date))
      setDate(allDates[0]?.date);
  };

  // 일시를 고르지 못한 이유. 대면은 일시 단계, 시간을 정한 비대면은 진행 방식 단계에서 쓴다
  function scheduleProblem(): Errors {
    if (!date || !dates.some((option) => option.date === date))
      return { startAt: "날짜를 골라 주세요." };
    if (minuteOfDay === undefined)
      return { startAt: "시작 시각을 골라 주세요." };
    if (isPastStart(date, minuteOfDay, now()))
      return { startAt: "지금보다 뒤의 시각을 골라 주세요." };
    if (effectiveDuration < rules.durationMinMinutes)
      return {
        durationMin: `진행 시간은 ${formatDuration(rules.durationMinMinutes)} 이상이어야 해요.`,
      };
    return {};
  }

  // 단계마다 다음으로 넘어가지 못하는 이유. 없으면 undefined
  function problemOf(target: CreateStep): Errors {
    switch (target) {
      case "about":
        return {
          title: titleProblem(title),
          description: descriptionProblem(description),
        };
      case "topic":
        return { topicCode: topic ? undefined : "주제를 골라 주세요." };
      case "schedule":
        return scheduleProblem();
      case "place":
        if (kind === "ONLINE") {
          // 일시가 화면에서 서비스보다 위에 있어 먼저 본다
          const schedule = alwaysOpen ? {} : scheduleProblem();
          if (Object.values(schedule).some(Boolean)) return schedule;
          if (!pickedServiceInfo)
            return { meetingService: "회의 서비스를 골라 주세요." };
          if (!meetingUrl.trim())
            return { meetingUrl: "회의 링크를 넣어 주세요." };
          if (!meetingService)
            return {
              meetingUrl: `${pickedServiceInfo.name} 링크가 아니에요.\n${meetingGuide(pickedServiceInfo).placeholder} 처럼 https 링크를 넣어 주세요.`,
            };
          return {};
        }
        if (!place) return { place: "장소를 골라 주세요." };
        if (!district)
          return {
            place: "주소에서 지역을 찾지 못했어요.\n다른 장소를 골라 주세요.",
          };
        return {};
      default:
        return {};
    }
  }

  const stepErrors = problemOf(step);
  const blocker = Object.values(stepErrors).find(Boolean);
  const errorOf = (key: string) =>
    serverErrors[key] ?? (touched ? stepErrors[key] : undefined);

  const save = useMutation({
    mutationFn: () =>
      createStudy({
        kind,
        title: title.trim(),
        description: description.trim(),
        topicCode: topic!,
        targetJobCodes: targetJobs,
        ...(online
          ? { meetingUrl: meetingUrl.trim(), alwaysOpen }
          : {
              place: {
                name: place!.name,
                address: place!.roadAddress || place!.address,
                latitude: place!.latitude,
                longitude: place!.longitude,
              },
            }),
        ...(roomOpen
          ? {}
          : {
              startAt: toStartAt(date!, minuteOfDay!),
              durationMin: effectiveDuration,
              capacity: effectiveCapacity,
            }),
        minAttendanceRate: effectiveMinRate,
      }),
    onSuccess: ({ id }) => router.push(`/studies/${id}`),
    onError: (error) => {
      if (isApiError(error, "ONBOARDING_REQUIRED")) {
        router.replace("/onboarding");
        return;
      }
      if (isApiError(error, "UNAUTHENTICATED")) {
        router.replace("/login");
        return;
      }
      if (isApiError(error, "VALIDATION_FAILED")) {
        const errors: Errors = {};
        let first: CreateStep | undefined;
        for (const fieldError of error.fieldErrors) {
          const found = fieldTarget(fieldError.field);
          if (!found) continue;
          // 비대면은 일시를 진행 방식 단계에서 고른다
          const target =
            online && found.step === "schedule"
              ? { ...found, step: "place" as const }
              : found;
          errors[target.key] ??= fieldError.message;
          if (!steps.includes(target.step)) continue;
          if (
            first === undefined ||
            steps.indexOf(target.step) < steps.indexOf(first)
          )
            first = target.step;
        }
        if (first) {
          setServerErrors(errors);
          setStep(first);
        }
      }
    },
  });

  const index = steps.indexOf(step);
  const isLast = step === "review";
  const saveFailed =
    save.isError &&
    !isApiError(save.error, "VALIDATION_FAILED") &&
    !isApiError(save.error, "ONBOARDING_REQUIRED") &&
    !isApiError(save.error, "UNAUTHENTICATED");

  function goNext() {
    if (blocker) {
      setTouched(true);
      return;
    }
    setTouched(false);
    if (isLast) save.mutate();
    else setStep(steps[index + 1]);
  }

  const topicName = topics.find((item) => item.code === topic)?.name;
  const districtLabel = districts.find((item) => item.code === district)?.label;

  // 날짜·시작 시각·진행 시간. 대면은 일시 단계에, 시간을 정한 비대면은 진행 방식 단계에 둔다
  const scheduleFields = (
    <>
      {date && minuteOfDay !== undefined && (
        <p className={`${styles.picked} num`} aria-live="polite">
          {pickedDateLabel(dates, date)} · {formatClock(minuteOfDay)}
        </p>
      )}
      <DateSelect
        label="날짜"
        options={dates}
        value={date}
        onChange={(value) => {
          setDate(value);
          clear("startAt");
        }}
      />
      <TimeSelect
        label="시작 시각"
        period={period}
        hour12={hour12}
        minute={minute}
        minuteUnit={rules.startMinuteUnit}
        onPeriodChange={setPeriod}
        onHourChange={(value) => {
          setHour12(value);
          clear("startAt");
        }}
        onMinuteChange={setMinute}
      />
      {errorOf("startAt") && (
        <p className={styles.fieldError} role="alert">
          {errorOf("startAt")}
        </p>
      )}
      <DurationPicker
        label="진행 시간"
        value={effectiveDuration}
        min={rules.durationMinMinutes}
        max={durationMax}
        step={rules.durationMinuteUnit}
        format={formatDuration}
        onChange={(value) => {
          setDuration(value);
          clear("durationMin");
        }}
      />
      {errorOf("durationMin") && (
        <p className={styles.fieldError} role="alert">
          {errorOf("durationMin")}
        </p>
      )}
    </>
  );

  return (
    <main className={styles.page}>
      <ProgressSteps current={index + 1} total={steps.length} />
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          goNext();
        }}
      >
        {step === "about" && (
          <section className={styles.step} aria-labelledby="step-title">
            <h1 id="step-title" className={styles.question}>
              어떤 스터디인가요?
            </h1>
            <TextField
              label="제목"
              value={title}
              onChange={(value) => {
                setTitle(value);
                clear("title");
              }}
              maxLength={TITLE_MAX}
              error={errorOf("title")}
              placeholder="예: 같이 공부해요"
            />
            <TextAreaField
              label="소개"
              optional
              value={description}
              onChange={(value) => {
                setDescription(value);
                clear("description");
              }}
              maxLength={DESCRIPTION_MAX}
              hint="무엇을 어떻게 하는지, 준비물이 있는지 적어 주세요."
              error={errorOf("description")}
            />
          </section>
        )}

        {step === "topic" && (
          <section className={styles.step} aria-labelledby="step-title">
            <h1 id="step-title" className={styles.question}>
              주제와 함께할 직군을 골라 주세요
            </h1>
            <ChoiceChips
              legend="주제"
              choices={topics.map((item) => ({
                value: item.code,
                label: item.name,
              }))}
              value={topic}
              onChange={(value) => {
                setTopic(value);
                clear("topicCode");
              }}
            />
            {errorOf("topicCode") && (
              <p className={styles.fieldError} role="alert">
                {errorOf("topicCode")}
              </p>
            )}
            <CheckChips
              legend="희망 직군 (선택)"
              choices={jobs.map((item) => ({
                value: item.code,
                label: item.name,
              }))}
              values={targetJobs}
              onChange={(values) => {
                setTargetJobs(values);
                clear("targetJobCodes");
              }}
            />
            <p className={styles.help}>
              {targetJobs.length === 0
                ? "고르지 않으면 직군과 상관없이 누구나 신청할 수 있어요."
                : "고른 직군의 회원만 신청할 수 있어요."}
            </p>
            {errorOf("targetJobCodes") && (
              <p className={styles.fieldError} role="alert">
                {errorOf("targetJobCodes")}
              </p>
            )}
          </section>
        )}

        {step === "schedule" && (
          <section className={styles.step} aria-labelledby="step-title">
            <h1 id="step-title" className={styles.question}>
              언제 만날까요?
            </h1>
            <p className={styles.band}>
              참여자가 한 명이라도 생기면 일정과 장소는 바꿀 수 없어요.
            </p>
            {scheduleFields}
          </section>
        )}

        {step === "place" && (
          <section className={styles.step} aria-labelledby="step-title">
            <h1 id="step-title" className={styles.question}>
              어떻게 만날까요?
            </h1>
            <ChoiceChips
              legend="진행 방식"
              choices={[
                { value: "OFFLINE", label: "대면" },
                { value: "ONLINE", label: "비대면" },
              ]}
              value={kind}
              onChange={(value) => {
                setKind(value as StudyKind);
                // 비대면 범위 밖의 날짜를 골라 두었으면 오늘로 돌린다
                if (value === "ONLINE") keepDateWithin(onlineDates);
                setTouched(false);
                clear("place");
                clear("meetingUrl");
              }}
            />

            {kind === "OFFLINE" ? (
              <>
                <PlacePicker
                  value={place}
                  onChange={(value) => {
                    setPlace(value);
                    clear("place");
                  }}
                  search={searchPlaces}
                  error={errorOf("place")}
                />
                {districtLabel && (
                  <p className={styles.help}>지역: {districtLabel}</p>
                )}
              </>
            ) : (
              <>
                <ChoiceChips
                  legend="스터디를 열어 두는 시간"
                  choices={[
                    { value: "ALWAYS", label: "계속 열어 두기" },
                    { value: "TIMED", label: "정한 시간에만 열기" },
                  ]}
                  value={alwaysOpen ? "ALWAYS" : "TIMED"}
                  onChange={(value) => {
                    setAlwaysOpen(value === "ALWAYS");
                    if (value === "TIMED") keepDateWithin(onlineDates);
                  }}
                />
                <p className={styles.help}>
                  {alwaysOpen
                    ? "날짜·정원 없이 계속 열어 두고, 원할 때 직접 닫아요."
                    : "아래에서 날짜와 시간을 정하고, 다음 화면에서 정원을 정해요.\n그 시간에만 열리고, 끝나는 시각에 자동으로 닫혀요."}
                </p>
                {/* 정한 시간에만 열기를 고르면 그 자리에서 일시를 고른다 (2026-12-30 사용자 요청) */}
                {!alwaysOpen && (
                  <>
                    {scheduleFields}
                    <p className={styles.help}>
                      비대면은 오늘부터 일주일 안의 날짜만 고를 수 있어요.
                      {"\n"}참여자가 한 명이라도 생기면 일정과 회의 링크는 바꿀
                      수 없어요.
                    </p>
                  </>
                )}
                {/* 닫히는 것은 우리 서비스의 공부방이고 디스코드 채널·ZEP 스페이스는 남는다 (2026-12-29 사용자 요청).
                    서비스를 고르면 그 이름으로, 고르기 전에는 둘 다 쓴다 (PRD 4.15 v0.48) */}
                <p className={styles.help}>
                  {`닫히는 건 모두의 스터디의 공부방이에요.\n직접 만든 ${withJosa(room, "은/는")} 그대로 남으니, 필요 없으면 직접 지워 주세요.`}
                </p>
                <ChoiceChips
                  legend="회의 서비스"
                  choices={choosableServices.map((service) => ({
                    value: service.code,
                    label: service.name,
                  }))}
                  value={pickedService}
                  onChange={(value) => {
                    setPickedService(value);
                    clear("meetingUrl");
                  }}
                />
                {errorOf("meetingService") && (
                  <p className={styles.fieldError} role="alert">
                    {errorOf("meetingService")}
                  </p>
                )}
                {pickedServiceInfo && (
                  <TextField
                    label="회의 링크"
                    type="url"
                    inputMode="url"
                    placeholder={meetingGuide(pickedServiceInfo).placeholder}
                    value={meetingUrl}
                    onChange={(value) => {
                      setMeetingUrl(value);
                      clear("meetingUrl");
                      // 다른 서비스의 링크를 붙여 넣으면 그 서비스로 바꿔 준다
                      const pasted = meetingServiceOf(value, meetingServices);
                      if (pasted && pasted !== pickedService)
                        setPickedService(pasted);
                    }}
                    hint={
                      alwaysOpen
                        ? "링크는 참여한 사람에게만 보이고, 나중에 관리 화면에서 바꿀 수 있어요."
                        : "링크는 참여한 사람에게만 보이고, 참여자가 생기면 바꿀 수 없어요."
                    }
                    error={errorOf("meetingUrl")}
                  />
                )}
                {pickedServiceInfo && (
                  <MeetingLinkGuide guide={meetingGuide(pickedServiceInfo)} />
                )}
                <p className={styles.band}>
                  {alwaysOpen
                    ? "날짜 없이 닫을 때까지 열려 있는 상시 공부방이에요.\n누구나 들어오고 나갈 수 있어요."
                    : "정한 시간 동안 누구나 들어오고 나갈 수 있는 공부방이에요."}
                  {/* 어느 서비스에나 맞는 말만 둔다. 서비스별 내보내는 방법은 링크 안내에 있다 (2026-12-30 사용자 요청) */}
                  {`\n방해하는 사람은 ${room}에서 막아야 해요.\n그곳에서 사람을 내보낼 수 있는 주최자 권한이 있는지 확인해 두세요.`}
                </p>
              </>
            )}
          </section>
        )}

        {step === "people" && (
          <section className={styles.step} aria-labelledby="step-title">
            <h1 id="step-title" className={styles.question}>
              몇 명이 함께할까요?
            </h1>
            <Stepper
              label="정원 (나를 포함)"
              value={effectiveCapacity}
              min={rules.capacityMin}
              max={capacityMax}
              format={(value) => `${value}명`}
              onChange={(value) => {
                setCapacity(value);
                clear("capacity");
              }}
            />
            {errorOf("capacity") && (
              <p className={styles.fieldError} role="alert">
                {errorOf("capacity")}
              </p>
            )}
            {online ? (
              <p className={styles.help}>
                비대면은 출석 체크가 없어 입장 기준을 두지 않아요.
              </p>
            ) : (
              <>
                <ChoiceChips
                  legend="최소 출석률"
                  choices={[
                    { value: "", label: "기준 없음" },
                    ...rules.minAttendanceRates.map((rate) => ({
                      value: String(rate),
                      label: `${rate}% 이상`,
                    })),
                  ]}
                  value={minRate === null ? "" : String(minRate)}
                  onChange={(value) => {
                    setMinRate(value === "" ? null : Number(value));
                    clear("minAttendanceRate");
                  }}
                />
                {errorOf("minAttendanceRate") && (
                  <p className={styles.fieldError} role="alert">
                    {errorOf("minAttendanceRate")}
                  </p>
                )}
                <p className={styles.help}>
                  출석 기록이 3회 미만인 신규 회원은 기준과 관계없이 참여할 수
                  있어요.
                </p>
              </>
            )}
          </section>
        )}

        {step === "review" && (
          <section className={styles.step} aria-labelledby="step-title">
            <h1 id="step-title" className={styles.question}>
              이대로 만들까요?
            </h1>
            <dl className={styles.summary}>
              <SummaryRow term="제목" value={title.trim()} />
              <SummaryRow term="주제" value={topicName ?? ""} />
              <SummaryRow
                term="희망 직군"
                value={
                  targetJobs.length === 0
                    ? "직군 무관"
                    : jobs
                        .filter((item) => targetJobs.includes(item.code))
                        .map((item) => item.name)
                        .join(", ")
                }
              />
              <SummaryRow
                term="일시"
                value={
                  roomOpen
                    ? "날짜 없이 언제든 (상시 공부방)"
                    : `${pickedDateLabel(dates, date!)} ${formatClock(minuteOfDay!)} · ${formatDuration(effectiveDuration)}${endsNextDay(minuteOfDay!, effectiveDuration)}`
                }
              />
              {kind === "ONLINE" ? (
                <SummaryRow
                  term="진행"
                  value={`비대면 · ${meetingServiceName(meetingService ?? null, meetingServices)}`}
                />
              ) : (
                <SummaryRow
                  term="장소"
                  value={`${place!.name} (${districtLabel})`}
                />
              )}
              <SummaryRow
                term="정원"
                value={roomOpen ? "정원 없음" : `${effectiveCapacity}명`}
              />
              <SummaryRow
                term="입장 기준"
                value={
                  effectiveMinRate === null
                    ? "출석률 기준 없음"
                    : `출석률 ${effectiveMinRate}% 이상`
                }
              />
            </dl>
            <p className={styles.band}>
              {roomOpen
                ? "제목·소개·회의 링크는 언제든 바꿀 수 있어요.\n관리 화면에서 언제든 공부방을 닫을 수 있어요."
                : online
                  ? "참여자가 생기면 일정과 회의 링크는 바꿀 수 없어요.\n제목·소개·정원은 언제든 바꿀 수 있어요."
                  : "참여자가 생기면 일정과 장소는 바꿀 수 없어요.\n제목·소개·정원은 언제든 바꿀 수 있어요."}
            </p>
          </section>
        )}

        <BottomBar
          note={
            saveFailed
              ? "만들지 못했어요.\n잠시 뒤 다시 시도해 주세요."
              : step !== "about" && touched
                ? blocker
                : undefined
          }
        >
          {index > 0 && (
            <Button
              variant="secondary"
              onClick={() => {
                setTouched(false);
                setStep(steps[index - 1]);
              }}
              disabled={save.isPending}
            >
              이전
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            pending={save.isPending}
            pendingLabel="만드는 중"
          >
            {isLast ? "만들기" : "다음"}
          </Button>
        </BottomBar>
      </form>
    </main>
  );
}

function SummaryRow({ term, value }: { term: string; value: string }) {
  return (
    <div className={styles.summaryRow}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function pickedDateLabel(
  dates: ReturnType<typeof dateOptions>,
  date: string,
): string {
  const option = dates.find((item) => item.date === date);
  const [, month, day] = date.split("-").map(Number);
  return `${month}월 ${day}일 (${option?.weekday ?? ""})`;
}

/** 자정을 넘겨 끝나면 끝나는 시각을 덧붙인다: " (다음날 오전 2:00까지)" (PRD 4.2 v0.36) */
function endsNextDay(minuteOfDay: number, durationMin: number): string {
  const end = minuteOfDay + durationMin;
  return end > 24 * 60 ? ` (다음날 ${formatClock(end - 24 * 60)}까지)` : "";
}
