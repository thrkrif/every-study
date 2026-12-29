package com.everystudy.chat.repository;

import com.everystudy.chat.domain.ChatMessage;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {

    /** 방의 메시지, 최근 것부터. id 가 {@code beforeId} 보다 작은 것만 (이전 대화 커서, API 6장). */
    @Query("SELECT m FROM ChatMessage m WHERE m.roomId = :roomId AND m.id < :beforeId ORDER BY m.id DESC")
    List<ChatMessage> findBefore(@Param("roomId") long roomId, @Param("beforeId") long beforeId, Pageable pageable);

    /** 방마다 가장 최근 메시지 한 건 (채팅 목록, PLAN T-106). 메시지가 없는 방은 빠진다. */
    @Query("""
            SELECT m FROM ChatMessage m
            WHERE m.id IN (SELECT MAX(x.id) FROM ChatMessage x WHERE x.roomId IN :roomIds GROUP BY x.roomId)
            """)
    List<ChatMessage> findLatestIn(@Param("roomIds") java.util.Collection<Long> roomIds);

    @Query("SELECT COALESCE(MAX(m.id), 0) FROM ChatMessage m WHERE m.roomId = :roomId")
    long latestId(@Param("roomId") long roomId);

    /** 방의 메시지를 오래된 것부터 {@code limit} 건 영구 삭제한다. @return 지운 건수 */
    @Modifying
    @Query(value = "DELETE FROM chat_message WHERE room_id = :roomId ORDER BY id LIMIT :limit", nativeQuery = true)
    int deleteOldest(@Param("roomId") long roomId, @Param("limit") int limit);

    /**
     * 방에서 {@code cutoff} 전에 보낸 메시지를 오래된 것부터 {@code limit} 건 영구 삭제한다. 비대면 상시 공부방의 열린 방에서
     * 보관 기간이 지난 메시지를 지울 때 쓴다 (PRD 4.15). @return 지운 건수
     */
    @Modifying
    @Query(
            value =
                    "DELETE FROM chat_message WHERE room_id = :roomId AND created_at < :cutoff ORDER BY id LIMIT :limit",
            nativeQuery = true)
    int deleteSentBefore(@Param("roomId") long roomId, @Param("cutoff") Instant cutoff, @Param("limit") int limit);

    boolean existsByRoomId(Long roomId);
}
