import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/**
 * 테스트 도구: 휠 선택(`WheelPicker`) 시트를 열어 칸마다 값을 누르고 "확인"한다. 칸 이름(오전/오후·시·분, 시간·분)과
 * 항목 글자("오후", "2시", "30분")로 고른다. 화면 코드에서는 쓰지 않는다.
 */
export async function pickWheel(
  user: Pick<UserEvent, "click">,
  fieldLabel: string,
  picks: Record<string, string>,
) {
  await user.click(screen.getByRole("button", { name: fieldLabel }));
  const sheet = screen.getByRole("dialog", { name: fieldLabel });
  for (const [wheel, option] of Object.entries(picks)) {
    await user.click(
      within(within(sheet).getByRole("listbox", { name: wheel })).getByRole(
        "option",
        { name: option },
      ),
    );
  }
  await user.click(within(sheet).getByRole("button", { name: "확인" }));
}
