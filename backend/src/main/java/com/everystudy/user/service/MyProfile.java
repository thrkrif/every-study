package com.everystudy.user.service;

import java.time.Instant;
import java.util.List;

/**
 * 내 정보 (API 3장 {@code GET /me}). 온보딩 전이면 닉네임·직군이 {@code null}, 내 지역이 빈 목록이다.
 *
 * @param jobCode     직군 대분류 또는 세부 직무 코드
 * @param regionCodes 내 지역(권역) 코드, 화면 순서
 * @param onboarded 닉네임·직군·지역을 모두 정했는가
 * @param joinedAt  가입 시각 (프로필의 가입일)
 */
public record MyProfile(
        long id,
        String nickname,
        String jobCode,
        List<String> regionCodes,
        String role,
        boolean onboarded,
        Instant joinedAt) {}
