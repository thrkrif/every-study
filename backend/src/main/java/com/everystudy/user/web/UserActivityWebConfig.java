package com.everystudy.user.web;

import com.everystudy.user.service.UserActivityRecorder;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** 하루 활동 기록 인터셉터를 API 경로에 건다. */
@Configuration
class UserActivityWebConfig implements WebMvcConfigurer {

    private final ObjectProvider<UserActivityRecorder> recorders;

    UserActivityWebConfig(ObjectProvider<UserActivityRecorder> recorders) {
        this.recorders = recorders;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new UserActivityInterceptor(recorders)).addPathPatterns("/api/v1/**");
    }
}
