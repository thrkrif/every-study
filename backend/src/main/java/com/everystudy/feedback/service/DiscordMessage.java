package com.everystudy.feedback.service;

import com.everystudy.common.time.TimeProvider;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 디스코드 웹훅으로 보내는 본문을 만든다. 닉네임·이메일은 싣지 않고 회원 번호만 싣는다(누구인지는 관리자 화면에서 찾는다, PLAN D-37).
 * 의견 내용의 {@code @everyone} 같은 멘션이 채널 사람들을 부르지 않도록 {@code allowed_mentions} 를 비운다.
 */
final class DiscordMessage {

    /** 디스코드 메시지 본문의 최대 글자 수. */
    static final int CONTENT_MAX = 2000;

    private static final DateTimeFormatter WHEN =
            DateTimeFormatter.ofPattern("M월 d일 a h:mm", Locale.KOREAN).withZone(TimeProvider.KOREA);

    private DiscordMessage() {}

    static String text(FeedbackSubmitted feedback) {
        String text = "**새 의견** · 회원 #" + feedback.userId() + " · " + WHEN.format(feedback.createdAt()) + "\n"
                + feedback.content();
        return text.length() <= CONTENT_MAX ? text : text.substring(0, CONTENT_MAX - 1) + "…";
    }

    static Map<String, Object> body(FeedbackSubmitted feedback) {
        return Map.of("content", text(feedback), "allowed_mentions", Map.of("parse", List.of()));
    }
}
