package com.everystudy.chat.service;

import com.everystudy.chat.domain.ChatMessage;
import com.everystudy.chat.domain.ChatMessageKind;
import com.everystudy.chat.domain.ChatRoom;
import com.everystudy.chat.domain.ChatRoomStatus;
import com.everystudy.chat.repository.ChatMessageRepository;
import com.everystudy.chat.repository.ChatReadRepository;
import com.everystudy.chat.repository.ChatRoomRepository;
import com.everystudy.study.service.StudySessions;
import com.everystudy.user.service.PublicUser;
import com.everystudy.user.service.UserDirectory;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 채팅 목록 (PRD 4.12 v0.33, API 6장 {@code GET /me/chat-rooms}, PLAN T-106). 내가 {@code ACTIVE} 참여자(주최 포함)이고 방이
 * {@code OPEN} 인 것만, 최근 메시지 순(메시지가 없는 방은 뒤에 시작이 빠른 순)으로 마지막 메시지와 읽지 않은 수를 준다.
 *
 * <p>방이 많아도 쿼리 수는 고정이다: 내 스터디, 열린 방, 방마다 마지막 메시지, 방마다 읽지 않은 수, 차단, 닉네임.
 */
@Service
public class ChatRoomListService {

    /**
     * 방 하나. {@code lastMessage} 는 메시지가 없으면 {@code null}. {@code alwaysOpen} 이면 비대면 상시 공부방이라
     * {@code startAt} 은 연 시각이다 (PRD 4.15).
     */
    public record RoomItem(
            long studyId,
            String title,
            String kind,
            String topicCode,
            String districtCode,
            Instant startAt,
            boolean alwaysOpen,
            long unreadCount,
            LastMessage lastMessage) {}

    /**
     * 마지막 메시지. 차단한 사람의 메시지는 {@code hidden}, 지워진 메시지는 {@code deleted} 이고 둘 다 {@code content} 가
     * {@code null} 이다. {@code mine} 은 내가 보낸 것인가. 탈퇴한 보낸 사람은 {@code senderNickname} 이 {@code null}.
     */
    public record LastMessage(
            long id,
            String kind,
            String senderNickname,
            boolean mine,
            String content,
            boolean hidden,
            boolean deleted,
            Instant createdAt) {}

    public record RoomList(long totalUnread, List<RoomItem> items) {}

    private static final Comparator<RoomItem> ORDER = Comparator
            // 메시지가 있는 방이 먼저, 최근 메시지 순
            .comparing((RoomItem r) -> r.lastMessage() == null)
            .thenComparing(
                    (RoomItem r) ->
                            r.lastMessage() == null ? 0L : r.lastMessage().id(),
                    Comparator.reverseOrder())
            // 메시지가 없는 방은 시작이 빠른 순
            .thenComparing(RoomItem::startAt)
            .thenComparing(RoomItem::studyId);

    private final StudySessions sessions;
    private final ChatRoomRepository rooms;
    private final ChatMessageRepository messages;
    private final ChatReadRepository reads;
    private final UserDirectory users;

    ChatRoomListService(
            StudySessions sessions,
            ChatRoomRepository rooms,
            ChatMessageRepository messages,
            ChatReadRepository reads,
            UserDirectory users) {
        this.sessions = sessions;
        this.rooms = rooms;
        this.messages = messages;
        this.reads = reads;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public RoomList myRooms(long userId) {
        Map<Long, StudySessions.Brief> studies = sessions.activeStudiesOf(userId).stream()
                .collect(Collectors.toMap(StudySessions.Brief::studyId, Function.identity()));
        if (studies.isEmpty()) {
            return new RoomList(0, List.of());
        }
        List<ChatRoom> open = rooms.findByStudyIdInAndStatus(studies.keySet(), ChatRoomStatus.OPEN);
        if (open.isEmpty()) {
            return new RoomList(0, List.of());
        }
        List<Long> roomIds = open.stream().map(ChatRoom::getId).toList();
        Map<Long, ChatMessage> latest = messages.findLatestIn(roomIds).stream()
                .collect(Collectors.toMap(ChatMessage::getRoomId, Function.identity()));
        Map<Long, Long> unread = reads.unreadCounts(roomIds, userId);
        Set<Long> senderIds = latest.values().stream()
                .map(ChatMessage::getSenderId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Set<Long> blocked = reads.blockedAmong(userId, senderIds);
        Map<Long, PublicUser> senders = users.findPublic(senderIds);

        List<RoomItem> items = open.stream()
                .map(room -> {
                    StudySessions.Brief study = studies.get(room.getStudyId());
                    ChatMessage last = latest.get(room.getId());
                    return new RoomItem(
                            study.studyId(),
                            study.title(),
                            study.kind(),
                            study.topicCode(),
                            study.districtCode(),
                            study.startAt(),
                            study.alwaysOpen(),
                            unread.getOrDefault(room.getId(), 0L),
                            last == null ? null : lastMessage(last, userId, blocked, senders));
                })
                .sorted(ORDER)
                .toList();
        long total = items.stream().mapToLong(RoomItem::unreadCount).sum();
        return new RoomList(total, items);
    }

    private static LastMessage lastMessage(
            ChatMessage m, long userId, Set<Long> blocked, Map<Long, PublicUser> senders) {
        Long senderId = m.getSenderId();
        PublicUser sender = senderId == null ? null : senders.get(senderId);
        boolean hidden = senderId != null && blocked.contains(senderId);
        boolean deleted = m.isDeleted();
        return new LastMessage(
                m.getId(),
                m.getKind() == ChatMessageKind.SYSTEM ? "SYSTEM" : "TEXT",
                sender == null ? null : sender.nickname(),
                senderId != null && senderId == userId,
                hidden || deleted ? null : m.getContent(),
                hidden,
                deleted,
                m.getCreatedAt());
    }
}
