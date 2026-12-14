package com.everystudy.user.service;

import com.everystudy.common.error.BusinessException;
import com.everystudy.common.error.CommonErrorCode;
import com.everystudy.common.error.FieldViolation;
import com.everystudy.common.error.InvalidInputException;
import com.everystudy.user.domain.User;
import com.everystudy.user.domain.UserStatus;
import com.everystudy.user.repository.UserRepository;
import java.util.HashSet;
import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 내 정보 조회와 온보딩·프로필 수정 (PRD 4.1, API 3장). */
@Service
public class ProfileService {

    private static final String NICKNAME_UNIQUE_KEY = "uk_user_nickname";

    private final UserRepository users;
    private final ProfileProperties properties;

    public ProfileService(UserRepository users, ProfileProperties properties) {
        this.users = users;
        this.properties = properties;
    }

    /** @throws BusinessException 회원이 없거나 탈퇴했으면 {@code UNAUTHENTICATED} (토큰은 아직 살아 있는 경우) */
    @Transactional(readOnly = true)
    public MyProfile me(long userId) {
        return toProfile(activeUser(userId));
    }

    /**
     * 닉네임·직군·내 지역을 정한다. 값의 형식은 웹 계층이 검사했다고 본다.
     *
     * @throws InvalidInputException 내 지역이 겹치거나 설정의 최대 개수(PRD 4.1)를 넘으면 {@code regionCodes} 오류
     * @throws BusinessException     다른 회원이 같은 닉네임(영문 대소문자 무시)을 쓰면 {@code NICKNAME_TAKEN}
     */
    @Transactional
    public MyProfile updateProfile(long userId, String nickname, String jobCode, List<String> regionCodes) {
        checkRegions(regionCodes);
        User user = activeUser(userId);
        if (users.existsByNicknameAndIdNot(nickname, userId)) {
            throw new BusinessException(UserErrorCode.NICKNAME_TAKEN);
        }
        user.updateProfile(nickname, jobCode, regionCodes);
        try {
            // 위 검사와 저장 사이에 같은 닉네임이 먼저 저장되면 유니크 제약이 막는다.
            users.flush();
        } catch (DataIntegrityViolationException ex) {
            if (String.valueOf(ex.getMostSpecificCause().getMessage()).contains(NICKNAME_UNIQUE_KEY)) {
                throw new BusinessException(UserErrorCode.NICKNAME_TAKEN);
            }
            throw ex;
        }
        return toProfile(user);
    }

    private void checkRegions(List<String> regionCodes) {
        if (new HashSet<>(regionCodes).size() != regionCodes.size()) {
            throw new InvalidInputException(List.of(new FieldViolation("regionCodes", "같은 지역을 두 번 고를 수 없습니다")));
        }
        if (regionCodes.size() > properties.maxRegions()) {
            throw new InvalidInputException(
                    List.of(new FieldViolation("regionCodes", "지역은 " + properties.maxRegions() + "개까지 고를 수 있습니다")));
        }
    }

    private User activeUser(long userId) {
        return users.findById(userId)
                .filter(user -> user.getStatus() == UserStatus.ACTIVE)
                .orElseThrow(() -> new BusinessException(CommonErrorCode.UNAUTHENTICATED));
    }

    private static MyProfile toProfile(User user) {
        return new MyProfile(
                user.getId(),
                user.getNickname(),
                user.getJobCode(),
                user.getRegionCodes(),
                user.getRole().name(),
                user.isOnboarded(),
                user.getCreatedAt());
    }
}
