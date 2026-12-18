import styles from "./ChoiceChips.module.css";
import type { Choice } from "./ChoiceChips";

/** 여러 개 고르는 선택 칩 (DESIGN 5장 선택 칩). 실제로는 체크박스다. */
export function CheckChips({
  legend,
  hideLegend = false,
  choices,
  values,
  max,
  onChange,
}: {
  legend: string;
  /** 화면에는 숨기고 화면 낭독기에만 읽히는 legend 인지 */
  hideLegend?: boolean;
  choices: readonly Choice[];
  values: readonly string[];
  /** 고를 수 있는 최대 개수. 다 고르면 나머지 칩을 잠근다 */
  max?: number;
  onChange: (values: string[]) => void;
}) {
  return (
    <fieldset className={styles.group}>
      <legend className={hideLegend ? "visually-hidden" : styles.legend}>
        {legend}
      </legend>
      <div className={styles.chips}>
        {choices.map((choice) => {
          const checked = values.includes(choice.value);
          const full = max !== undefined && values.length >= max;
          return (
            <label key={choice.value} className={styles.chip}>
              <input
                type="checkbox"
                value={choice.value}
                checked={checked}
                disabled={!checked && full}
                onChange={() =>
                  onChange(
                    checked
                      ? values.filter((value) => value !== choice.value)
                      : [...values, choice.value],
                  )
                }
                className={styles.input}
              />
              <span className={styles.face}>{choice.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
