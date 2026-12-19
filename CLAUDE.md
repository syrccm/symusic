# SY Music 작업 규칙

수영로말씀적용찬양(SY Music, https://www.symusic.win) 저장소에서 Claude Code가 따르는 규칙이다.
스택은 React / Vite / TypeScript / Tailwind / Firebase / Vercel이고, main에 push하면 Vercel이 자동 배포한다.

## 기본 규칙

- 수정하기 전에 관련 파일을 먼저 읽는다. 구현 전에 STEP 0(읽기 전용 조사)을 하고 보고한다.
- 커밋 전에 `npx tsc -b`, `npm run lint`, `npm run build`가 모두 통과하는지 확인한다.
- 빌드 통과가 런타임 안전을 뜻하지는 않는다. iOS 동작은 PC에서 재현되지 않으므로 배포 후 실기기(Android·iPhone)에서 확인한다.
- push 전에 `git fetch`를 한다. 원격에 봇 커밋(`public/data/*` 데이터)이 있으면 `git pull --rebase`를 쓰고, `--force`는 쓰지 않는다.
- 커밋 메시지는 한글 한 줄, 965바이트 이하로 쓴다.
- `.env`와 키는 출력하거나 커밋하지 않는다.

## 작업 원칙 (andrej-karpathy-skills 기반, MIT)

속도보다 신중함을 우선한다. 사소한 작업에는 상황에 맞게 판단한다.

### 1. 코딩 전에 생각하기
- 가정은 먼저 밝히고, 확실하지 않으면 묻는다.
- 해석이 여러 가지면 조용히 하나를 고르지 말고 선택지를 제시한다.
- 더 단순한 방법이 있으면 말하고, 필요하면 반대 의견을 낸다.
- 이해되지 않는 부분이 있으면 멈추고, 무엇이 불명확한지 짚어서 묻는다.

### 2. 단순하게
- 요청한 것 이상의 기능을 넣지 않는다.
- 한 번만 쓰는 코드에 추상화를 만들지 않는다.
- 요청하지 않은 유연성이나 설정 옵션을 넣지 않는다.
- 일어날 수 없는 상황에 대한 오류 처리를 넣지 않는다.
- 200줄로 쓴 것이 50줄로 가능하면 다시 쓴다.

### 3. 필요한 곳만 수정
- 주변 코드, 주석, 서식을 "개선"하지 않는다.
- 고장 나지 않은 것을 리팩터링하지 않는다.
- 내 방식과 달라도 기존 스타일을 따른다.
- 관련 없는 죽은 코드를 발견하면 지우지 말고 알려 준다.
- 내 변경 때문에 쓰이지 않게 된 import, 변수, 함수만 정리한다.
- 기준: 변경한 모든 줄이 요청에서 직접 나온 것이어야 한다.

### 4. 검증 가능한 목표
- 작업을 확인 가능한 목표로 바꿔서 시작한다.
- 여러 단계 작업은 "단계 → 확인 방법" 형태의 짧은 계획을 먼저 밝힌다.
- 테스트 코드가 없는 영역은 빌드 통과와 실기기(Android·iPhone) 확인 항목을 검증 기준으로 삼는다.

### SY Music 예외
- 인증, 보안 규칙, .env와 관련된 코드는 "단순하게"를 이유로 줄이지 않는다.
- iOS·인앱 브라우저(카카오톡 등) 대응 코드는 "일어날 수 없는 상황"으로 보지 않고 줄이지 않는다.


## 스킬 개선 관찰 (task-observer)

(task-observer activation block — template of v3.15.0)
Before the first tool call of any session, the first turn after a
compaction included, and before writing or proposing a plan, invoke the
task-observer skill AND run its Session Start Protocol: loading alone
activates nothing, and a harness note not to re-execute earlier skills does
not cover this protocol. The first call is one batch: an `ls` of the
workspace path below, the skill load and its per-skill lookup,
  bash "C:/Users/user/Desktop/symusic/.claude/skills/task-observer/scripts/skill-load.sh" "C:/Users/user/Desktop/symusic/.claude" task-observer
with both paths filled in at install. A host that requires its plan call
first puts it in that batch, the protocol as its first item, revised after
the scan. Every turn with a tool call counts,
however simple it looks. Report a step you did not run in one line before
the answer when the user can act on it; every skipped step is recorded in
skill-observations/session-starts.log for the user. If the skill does not
resolve, tell the user in your first reply, never only in a log, naming the
probe (the skill listing, or the directory on disk); re-check the listing
on every later turn with a tool call and run the protocol the first time it
resolves. On disk but unlisted, or refused ("Unknown skill"): read its
SKILL.md directly and run the protocol; that is the activation, said once.

After each task, list this session's observation records and append, in the
same turn, a one-line summary of it to skill-observations/checkpoints.log
(ids and titles, or "none logged" plus one line per user correction and per
incident, each with why it is not an observation), never from memory. The
reply names what was logged, or that nothing was, in one line; details are
in that file. It catches a skill that never ran.

The task-observer workspace for this project (the folder that CONTAINS
skill-observations/, not skill-observations/ itself) is:
  C:/Users/user/Desktop/symusic/.claude
Every path the skill uses derives from that root, never from the working
directory. A subagent dispatched by a session that runs this protocol, or
a run whose environment sets TASK_OBSERVER_ROLE=child, does not run it and
does not write to the log; it reports its findings to its caller. Another
agent tool that reads this file only as a fallback for its own rules
skips this block.
