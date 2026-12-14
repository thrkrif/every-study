package com.everystudy.user.service;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * 회원 프로필 정책 설정값 (ARCHITECTURE 4.9).
 *
 * @param maxRegions 내 지역(권역)으로 고를 수 있는 최대 개수 (PRD 4.1)
 */
@Validated
@ConfigurationProperties("everystudy.user")
public record ProfileProperties(@Min(1) @DefaultValue("3") int maxRegions) {}
