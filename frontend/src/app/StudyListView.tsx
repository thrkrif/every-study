"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import buttonStyles from "@/components/Button.module.css";
import { Button } from "@/components/Button";
import { CheckChips } from "@/components/CheckChips";
import { ChoiceChips } from "@/components/ChoiceChips";
import { DateStrip } from "@/components/DateStrip";
import { StudyCard } from "@/components/StudyCard";
import { districtsOf } from "@/lib/api/meta";
import { onlineLabel } from "@/lib/meeting";
import {
  fetchStudies,
  type StudyFilters,
  type StudyKind,
  type StudySort,
} from "@/lib/api/studies";
import { useMyRegionOnly } from "@/lib/myRegionPreference";
import { useMetaOptions, useSession } from "@/lib/session";
import { codeNames, regionChoices } from "@/lib/studyFormat";
import { dateOptions } from "./studies/new/rules";
import styles from "./StudyListView.module.css";

const ALL = "";
const MY_JOB = "myJob";
const HIDE_CLOSED = "hideClosed";
const MY_REGION_ONLY = "myRegionOnly";

/** 목록 순서는 시작이 빠른 순 하나로 둔다. 날짜 띠로 고르는 화면이라 정렬 칩을 두지 않는다 (DESIGN 6장) */
const SORT: StudySort = "deadline";

type ListViewProps = {
  /** 지금 시각. 테스트에서 바꿔 끼운다 */
  now?: () => Date;
};

/**
 * 스터디 목록 (PRD 4.3, DESIGN 6장). 비회원도 본다.
 * 휴대폰은 "필터" 버튼으로 조건을 펼치고, 태블릿은 목록 위에, PC 는 왼쪽 열에 늘 펼쳐 둔다.
 * 조건이 바뀌면 쿼리 키가 바뀌어 첫 페이지부터 다시 부른다.
 */
