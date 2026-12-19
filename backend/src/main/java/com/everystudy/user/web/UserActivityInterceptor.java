package com.everystudy.user.web;

import com.everystudy.common.security.LoginUser;
import com.everystudy.user.service.UserActivityRecorder;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;

/** 로그인한 회원의 API 요청을 하루 활동으로 남긴다 (PLAN T-120). 보안 필터가 인증한 뒤에 돌아 회원을 알 수 있다. */
class UserActivityInterceptor implements HandlerInterceptor {

    private final ObjectProvider<UserActivityRecorder> recorders;

    /** 웹 계층만 띄우는 슬라이스 테스트에는 기록기가 없으므로 요청 때 찾고, 없으면 남기지 않는다. */
    UserActivityInterceptor(ObjectProvider<UserActivityRecorder> recorders) {
        this.recorders = recorders;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof LoginUser user) {
            recorders.ifAvailable(recorder -> recorder.record(user.userId()));
        }
        return true;
    }
}
