import {
  privacyPolicyIntro,
  privacyPolicySections,
  type PolicyBlock,
} from "@/lib/privacyPolicy";
import styles from "./PrivacyPolicyView.module.css";

type Props = {
  /** 빈칸이 남은 초안이면 위에 안내 띠를 보인다 (로컬 검토용) */
  draft: boolean;
};

/** 개인정보 처리방침 본문 (PLAN T-066). 글의 원본은 `lib/privacyPolicy.ts` 다 */
export function PrivacyPolicyView({ draft }: Props) {
  return (
    <main className={styles.page}>
      {draft && (
        <p className={styles.draft} role="note">
          초안이에요.{"\n"}[ ] 빈칸을 채우기 전에는 운영 화면에 보이지 않아요.
        </p>
      )}
      <h1 className={styles.title}>개인정보 처리방침</h1>
      {privacyPolicyIntro().map((line) => (
        <p key={line} className={styles.text}>
          {line}
        </p>
      ))}
      {privacyPolicySections().map((section) => (
        <section key={section.title} className={styles.section}>
          <h2 className={styles.heading}>{section.title}</h2>
          {section.blocks.map((block, index) => (
            <Block key={index} block={block} />
          ))}
        </section>
      ))}
    </main>
  );
}

function Block({ block }: { block: PolicyBlock }) {
  switch (block.kind) {
    case "p":
      return <p className={styles.text}>{block.lines.join("\n")}</p>;
    case "list":
      return (
        <ul className={styles.list}>
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
    case "table":
      return (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {block.head.map((cell) => (
                  <th key={cell} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row.join("|")}>
                  {row.map((cell, index) => (
                    <td key={index}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}
