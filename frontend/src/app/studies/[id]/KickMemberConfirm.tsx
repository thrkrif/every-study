"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { kickMember } from "@/lib/api/studies";
import { kickErrorText } from "@/lib/studyActions";
import styles from "./StudyDetailView.module.css";

/**
 * 비대면 주최자의 내보내기 확인 창 (PRD 4.13 v0.35, FR-1304, DESIGN 6장 상세). 내보내면 그 사람은 회의 링크·채팅방이
 * 막히고 이 스터디에 다시 참여할 수 없다. 이미 받은 링크로는 회의방에 들어갈 수 있으므로 회의방에서도 차단하라고 함께 안내한다.
 */
export function KickMemberConfirm({
  studyId,
  userId,
  nickname,
  roomName,
  onDone,
  onCancel,
}: {
  studyId: number;
  userId: number;
  nickname: string;
  /** 바깥 회의 공간 이름 (예: 디스코드 채널, `meetingRoomName`) */
  roomName: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const kick = useMutation({
    mutationFn: () => kickMember(studyId, userId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["study", studyId] });
      onDone();
    },
  });

  const title = `${nickname} 님을 내보낼까요?`;
  return (
    <div role="alertdialog" aria-label={title} className={styles.confirm}>
      <p className={styles.confirmTitle}>{title}</p>
      <p className={styles.sub}>
        회의 링크와 채팅방이 더 보이지 않고, 이 스터디에는 다시 참여할 수
        없어요.
      </p>
      <p className={styles.sub}>
        이미 받은 링크로 다시 오지 못하게 {roomName}에서도 막아 주세요.
      </p>
      {kick.isError && (
        <p role="alert" className={styles.guide}>
          {kickErrorText(kick.error)}
        </p>
      )}
      <div className={styles.confirmActions}>
        <Button
          variant="secondary"
          onClick={onCancel}
          disabled={kick.isPending}
        >
          돌아가기
        </Button>
        <Button
          variant="primary"
          pending={kick.isPending}
          pendingLabel="내보내는 중…"
          onClick={() => kick.mutate()}
        >
          내보내기
        </Button>
      </div>
    </div>
  );
}