export function StudyListView({ now = () => new Date() }: ListViewProps) {
  const session = useSession();
  const meta = useMetaOptions();
  const me =
    session.status === "member" && session.me.onboarded
      ? session.me
      : undefined;

  const [region, setRegion] = useState(ALL);
  const [kind, setKind] = useState(ALL);
  const [topic, setTopic] = useState(ALL);
  const [job, setJob] = useState(ALL);
  const [toggles, setToggles] = useState<string[]>([]);
  // 정렬 옆 "마감 가리기". 기본은 켜짐(모집 중만, PRD 4.3). 끄면 마감도 함께 본다
  const [hideClosed, setHideClosed] = useState(true);
  // 날짜 띠. 빈 문자열이 전체다
  const [date, setDate] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  // "내 지역만"(PRD 4.3): 온보딩한 회원만. 켜면 내 지역(권역 1~3개)으로 거르고 지역 필터는 숨긴다.
  // 비대면은 지역이 없어 켜도 보인다 (서버가 넣어 준다)
  const [myRegionOnlyPreferred, setMyRegionOnly] = useMyRegionOnly();
  const myRegions = me?.regionCodes ?? [];
  const myRegionOnly = myRegions.length > 0 && myRegionOnlyPreferred;

  const filters: StudyFilters = {
    regionCodes: myRegionOnly ? myRegions : region ? [region] : undefined,
    kind: (kind || undefined) as StudyKind | undefined,
    topicCode: topic || undefined,
    jobCode: job || undefined,
    // 내 직군 필터는 온보딩을 마친 회원만 쓸 수 있다 (API 4장)
    myJob: me !== undefined && toggles.includes(MY_JOB),
    includeClosed: !hideClosed,
    date: date || undefined,
    sort: SORT,
  };
  const activeCount =
    [myRegionOnly ? ALL : region, kind, topic, job, date].filter(Boolean)
      .length + (filters.myJob ? 1 : 0);

  const studies = useInfiniteQuery({
    queryKey: ["studies", filters],
    queryFn: ({ pageParam, signal }) =>
      fetchStudies(filters, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // 로그인 상태를 알기 전에 내 직군 조건 없이 부르는 일을 막는다
    enabled: session.status !== "loading",
  });

  const names = useMemo(
    () =>
      meta.data
        ? codeNames([
            ...meta.data.topics,
            ...meta.data.jobs,
            ...meta.data.regions,
          ])
        : new Map<string, string>(),
    [meta.data],
  );
  const districtLabels = useMemo(
    () =>
      new Map(
        (meta.data ? districtsOf(meta.data.regions) : []).map((district) => [
          district.code,
          district.label,
        ]),
      ),
    [meta.data],
  );

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = studies;
  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNextPage || typeof IntersectionObserver === "undefined")
      return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage)
        void fetchNextPage();
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const clearFilters = () => {
    setRegion(ALL);
    setKind(ALL);
    setTopic(ALL);
    setJob(ALL);
    setToggles([]);
    setDate("");
  };

  const items = studies.data?.pages.flatMap((page) => page.items) ?? [];
  const current = now();

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <h1 className={styles.title}>스터디 찾기</h1>
        <Button
          className={styles.filterToggle}
          aria-expanded={filtersOpen}
          aria-controls="study-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          필터{activeCount > 0 ? ` ${activeCount}` : ""}
        </Button>
      </div>

      <div className={styles.layout}>
        <aside
          id="study-filters"
          className={styles.filters}
          data-open={filtersOpen}
          aria-label="필터"
        >
          {meta.data && (
            <>
              {!myRegionOnly && (
                <ChoiceChips
                  legend="지역"
                  choices={[
                    { value: ALL, label: "전체" },
                    ...regionChoices(meta.data.regions).map((choice) => ({
                      value: choice.code,
                      label: choice.label,
                    })),
                  ]}
                  value={region}
                  onChange={setRegion}
                />
              )}
              <ChoiceChips
                legend="진행 방식"
                choices={[
                  { value: ALL, label: "전체" },
                  { value: "OFFLINE", label: "대면" },
                  { value: "ONLINE", label: "비대면" },
                ]}
                value={kind}
                onChange={setKind}
              />
              <ChoiceChips
                legend="주제"
                choices={[
                  { value: ALL, label: "전체" },
                  ...meta.data.topics.map((option) => ({
                    value: option.code,
                    label: option.name,
                  })),
                ]}
                value={topic}
                onChange={setTopic}
              />
              <ChoiceChips
                legend="희망 직군"
                choices={[
                  { value: ALL, label: "전체" },
                  ...meta.data.jobs.map((option) => ({
                    value: option.code,
                    label: option.name,
                  })),
                ]}
                value={job}
                onChange={setJob}
              />
              {me && (
                <CheckChips
                  legend="더 보기"
                  choices={[
                    { value: MY_JOB, label: "내가 신청할 수 있는 스터디" },
                  ]}
                  values={toggles}
                  onChange={setToggles}
                />
              )}
              {activeCount > 0 && (
                <Button variant="text" onClick={clearFilters}>
                  조건 지우기
                </Button>
              )}
            </>
          )}
        </aside>

        <section className={styles.results} aria-labelledby="study-results">
          <h2 id="study-results" className="visually-hidden">
            스터디 목록
          </h2>
          <div className={styles.viewBar}>
            {meta.data && (
              <DateStrip
                options={dateOptions(now(), meta.data.study.openableDays)}
                value={date}
                onChange={setDate}
              />
            )}
            <CheckChips
              legend="보기"
              hideLegend
              choices={[
                ...(myRegions.length > 0
                  ? [{ value: MY_REGION_ONLY, label: "내 지역만" }]
                  : []),
                { value: HIDE_CLOSED, label: "마감 가리기" },
              ]}
              values={[
                ...(myRegionOnly ? [MY_REGION_ONLY] : []),
                ...(hideClosed ? [HIDE_CLOSED] : []),
              ]}
              onChange={(values) => {
                setHideClosed(values.includes(HIDE_CLOSED));
                if (myRegions.length > 0)
                  setMyRegionOnly(values.includes(MY_REGION_ONLY));
              }}
            />
          </div>

          {studies.isPending && <p className={styles.note}>불러오는 중…</p>}

          {studies.isError && (
            <div className={styles.empty} role="alert">
              <p>목록을 불러오지 못했어요.</p>
              <Button onClick={() => void studies.refetch()}>다시 시도</Button>
            </div>
          )}

          {studies.isSuccess && items.length === 0 && (
            <div className={styles.empty}>
              <p>
                {activeCount > 0
                  ? `조건에 맞는 ${hideClosed ? "모집 중인 " : ""}스터디가 없어요.`
                  : `아직 ${hideClosed ? "모집 중인 " : ""}스터디가 없어요.`}
              </p>
              {activeCount > 0 ? (
                <Button onClick={clearFilters}>조건 지우기</Button>
              ) : (
                <Link
                  href={me ? "/studies/new" : "/login"}
                  className={buttonStyles.button}
                  data-variant="primary"
                >
                  {me ? "스터디 만들기" : "로그인하고 스터디 만들기"}
                </Link>
              )}
            </div>
          )}

          {items.length > 0 && (
            <ul className={styles.list}>
              {items.map((study) => (
                <li key={study.id}>
                  <StudyCard
                    study={study}
                    now={current}
                    names={names}
                    onlineLabel={(service) =>
                      onlineLabel(
                        service,
                        meta.data?.online.meetingServices ?? [],
                      )
                    }
                    districtLabel={(code) =>
                      districtLabels.get(code) ?? names.get(code) ?? code
                    }
                  />
                </li>
              ))}
            </ul>
          )}

          {hasNextPage && (
            <div ref={sentinel} className={styles.more}>
              <Button
                onClick={() => void fetchNextPage()}
                pending={isFetchingNextPage}
                pendingLabel="불러오는 중"
              >
                더 보기
              </Button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
