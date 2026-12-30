package com.everystudy.user.web;

import com.everystudy.user.service.AnonymousVisitorCounter;
import com.everystudy.user.service.UserActivityRecorder;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** 하루 활동 기록과 비로그인 방문자 집계 인터셉터를 API 경로에 건다. */
@Configuration
class UserActivityWebConfig implements WebMvcConfigurer {

    private final ObjectProvider<UserActivityRecorder> recorders;
    private final ObjectProvider<AnonymousVisitorCounter> visitors;

    UserActivityWebConfig(
            ObjectProvider<UserActivityRecorder> recorders, ObjectProvider<AnonymousVisitorCounter> visitors) {
        this.recorders = recorders;
        this.visitors = visitors;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new UserActivityInterceptor(recorders, visitors))
                .addPathPatterns("/api/v1/**");
    }
}
