package com.everystudy.study.domain;

/** 진행 방식 (PRD 4.2). 개설 때 정하고 바꿀 수 없다. */
public enum StudyKind {
    /** 대면: 장소에서 만난다. 권역·장소가 있고 위치·코드로 체크인한다. */
    OFFLINE,
    /** 비대면: 회의 링크로 만난다. 권역·장소가 없고 주최자 코드로 체크인한다. */
    ONLINE
}
