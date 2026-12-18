import { useSyncExternalStore } from "react";

const KEY = "everystudy.list.myRegionOnly";
const CHANGED = "everystudy:my-region-only";
/** 저장소를 못 쓰는 브라우저에서 이번 방문 동안만 기억하는 값 */
let memory: boolean | undefined;

/**
 * 목록의 "내 지역만" 켜기·끄기 (PRD 4.3). 기본은 켜짐이고 마지막 선택을 이 브라우저에 기억한다.
 * 보기 설정일 뿐이라 서버에 저장하지 않는다. 서버 렌더링에서는 기본값(켜짐)을 쓴다.
 */
export function useMyRegionOnly(): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(subscribe, read, () => true);
  return [value, write];
}

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "false";
  } catch {
    // 저장소를 못 쓰는 브라우저(사생활 보호 모드 등)는 이번 방문 동안의 값, 없으면 기본값을 쓴다
    return memory ?? true;
  }
}

function write(next: boolean) {
  memory = next;
  try {
    window.localStorage.setItem(KEY, String(next));
  } catch {
    // 기억하지 못해도 이번 화면에서는 동작한다
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}
