import type { District } from "@/lib/api/meta";
import { CheckChips } from "./CheckChips";
import styles from "./RegionPicker.module.css";

/**
 * 내 지역(권역) 고르기 (PRD 4.1). 1~`max`개를 고른다. 묶음("경기")의 권역은 어느 시·군인지 아래에 풀어 적는다.
 * 온보딩과 내 정보 수정이 함께 쓴다.
 */
export function RegionPicker({
  districts,
  values,
  max,
  onChange,
}: {
  districts: readonly District[];
  values: readonly string[];
  max: number;
  onChange: (values: string[]) => void;
}) {
  const grouped = districts.filter((district) => district.cities.length > 0);
  return (
    <div className={styles.picker}>
      <CheckChips
        legend={`내 지역 (최대 ${max}개)`}
        choices={districts.map((district) => ({
          value: district.code,
          label: district.label,
        }))}
        values={values}
        max={max}
        onChange={onChange}
      />
      {grouped.length > 0 && (
        <dl className={styles.cities}>
          {grouped.map((district) => (
            <div key={district.code} className={styles.cityRow}>
              <dt>{district.label}</dt>
              <dd>{district.cities.join("·")}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
