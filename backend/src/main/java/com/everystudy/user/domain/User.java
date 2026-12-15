package com.everystudy.user.domain;

import com.everystudy.common.code.RegionCode;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 회원 (DATA-MODEL 3장). 소셜 로그인으로 처음 들어오면 닉네임·직군·내 지역이 빈 채로 만들어지고,
 * 온보딩에서 셋을 모두 채워야 서비스를 쓸 수 있다.
 */
@Entity
@Table(name = "user")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 20)
    private String nickname;

    private String email;

    @Column(name = "job_code", length = 30)
    private String jobCode;

    /** 내 지역(권역 1개 이상, 상한 없음)을 화면 순서로 쉼표로 이어 저장한다 (DATA-MODEL 3장). 정해지지 않았으면 {@code null}. */
    @Column(name = "region_codes", length = 255)
    private String regionCodes;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 10)
    private UserRole role;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 12)
    private UserStatus status;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "withdrawn_at")
    private Instant withdrawnAt;

    protected User() {}

    private User(String email, Instant createdAt) {
        this.email = email;
        this.role = UserRole.USER;
        this.status = UserStatus.ACTIVE;
        this.createdAt = createdAt;
    }

    /** 소셜 로그인으로 처음 들어온 회원. 이메일은 공급자가 주지 않으면 {@code null} 이다 (PLAN D-9). */
    public static User registerBySocialLogin(String email, Instant now) {
        return new User(email, now);
    }

    /** 공급자가 확인된 이메일을 주면 그 값으로 맞춘다. 주지 않으면(동의 철회 등) 기존 값을 둔다. */
    public void refreshEmail(String email) {
        if (email != null) {
            this.email = email;
        }
    }

    /** 운영자로 올린다 (PLAN D-10). 내리는 일은 운영 DB 에서 직접 한다. */
    public void grantAdmin() {
        this.role = UserRole.ADMIN;
    }

    /**
     * 닉네임·직군·내 지역을 정한다. 온보딩과 이후 수정이 같은 동작이다.
     * 값의 형식·개수와 닉네임 중복은 호출한 쪽이 검사한다. 내 지역은 순서를 저장하지 않고 화면 순서로 둔다.
     */
    public void updateProfile(String nickname, String jobCode, Collection<String> regionCodes) {
        this.nickname = nickname;
        this.jobCode = jobCode;
        this.regionCodes = regionCodes.isEmpty()
                ? null
                : String.join(
                        ",",
                        regionCodes.stream()
                                .distinct()
                                .sorted(Comparator.comparingInt(User::regionOrder))
                                .toList());
    }

    private static int regionOrder(String code) {
        return RegionCode.find(code).map(Enum::ordinal).orElse(Integer.MAX_VALUE);
    }

    /**
     * 탈퇴한다. 개인정보를 비우고(닉네임·이메일·직군·내 지역) 행과 {@code id} 는 남긴다 (PRD 4.1, DATA-MODEL 3장).
     * 소셜 계정 연결은 호출한 쪽이 지운다.
     */
    public void withdraw(Instant now) {
        this.nickname = null;
        this.email = null;
        this.jobCode = null;
        this.regionCodes = null;
        this.status = UserStatus.WITHDRAWN;
        this.withdrawnAt = now;
    }

    /** 온보딩(닉네임·직군·내 지역 입력)을 마쳤는가. */
    public boolean isOnboarded() {
        return nickname != null && jobCode != null && regionCodes != null;
    }

    public Long getId() {
        return id;
    }

    public String getNickname() {
        return nickname;
    }

    public String getJobCode() {
        return jobCode;
    }

    /** 내 지역 코드. 화면 순서이고, 정해지지 않았으면 빈 목록이다. */
    public List<String> getRegionCodes() {
        return regionCodes == null ? List.of() : Arrays.asList(regionCodes.split(","));
    }

    public String getEmail() {
        return email;
    }

    public UserRole getRole() {
        return role;
    }

    public UserStatus getStatus() {
        return status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
