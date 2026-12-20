package com.everystudy.user.service;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * 하루 활동 기록 설정 (PLAN D-32).
 *
 * @param retentionDays 보관 일수. 오늘(한국 날짜)에서 이만큼 지난 날짜까지 남기고 그 앞은 지운다. MAU 를 세려면 30일 이상이어야 한다
 */
@Validated
@ConfigurationProperties("everystudy.user.activity")
public record UserActivityProperties(@Min(30) int retentionDays) {}
