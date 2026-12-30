package com.everystudy.user.service;

import com.everystudy.common.random.RandomSource;
import com.everystudy.common.time.TimeProvider;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;

/**
 * 비로그인 하루 방문자 수 (ARCHITECTURE 9.1, PLAN T-150). 개인정보를 남기지 않으려고 DB 에 쓰지 않고 메모리에서만 센다.
 *
 * <ul>
 *   <li>같은 기기는 IP 와 브라우저 정보(User-Agent)를 그날만 쓰는 무작위 키로 섞은 값(HMAC)으로 한 번만 센다. 원래 IP·브라우저
 *       정보는 저장하지 않는다.
 *   <li>키는 날(한국 날짜)이 바뀌면 버린다. 다음 날에는 같은 기기인지 알 수 없어, 주·월 단위의 고유 방문자는 셀 수 없다.
 *   <li>로그인한 기기도 같은 방식으로 기억해 빼고 센다. 로그인 토큰이 만료돼 잠깐 비로그인으로 보인 회원을 세지 않기 위해서다.
 *   <li>브라우저가 아닌 요청(서버끼리의 요청, 검색 로봇, 링크 미리보기)은 세지 않는다.
 *   <li>서버가 다시 켜지면 그날 기억이 사라져 숫자가 조금 부풀 수 있다. 어림값이다.
 * </ul>
 *
 * <p>지표 {@code everystudy_visitors_anonymous}: 오늘(한국 날짜) 들어온 비로그인 방문자 수. 외부에는 이 숫자만 나간다.
 */
@Service
public class AnonymousVisitorCounter {

    private static final String ALGORITHM = "HmacSHA256";
    private static final int KEY_BYTES = 32;
    /** 섞은 값의 앞부분만 쓴다. 하루 방문자 수준에서 겹칠 일이 없을 만큼 길다 */
    private static final int ID_BYTES = 16;

    private static final Pattern NOT_A_PERSON = Pattern.compile(
            "bot|crawl|spider|slurp|preview|scrap|facebookexternalhit|headless", Pattern.CASE_INSENSITIVE);

    private record Day(LocalDate date, byte[] key, Set<String> anonymous, Set<String> members) {}

    private final TimeProvider time;
    private final RandomSource random;

    private volatile Day current = new Day(LocalDate.MIN, new byte[0], Set.of(), Set.of());

    AnonymousVisitorCounter(TimeProvider time, RandomSource random, MeterRegistry registry) {
        this.time = time;
        this.random = random;
        Gauge.builder("everystudy.visitors.anonymous", this, AnonymousVisitorCounter::countToday)
                .description("오늘(한국 날짜) 들어온 비로그인 방문자 수. 기기 기준 어림값이고 IP 는 남기지 않는다")
                .strongReference(true)
                .register(registry);
    }

    /** 로그인하지 않은 요청. 통계 때문에 원래 요청이 실패하면 안 되므로 예외를 던지지 않는다. */
    public void seenAnonymous(String ip, String userAgent) {
        Day day = today();
        idOf(day, ip, userAgent).ifPresent(day.anonymous()::add);
    }

    /** 로그인한 회원의 요청. 그 기기를 비로그인 방문자에서 뺀다. */
    public void seenMember(String ip, String userAgent) {
        Day day = today();
        idOf(day, ip, userAgent).ifPresent(day.members()::add);
    }

    /** 오늘 비로그인 방문자 수: 비로그인으로 본 기기 가운데 오늘 로그인한 적이 없는 기기 */
    public long countToday() {
        Day day = today();
        return day.anonymous().stream()
                .filter(id -> !day.members().contains(id))
                .count();
    }

    private Optional<String> idOf(Day day, String ip, String userAgent) {
        if (ip == null || ip.isBlank() || !isBrowser(userAgent)) {
            return Optional.empty();
        }
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(new SecretKeySpec(day.key(), ALGORITHM));
            byte[] digest = mac.doFinal((ip + "\n" + userAgent).getBytes(StandardCharsets.UTF_8));
            return Optional.of(Base64.getUrlEncoder().withoutPadding().encodeToString(Arrays.copyOf(digest, ID_BYTES)));
        } catch (GeneralSecurityException e) {
            return Optional.empty();
        }
    }

    /** 사람이 쓰는 브라우저만 센다. 브라우저는 User-Agent 에 Mozilla 를 넣는다 */
    static boolean isBrowser(String userAgent) {
        return userAgent != null
                && userAgent.contains("Mozilla")
                && !NOT_A_PERSON.matcher(userAgent).find();
    }

    private Day today() {
        LocalDate date = time.todayInKorea();
        Day day = current;
        if (day.date().equals(date)) {
            return day;
        }
        synchronized (this) {
            if (!current.date().equals(date)) {
                current = new Day(date, newKey(), ConcurrentHashMap.newKeySet(), ConcurrentHashMap.newKeySet());
            }
            return current;
        }
    }

    private byte[] newKey() {
        byte[] key = new byte[KEY_BYTES];
        for (int i = 0; i < KEY_BYTES; i++) {
            key[i] = (byte) random.nextInt(256);
        }
        return key;
    }
}
