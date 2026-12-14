import { describe, expect, it } from "vitest";
import { districtsOf, regionLabels, type RegionOption } from "./meta";

const leaf = (
  code: string,
  name: string,
  description?: string,
): RegionOption => ({
  code,
  name,
  selectable: true,
  ...(description ? { description } : {}),
  children: [],
});

const REGIONS: RegionOption[] = [
  leaf("SEOUL", "서울"),
  {
    code: "GYEONGGI",
    name: "경기",
    selectable: false,
    children: [
      leaf("GYEONGGI_SOUTH", "경기 남부", "수원·용인·화성"),
      leaf("GYEONGGI_NORTHWEST", "경기 북서부", "고양·파주·김포"),
    ],
  },
  leaf("DAEJEON_SEJONG", "대전/세종"),
];

describe("districtsOf", () => {
  it("고를 수 있는 권역만 화면 순서대로 꺼내고, 경기 권역에는 묶음 이름과 시·군을 단다", () => {
    expect(districtsOf(REGIONS)).toEqual([
      { code: "SEOUL", label: "서울", cities: [] },
      {
        code: "GYEONGGI_SOUTH",
        label: "경기 남부",
        group: "경기",
        cities: ["수원", "용인", "화성"],
      },
      {
        code: "GYEONGGI_NORTHWEST",
        label: "경기 북서부",
        group: "경기",
        cities: ["고양", "파주", "김포"],
      },
      { code: "DAEJEON_SEJONG", label: "대전/세종", cities: [] },
    ]);
  });
});

describe("regionLabels", () => {
  it("코드를 화면 이름으로 바꾸고 모르는 코드는 그대로 둔다", () => {
    expect(
      regionLabels(["GYEONGGI_SOUTH", "SEOUL", "OLD"], districtsOf(REGIONS)),
    ).toEqual(["경기 남부", "서울", "OLD"]);
  });
});
