import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// DESIGN 7장 문구 규칙: 한 문구에 문장이 둘 이상이면 문장마다 줄을 바꾼다.
// 문장 끝(마침표·물음표·느낌표) 뒤에 다음 문장이 같은 줄로 이어지는 화면 문구를 찾는다.
// 문자열은 `\n`, JSX 글은 `{"\n"}`으로 나누면 `body`의 `white-space: pre-line`이 줄을 바꾼다.
const SRC = dirname(fileURLToPath(import.meta.url));

// 다음 문장은 한글·따옴표·괄호나 값(`${…}`, JSX `{…}`)으로 시작한다
const SENTENCE_GAP = /[가-힣)][.?!][ \t]+([가-힣'"(“‘]|\$?\{[a-zA-Z])/;
const LINE_END = /[가-힣)][.?!]\s*$/;
const LINE_START = /^\s*[가-힣'"(“‘]/;

/** 주석 줄이면 null, 아니면 줄 끝 주석을 뗀 코드 */
function codeOf(line: string): string | null {
  if (/^(\/\/|\*|\/\*|\{\/\*)/.test(line.trim())) return null;
  return line.replace(/(^|\s)\/\/.*$/, "");
}

/** 한 줄에 두 문장이 이어진 곳의 줄 번호(1부터) */
function joinedSentences(source: string): number[] {
  const lines = source.split("\n");
  const found: number[] = [];
  lines.forEach((line, index) => {
    const code = codeOf(line);
    if (code === null) return;
    if (SENTENCE_GAP.test(code)) {
      found.push(index + 1);
      return;
    }
    // JSX 글은 줄이 나뉘어 있어도 화면에서는 한 줄로 이어진다
    const next = lines[index + 1];
    if (
      LINE_END.test(code) &&
      next !== undefined &&
      codeOf(next) !== null &&
      LINE_START.test(next)
    )
      found.push(index + 1);
  });
  return found;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")
      ? [path]
      : [];
  });
}

describe("문구 줄바꿈 (DESIGN 7장)", () => {
  it("문장이 끝난 뒤 같은 줄에 다음 문장이 오면 찾아낸다", () => {
    expect(joinedSentences('const a = "닫혀요. 다시 열 수 없어요.";')).toEqual([
      1,
    ]);
    expect(
      joinedSentences(
        "const b = `${name} 링크가 아니에요. ${hint} 처럼 넣어요.`;",
      ),
    ).toEqual([1]);
    expect(joinedSentences("<p>탈퇴할까요? 되돌릴 수 없어요.</p>")).toEqual([
      1,
    ]);
    // JSX 글이 줄을 넘겨 이어지는 경우
    expect(
      joinedSentences("  남아 있어요.\n  필요 없으면 지워 주세요."),
    ).toEqual([1]);
  });

  it("줄을 나눈 문구와 주석은 그냥 둔다", () => {
    expect(
      joinedSentences('const a = "닫혀요.\\n다시 열 수 없어요.";'),
    ).toEqual([]);
    expect(joinedSentences('  남아 있어요.{"\\n"}필요 없으면 지워요.')).toEqual(
      [],
    );
    expect(joinedSentences("// 닫는다. 다시 열지 않는다.")).toEqual([]);
    expect(joinedSentences(" * 닫는다. 다시 열지 않는다.")).toEqual([]);
    expect(joinedSentences('["닫혀요.",\n "다시 열 수 없어요."]')).toEqual([]);
  });

  it("화면 코드의 문구는 한 줄에 두 문장을 두지 않는다", () => {
    const problems = sourceFiles(SRC).flatMap((path) =>
      joinedSentences(readFileSync(path, "utf8")).map(
        (line) => `${relative(SRC, path)}:${line}`,
      ),
    );
    expect(problems).toEqual([]);
  });
});
