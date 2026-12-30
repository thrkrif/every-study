package com.everystudy.user.web;

import com.everystudy.common.security.LoginUser;
import com.everystudy.user.service.AnonymousVisitorCounter;
import com.everystudy.user.service.UserActivityRecorder;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * API 요청을 하루 활동으로 남긴다. 보안 필터가 인증한 뒤에 돌아 회원을 알 수 있다.
 *
 * <ul>
 *   <li>로그인한 회원: 하루 활동(DB, PLAN T-120)과 로그인한 기기(메모리)로 남긴다
 *   <li>로그인하지 않은 요청: 비로그인 방문자(메모리, PLAN T-150)로 센다
 * </ul>
 *
 * IP 는 운영에서 역프록시가 넘긴 값을 쓴다({@code server.forward-headers-strategy: native}).
 */
class UserActivityInterceptor implements HandlerInterceptor {

    private final ObjectProvider<UserActivityRecorder> recorders;
    private final ObjectProvider<AnonymousVisitorCounter> visitors;

    /** 웹 계층만 띄우는 슬라이스 테스트에는 기록기가 없으므로 요청 때 찾고, 없으면 남기지 않는다. */
    UserActivityInterceptor(
            ObjectProvider<UserActivityRecorder> recorders, ObjectProvider<AnonymousVisitorCounter> visitors) {
        this.recorders = recorders;
        this.visitors = visitors;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String ip = request.getRemoteAddr();
        String userAgent = request.getHeader(HttpHeaders.USER_AGENT);
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof LoginUser user) {
            recorders.ifAvailable(recorder -> recorder.record(user.userId()));
            visitors.ifAvailable(counter -> counter.seenMember(ip, userAgent));
        } else {
            visitors.ifAvailable(counter -> counter.seenAnonymous(ip, userAgent));
        }
        return true;
    }
}
