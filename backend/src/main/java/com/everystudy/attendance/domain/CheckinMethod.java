package com.everystudy.attendance.domain;

/**
 * 체크인 방식 (DATA-MODEL 5장). 대면은 위치, 위치를 쓸 수 없으면 코드다. 비대면은 참여자가 코드, 주최자는 코드를 발급하며
 * 체크인한다 (PRD 4.6).
 */
public enum CheckinMethod {
    LOCATION,
    CODE,
    /** 비대면 주최자: 일회용 코드 발급과 함께 남는 체크인 */
    ONLINE_HOST
}
