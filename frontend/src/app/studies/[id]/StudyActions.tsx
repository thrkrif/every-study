"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { hasFinished } from "@/lib/studyFormat";
import { useState } from "react";
import { Button } from "@/components/Button";
import buttonStyles from "@/components/Button.module.css";
import { fetchPublicProfile } from "@/lib/api/profile";
import {
  cancelWaiting,
  fetchLeavePreview,
  joinStudy,
  leaveStudy,
  recordMeetingEntry,
  registerWaiting,
  type LeavePreview,
  type StudyDetail,
} from "@/lib/api/studies";
import {
  actionErrorText,
  actionOf,
  jobCategoryOf,
  leaveConfirmText,
  leftNotice,
  ratedAttendance,
  shouldRefetchAfter,
  canCancelStudy,
} from "@/lib/studyActions";
import { showsCheckinLink } from "@/lib/checkin";
import { LEAVE_SEAT_REMINDER, meetingEnterLabel } from "@/lib/meeting";
import { loginHref } from "@/lib/returnTo";
import { useMetaOptions, useSession } from "@/lib/session";
import styles from "./StudyDetailView.module.css";

type Props = {
  study: StudyDetail;
  now: Date;
  /** 직군 코드 → 이름 */
  names: ReadonlyMap<string, string>;
  /** 참여가 된 뒤. 비대면이면 상세가 참여 직후 카드를 띄운다 */
  onJoined?: () => void;
};

/**
 * 상세의 참여·대기·나가기 영역 (PLAN T-024, DESIGN 6장 상세). 무엇을 보여 줄지는 `actionOf` 가 정하고 여기서는
 * 요청과 결과 안내만 맡는다. 나가기는 사전 조회 결과를 확인 창에 보여 준 뒤에 보낸다.
 */
