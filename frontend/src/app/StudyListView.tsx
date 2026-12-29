"use client";

import {
  useInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import buttonStyles from "@/components/Button.module.css";
import { Button } from "@/components/Button";
import { CheckChips } from "@/components/CheckChips";
import { ChoiceChips } from "@/components/ChoiceChips";
import { DateStrip } from "@/components/DateStrip";
import { RegionSheet } from "@/components/RegionSheet";
import { StudyCard } from "@/components/StudyCard";
import { districtsOf } from "@/lib/api/meta";
import {
  fetchAlwaysOpenStudies,
  fetchStudies,
  type StudyFilters,
  type StudyKind,
  type StudySort,
} from "@/lib/api/studies";
import { useMyRegionOnly } from "@/lib/myRegionPreference";
import { updateProfile, type Me } from "@/lib/api/me";
import { ME_QUERY_KEY, useMetaOptions, useSession } from "@/lib/session";
import { codeNames } from "@/lib/studyFormat";
import { dateOptions } from "./studies/new/rules";
import styles from "./StudyListView.module.css";

const ALL = "";
/** 지역 필터의 "내 지역" 선택지. 고르면 내 지역만 보기를 켠다 (T-094) */
const MY_REGION = "MY_REGION";
const MY_JOB = "myJob";
const HIDE_CLOSED = "hideClosed";

/** 목록 순서는 시작이 빠른 순 하나로 둔다. 날짜 띠로 고르는 화면이라 정렬 칩을 두지 않는다 (DESIGN 6장) */
const SORT: StudySort = "deadline";

type ListViewProps = {
  /** 지금 시각. 테스트에서 바꿔 끼운다 */
  now?: () => Date;
};

/**
 * 스터디 목록 (PRD 4.3, DESIGN 6장). 비회원도 본다. 비대면 상시 공부방(PRD 4.15)은 날짜가 없어 날짜 목록 위
 * "상시 공부방" 묶음에 따로 보인다(대면을 고르면 숨긴다).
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
  // "내 지역" 칩을 누르면 여는 지역 선택 시트 (T-092). 적용하면 내 지역을 저장하고 켜기·끄기를 바꾼다
  const [sheetOpen, setSheetOpen] = useState(false);
  const queryClient = useQueryClient();
  const saveRegions = useMutation({
    mutationFn: (regionCodes: string[]) =>
      updateProfile({
        nickname: me!.nickname!,
        jobCode: me!.jobCode!,
        regionCodes,
      }),
    onSuccess: (saved: Me) => queryClient.setQueryData(ME_QUERY_KEY, saved),
  });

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

  // 상시 공부방 묶음 (PRD 4.15). 날짜·지역·마감 조건과 관계없고 주제·직군 조건만 따른다
  const showAlwaysOpen = kind !== "OFFLINE";
  const alwaysOpenFilters = {
    topicCode: filters.topicCode,
    jobCode: filters.jobCode,
    myJob: filters.myJob,
  };
  const alwaysOpen = useQuery({
    queryKey: ["studies", "always-open", alwaysOpenFilters],
    queryFn: ({ signal }) => fetchAlwaysOpenStudies(alwaysOpenFilters, signal),
    enabled: session.status !== "loading" && showAlwaysOpen,
  });
  const rooms = showAlwaysOpen ? (alwaysOpen.data ?? []) : [];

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
              {/* 지역 칸은 늘 둔다. "내 지역"을 고르면 내 지역만 보기를 켜고, 다른 지역을 고르면 끈다 (T-094) */}
              <ChoiceChips
                legend="지역"
                choices={[
                  ...(myRegions.length > 0
                    ? [{ value: MY_REGION, label: "내 지역" }]
                    : []),
                  { value: ALL, label: "전체" },
                  // 경기 권역은 이름만으로 어느 시인지 알기 어려워 시·군을 붙인다 (T-092)
                  ...districtsOf(meta.data.regions).map((district) => ({
                    value: district.code,
                    label:
                      district.cities.length > 0
                        ? `${district.label} · ${district.cities.join("·")}`
                        : district.label,
                  })),
                ]}
                value={myRegionOnly ? MY_REGION : region}
                onChange={(value) => {
                  if (value === MY_REGION) {
                    setMyRegionOnly(true);
                    return;
                  }
                  setRegion(value);
                  if (myRegionOnly) setMyRegionOnly(false);
                }}
              />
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
            {myRegions.length > 0 && (
              <button
                type="button"
                className={styles.regionChip}
                data-active={myRegionOnly}
                aria-haspopup="dialog"
                onClick={() => {
                  saveRegions.reset();
                  setSheetOpen(true);
                }}
              >
                {myRegionOnly ? "✓ " : ""}내 지역
              </button>
            )}
            <CheckChips
              legend="보기"
              hideLegend
              choices={[{ value: HIDE_CLOSED, label: "마감 가리기" }]}
              values={hideClosed ? [HIDE_CLOSED] : []}
              onChange={(values) => setHideClosed(values.includes(HIDE_CLOSED))}
            />
          </div>

          {studies.isPending && <p className={styles.note}>불러오는 중…</p>}

          {studies.isError && (
            <div className={styles.empty} role="alert">
              <p>목록을 불러오지 못했어요.</p>
              <Button onClick={() => void studies.refetch()}>다시 시도</Button>
            </div>
          )}

          {rooms.length > 0 && (
            <section
              className={styles.alwaysOpen}
              aria-labelledby="always-open-title"
            >
              <div className={styles.sectionHead}>
                <h3 id="always-open-title" className={styles.sectionTitle}>
                  상시 공부방
                </h3>
                <p className={styles.sectionNote}>
                  비대면 · 날짜 없이 언제든 들어갈 수 있어요
                </p>
              </div>
              <ul className={styles.list}>
                {rooms.map((study) => (
                  <li key={study.id}>
                    <StudyCard
                      study={study}
                      now={current}
                      names={names}
                      meetingServices={meta.data?.online.meetingServices}
                      recentEntryDays={meta.data?.online.recentEntryDays}
                      districtLabel={(code) =>
                        districtLabels.get(code) ?? names.get(code) ?? code
                      }
                    />
                  </li>
                ))}
              </ul>
              {kind !== "ONLINE" && (
                <h3 className={styles.sectionTitle}>날짜가 정해진 모임</h3>
              )}
            </section>
          )}

          {studies.isSuccess &&
            items.length === 0 &&
            rooms.length > 0 &&
            kind !== "ONLINE" && (
              <p className={styles.note}>
                {hideClosed ? "모집 중인 " : ""}날짜가 정해진 모임이 아직
                없어요.
              </p>
            )}

          {studies.isSuccess && items.length === 0 && rooms.length === 0 && (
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
                    meetingServices={meta.data?.online.meetingServices}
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
      {sheetOpen && me && meta.data && (
        <RegionSheet
          districts={districtsOf(meta.data.regions)}
          regions={myRegions}
          myRegionOnly={myRegionOnlyPreferred}
          saving={saveRegions.isPending}
          error={
            saveRegions.isError
              ? "지역을 저장하지 못했어요.\n잠시 뒤 다시 시도해 주세요."
              : undefined
          }
          onClose={() => setSheetOpen(false)}
          onApply={(regionCodes, only) => {
            const done = () => {
              setMyRegionOnly(only);
              setSheetOpen(false);
            };
            const same =
              regionCodes.length === myRegions.length &&
              regionCodes.every((code) => myRegions.includes(code));
            if (same) done();
            else saveRegions.mutate(regionCodes, { onSuccess: done });
          }}
        />
      )}
    </main>
  );
}
