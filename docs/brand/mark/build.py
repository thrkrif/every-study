"""앱 아이콘(기울인 E)의 마스터 SVG와 파비콘 파일을 만든다 (docs/BRAND.md 5장 "확정안").

모양은 사용자가 준 512px 이미지를 한 줄씩 재서 옮긴 것이다. 글꼴을 쓰지 않고 다각형 하나로
그리므로 텍스트 아웃라인·글꼴 라이선스 문제가 없다.

실행: python3 docs/brand/mark/build.py  (저장소 루트에서, Pillow 필요)
결과:
  docs/brand/mark/mark.svg              마스터 (512 좌표)
  frontend/src/app/icon.svg             브라우저용 벡터 아이콘
  frontend/src/app/favicon.ico          16·32·48px
  frontend/src/app/apple-icon.png       180px (iOS 홈 화면)
  frontend/src/components/LogoMark.tsx  의 다각형 좌표는 이 스크립트가 출력한 값을 옮긴 것이다
"""

from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
APP = ROOT / "frontend/src/app"

BG = "#4F46E5"  # 로고 색. 화면 강조색(DESIGN 4장 primary)과 다르다: BRAND.md 6장
FG = "#FFFFFF"

# 똑바로 세운 E (512 좌표, 기준선 y=366). 잰 값: 세로획 왼쪽 150.5, 굵기 46, 가로획 높이 36.
LEFT, STEM = 150.5, 46
TOP, BASE = 146, 366
BARS = [  # (위, 아래, 오른쪽 끝)
    (146, 182, 323.8),
    (237, 273, 313.3),
    (330, 366, 329.1),
]
SLANT = 0.1918  # 기울기 (가로 이동 / 세로), 약 10.9도


def upright_outline():
    s = LEFT + STEM
    (t1, b1, r1), (t2, b2, r2), (t3, b3, r3) = BARS
    return [
        (LEFT, t1), (r1, t1), (r1, b1), (s, b1),
        (s, t2), (r2, t2), (r2, b2), (s, b2),
        (s, t3), (r3, t3), (r3, b3), (LEFT, b3),
    ]


def outline():
    return [(round(x + SLANT * (BASE - y), 1), y) for x, y in upright_outline()]


def svg(size_attr=""):
    pts = " ".join(f"{x:g},{y:g}" for x, y in outline())
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"{size_attr}>'
        f'<rect width="512" height="512" fill="{BG}"/>'
        f'<polygon points="{pts}" fill="{FG}"/></svg>\n'
    )


def raster(size, ss=16):
    big = size * ss
    im = Image.new("RGB", (big, big), BG)
    k = big / 512
    ImageDraw.Draw(im).polygon([(x * k, y * k) for x, y in outline()], fill=FG)
    # RGBA 로 저장한다: Next.js(Turbopack)는 RGB PNG 가 든 ICO 를 읽지 못하고 화면 전체가 500 이 된다.
    return im.resize((size, size), Image.LANCZOS).convert("RGBA")


def main():
    (HERE / "mark.svg").write_text(svg(), encoding="utf-8")
    (APP / "icon.svg").write_text(svg(), encoding="utf-8")
    raster(180).save(APP / "apple-icon.png", optimize=True)
    raster(48).save(APP / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)],
                    append_images=[raster(16), raster(32)])
    print("points:", " ".join(f"{x:g},{y:g}" for x, y in outline()))


if __name__ == "__main__":
    main()