export function StudyActions({ study, now, names, onJoined }: Props) {
  const queryClient = useQueryClient();
  const session = useSession();
  const meta = useMetaOptions();
  const [message, setMessage] = useState<{
    text: string;
    tone: "ok" | "error";
  } | null>(null);
  const [preview, setPreview] = useState<LeavePreview | null>(null);
  const me = session.status === "member" ? session.me : null;
  const minRate = study.entryCriteria.minAttendanceRate;
  // 출석률 기준이 있을 때만 내 지표를 읽는다. 마이페이지와 같은 키라 캐시를 함께 쓴다
  const profile = useQuery({
    queryKey: ["public-profile", me?.id],
    queryFn: ({ signal }) => fetchPublicProfile(me!.id, signal),
    enabled: me !== null && minRate !== null,
  });
  const myAttendance = profile.data?.attendance ?? null;

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["study", study.id] });
    await queryClient.invalidateQueries({ queryKey: ["studies"] });
  };
  const fail = (error: unknown) => {
    setMessage({
      text: actionErrorText(error, {
        minRate,
        myRate: ratedAttendance(myAttendance),
        online: study.kind === "ONLINE",
      }),
      tone: "error",
    });
    if (shouldRefetchAfter(error)) void refresh();
  };
  const succeed = (text: string) => {
    setMessage({ text, tone: "ok" });
    setPreview(null);
    void refresh();
  };

  const join = useMutation({
    mutationFn: () => joinStudy(study.id),
    onSuccess: () => {
      succeed("참여했어요.");
      onJoined?.();
    },
    onError: fail,
  });
  const wait = useMutation({
    mutationFn: () => registerWaiting(study.id),
    onSuccess: () => succeed("대기를 등록했어요.\n자리가 나면 알려 드려요."),
    onError: fail,
  });
  const unwait = useMutation({
    mutationFn: () => cancelWaiting(study.id),
    onSuccess: () => succeed("대기를 취소했어요."),
    onError: fail,
  });
  const askLeave = useMutation({
    mutationFn: () => fetchLeavePreview(study.id),
    onSuccess: (result) => {
      setMessage(null);
      setPreview(result);
    },
    onError: fail,
  });
  const leave = useMutation({
    mutationFn: () => leaveStudy(study.id),
    onSuccess: (result) => succeed(leftNotice(result)),
    onError: (error) => {
      setPreview(null);
      fail(error);
    },
  });

  const action = actionOf({
    study,
    now,
    session: session.status,
    onboarded: me?.onboarded ?? false,
    jobCategory: jobCategoryOf(meta.data?.jobs ?? [], me?.jobCode ?? null),
    jobNames: names,
    myAttendance,
  });
  const busy =
    join.isPending ||
    wait.isPending ||
    unwait.isPending ||
    askLeave.isPending ||
    leave.isPending;

  const result = message && (
    <p
      role={message.tone === "error" ? "alert" : "status"}
      className={styles.result}
      data-tone={message.tone}
    >
      {message.text}
    </p>
  );

  if (preview) {
    const confirm = leaveConfirmText(preview, study.kind === "ONLINE");
    return (
      <div
        role="alertdialog"
        aria-label={confirm.title}
        className={styles.confirm}
      >
        <p className={styles.confirmTitle}>{confirm.title}</p>
        {confirm.lines.map((line) => (
          <p key={line} className={styles.sub}>
            {line}
          </p>
        ))}
        {/* 휴대폰에서는 이 창이 이미 화면 아래 고정 패널 안에 있다. 버튼 줄을 따로 고정하면(BottomBar)
            설명 문구를 덮어서, 문구 아래에 그대로 쌓는다 (T-096) */}
        <div className={styles.confirmActions}>
          <Button
            variant="secondary"
            onClick={() => setPreview(null)}
            disabled={leave.isPending}
          >
            돌아가기
          </Button>
          <Button
            variant="primary"
            pending={leave.isPending}
            pendingLabel="처리하는 중…"
            onClick={() => leave.mutate()}
          >
            {confirm.confirm}
          </Button>
        </div>
      </div>
    );
  }

  // 체크인 시간에는 체크인이 이 화면의 주요 버튼이다 (DESIGN 5장 하단 고정 CTA "체크인하기")
  const checkin = showsCheckinLink(study, now);
  const checkinLink = checkin && (
    <Link
      href={`/studies/${study.id}/checkin`}
      className={buttonStyles.button}
      data-variant="primary"
    >
      체크인하기
    </Link>
  );

  // 비대면이 열려 있으면 회의방 들어가기가 이 화면의 주요 버튼이다 (2026-12-27, 열린 공부방에서 가장 먼저 할 일).
  // 누르면 링크를 열면서 기다리지 않고 입장을 남긴다. 상시 공부방의 최근 입장 인원이 이것으로 센다 (PRD 4.15)
  const meetingLink = study.kind === "ONLINE" &&
    study.meetingUrl &&
    study.status === "ACTIVE" &&
    !hasFinished(study, now) && (
      <a
        href={study.meetingUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonStyles.button}
        data-variant="primary"
        onClick={() => {
          recordMeetingEntry(study.id)
            .then(refresh)
            .catch(() => {});
        }}
      >
        {meetingEnterLabel(study.meetingService)}
      </a>
    );

  switch (action.kind) {
    case "none":
      return (
        <>
          {result}
          {action.text && <p className={styles.guide}>{action.text}</p>}
          {checkinLink}
        </>
      );
    case "login":
      return (
        <Link
          href={loginHref(`/studies/${study.id}`)}
          className={buttonStyles.button}
          data-variant="primary"
        >
          로그인하고 참여하기
        </Link>
      );
    case "onboarding":
      return (
        <>
          <p className={styles.guide}>
            닉네임·직군·지역을 입력하면 참여할 수 있어요.
          </p>
          <Link
            href="/onboarding"
            className={buttonStyles.button}
            data-variant="primary"
          >
            프로필 입력하기
          </Link>
        </>
      );
    case "join-blocked":
      return (
        <>
          {result}
          <p className={styles.guide}>{action.text}</p>
        </>
      );
    case "join":
      return (
        <>
          {result}
          <p className={styles.guide}>
            {study.capacity === null
              ? "언제든 들어오고 나갈 수 있어요."
              : `${study.capacity - study.memberCount}자리 남았어요.`}
          </p>
          <Button
            variant="primary"
            disabled={busy}
            pending={join.isPending}
            pendingLabel="신청하는 중…"
            onClick={() => join.mutate()}
          >
            참여하기
          </Button>
        </>
      );
    case "wait":
      return (
        <>
          {result}
          <p className={styles.guide}>{action.note}</p>
          <Button
            variant="primary"
            disabled={busy}
            pending={wait.isPending}
            pendingLabel="등록하는 중…"
            onClick={() => wait.mutate()}
          >
            대기하기
          </Button>
        </>
      );
    case "cancel-wait":
      return (
        <>
          {result}
          <p className={styles.guide}>{action.note}</p>
          <Button
            variant="secondary"
            disabled={busy}
            pending={unwait.isPending}
            pendingLabel="취소하는 중…"
            onClick={() => unwait.mutate()}
          >
            대기 취소
          </Button>
        </>
      );
    case "leave":
      return (
        <>
          {result}
          <p className={styles.guide}>{action.text}</p>
          {/* 시간을 정한 비대면은 회의방에서만 나가면 자리가 남는다. 나가기 버튼 가까이에서 한 번 더 알린다 (2026-12-30 사용자 요청) */}
          {!action.host &&
            study.kind === "ONLINE" &&
            !study.alwaysOpen &&
            study.status === "ACTIVE" &&
            !hasFinished(study, now) && (
              <p className={styles.band} role="note">
                {LEAVE_SEAT_REMINDER}
              </p>
            )}
          {checkinLink}
          {meetingLink}
          <Link
            href={`/studies/${study.id}/chat`}
            className={buttonStyles.button}
            data-variant={checkin || meetingLink ? "secondary" : "primary"}
          >
            채팅
          </Link>
          {action.host && study.status === "ACTIVE" && (
            <Link
              href={`/studies/${study.id}/manage`}
              className={buttonStyles.button}
              data-variant="secondary"
            >
              스터디 관리
            </Link>
          )}
          <Button
            variant="secondary"
            disabled={busy}
            pending={askLeave.isPending}
            pendingLabel="확인하는 중…"
            onClick={() => askLeave.mutate()}
          >
            {action.host
              ? canCancelStudy(study, now)
                ? "스터디 취소하기"
                : study.alwaysOpen
                  ? "공부방 닫기"
                  : study.kind === "ONLINE"
                    ? "나가기"
                    : "주최 그만두기"
              : // 비대면은 열린 공부방이라 확인 창도 "나갈까요?"다. 대면은 시작 전에만 나가므로 참여 취소다
                study.kind === "ONLINE"
                ? "나가기"
                : "참여 취소"}
          </Button>
        </>
      );
  }
}
