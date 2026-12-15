import { useEffect, useId, useRef, useState } from "react";
import type { District } from "@/lib/api/meta";
import { Button } from "./Button";
import styles from "./RegionSheet.module.css";

/**
 * 목록에서 내 지역을 고치는 시트 (PRD 4.1·4.3, T-092). 플랩풋볼의 "지역 선택"처럼 아래에서 올라온다.
 * 내 지역 목록(빼기), 지역 더하기, "내 지역만 보기" 켜기·끄기를 고르고 "적용"으로 한 번에 반영한다.
 * 내 지역은 1~`max`개다. 마지막 하나는 뺄 수 없다.
 */
export function RegionSheet({
  districts,
  regions,
  max,
  myRegionOnly,
  saving,
  error,
  onApply,
  onClose,
}: {
  districts: readonly District[];
  regions: readonly string[];
  max: number;
  myRegionOnly: boolean;
  saving: boolean;
  error?: string;
  onApply: (regions: string[], myRegionOnly: boolean) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string[]>([...regions]);
  const [only, setOnly] = useState(myRegionOnly);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    sheet.current?.focus();
  }, []);

  const byCode = new Map(districts.map((item) => [item.code, item]));
  // 화면 순서로 보여 준다 (서버도 이 순서로 저장한다)
  const chosen = districts.filter((item) => picked.includes(item.code));
  const rest = districts.filter((item) => !picked.includes(item.code));

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        ref={sheet}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            지역 선택
          </h2>
          <button
            type="button"
            className={styles.close}
            aria-label="닫기"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {adding ? (
          <>
            <p className={styles.help}>더할 지역을 골라 주세요.</p>
            <ul className={styles.list}>
              {rest.map((item) => (
                <li key={item.code}>
                  <button
                    type="button"
                    className={styles.pick}
                    onClick={() => {
                      setPicked((current) => [...current, item.code]);
                      setAdding(false);
                    }}
                  >
                    <RegionName district={item} />
                  </button>
                </li>
              ))}
            </ul>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              돌아가기
            </Button>
          </>
        ) : (
          <>
            <label className={styles.switch}>
              <input
                type="checkbox"
                checked={only}
                onChange={(event) => setOnly(event.target.checked)}
              />
              내 지역만 보기
            </label>
            {picked.length < max && (
              <button
                type="button"
                className={styles.add}
                onClick={() => setAdding(true)}
              >
                + 지역 더하기
              </button>
            )}
            <ul className={styles.list}>
              {chosen.map((item) => (
                <li key={item.code} className={styles.row}>
                  <RegionName district={byCode.get(item.code) ?? item} />
                  <button
                    type="button"
                    className={styles.remove}
                    disabled={picked.length <= 1}
                    aria-label={`${item.label} 빼기`}
                    onClick={() =>
                      setPicked((current) =>
                        current.filter((code) => code !== item.code),
                      )
                    }
                  >
                    빼기
                  </button>
                </li>
              ))}
            </ul>
            <p className={styles.help}>
              {max}곳까지 고를 수 있어요. 비대면 스터디는 지역과 관계없이
              보여요.
            </p>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <Button
              variant="primary"
              pending={saving}
              pendingLabel="적용하는 중…"
              onClick={() =>
                onApply(
                  chosen.map((item) => item.code),
                  only,
                )
              }
            >
              적용
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** 권역 이름과 (경기 권역이면) 드는 시·군 */
function RegionName({ district }: { district: District }) {
  return (
    <span className={styles.name}>
      <span className={styles.label}>{district.label}</span>
      {district.cities.length > 0 && (
        <span className={styles.cities}>{district.cities.join("·")}</span>
      )}
    </span>
  );
}
