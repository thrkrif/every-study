import Link from "next/link";
import { privacyPolicyReady } from "@/lib/privacyPolicy";
import styles from "./SiteFooter.module.css";

/**
 * 첫 화면(목록) 맨 아래 안내 (DESIGN 5장 하단 안내). 처리방침은 누구나 늘 찾을 수 있게 홈에 걸어 두고,
 * 다른 글과 구분되게 굵게 쓴다 (개인정보 보호법 제30조, PLAN T-066). 빈칸을 채워 공개하기 전에는 그리지 않는다.
 */
export function SiteFooter() {
  if (!privacyPolicyReady()) return null;
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <Link href="/privacy" className={styles.policy}>
          개인정보 처리방침
        </Link>
      </div>
    </footer>
  );
}
