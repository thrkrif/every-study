/**
 * 앱 아이콘(기울인 E). 원본과 생성 스크립트는 docs/brand/mark/build.py, 결정은 BRAND 6장.
 * 로고 색은 화면 강조색(primary)과 다르다. 바꿀 때는 build.py 와 이 파일을 함께 고친다.
 * 장식이다: 옆의 서비스 이름이 접근 가능한 이름을 맡는다.
 */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="512" height="512" fill="#4F46E5" />
      <polygon
        points="192.7,146 366,146 359.1,182 231.8,182 221.2,237 338,237 331.1,273 214.3,273 203.4,330 336,330 329.1,366 150.5,366"
        fill="#FFFFFF"
      />
    </svg>
  );
}
