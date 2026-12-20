package com.everystudy.auth.web;

import org.springframework.boot.security.autoconfigure.actuate.web.servlet.EndpointRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

/**
 * 관리 포트(Actuator)의 보안 (ARCHITECTURE 9.1, PLAN T-121). 지표 수집기는 로그인하지 않으므로 인증 없이 연다. 대신 업무
 * API 와 다른 포트에서만 열고, 그 포트는 Docker 네트워크 밖으로 내보내지 않는다. {@link EndpointRequest} 는 관리 포트가
 * 따로 있으면 그 포트의 요청에만 맞으므로, 업무 포트로 온 같은 경로는 {@link SecurityConfig} 가 거절한다.
 */
@Configuration(proxyBeanMethods = false)
class ManagementSecurityConfig {

    @Bean
    @Order(1)
    SecurityFilterChain managementSecurityFilterChain(HttpSecurity http) throws Exception {
        http.securityMatcher(EndpointRequest.toAnyEndpoint())
                .authorizeHttpRequests(authorize -> authorize.anyRequest().permitAll())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(AbstractHttpConfigurer::disable);
        return http.build();
    }
}
