# 자동 배포 (CD) — PLAN T-013

GitHub Actions가 이미지를 만들어 AWS ECR에 올리고, AWS SSM으로 EC2에 "받아서 띄워라"라고 시킨다. SSH 22번 포트를 열지 않고, AWS 접근 키도 GitHub에 두지 않는다(GitHub OIDC로 배포 전용 IAM 역할을 잠깐 빌린다). 파일은 `.github/workflows/deploy.yml`과 `deploy/remote-deploy.sh`다.

```
main 병합 / 수동 실행
  → plan   : 바뀐 경로로 배포 대상(backend·frontend·config) 결정
  → build  : Arm 러너에서 이미지를 만들어 ECR에 올림 (태그 = 커밋 SHA)
  → deploy : SSM → EC2 에서 remote-deploy.sh
              ECR 로그인 → 이미지 받기 → .env 의 *_IMAGE 갱신 → compose up
                (바꾼 서비스만. compose.yaml 이 바뀌었으면 서비스 전체를 띄워 설정이 달라진 컨테이너도 다시 만듦)
              → HTTPS 상태 확인 → 실패하면 이전 이미지로 되돌림
              → 정상이면 수집기(alloy) 띄우기 (모니터링을 켠 서버만)
```

## 언제 배포되나

| 상황 | 동작 |
|---|---|
| `main`에 병합(push) | 바뀐 경로만: `backend/**` → 백엔드, `frontend/**` → 프론트, `deploy/**` → 설정 파일(compose·Caddyfile·config.alloy) 반영. 그 밖의 변경(문서 등)은 건너뜀 |
| Actions 화면 > Deploy > **Run workflow** | `develop` 또는 `main`을 골라 `all` / `backend` / `frontend` / `config` 배포 |
| `develop` 병합 | 배포하지 않음 (운영 서버가 1대라 develop이 곧 운영이 되기 때문. AGENTS.md의 "main은 사람만 병합"과 맞춤) |

배포는 한 번에 하나씩 순서대로 돈다(`concurrency`). 도는 배포를 취소하지 않는다.

## 처음 한 번 준비 (사람, AWS 콘솔)

AWS 계정 ID는 12자리 숫자, 리전은 `ap-northeast-2`(서울)다. 아래 `<...>`는 본인 값으로 바꾼다.

### 1. ECR 저장소 2개

ECR > 프라이빗 레지스트리 > 리포지토리 > **리포지토리 생성**. 이름은 `every-study-backend`, `every-study-frontend`(이름이 같아야 한다). 태그 변경 가능성은 "불변"으로 둔다(커밋 SHA 태그라 덮어쓸 일이 없다).

디스크가 쌓이지 않게 각 리포지토리의 **수명 주기 정책**에 "이미지 개수가 3개 초과이면 오래된 것 만료"를 둔다.

### 2. EC2 인스턴스 역할 (서버가 SSM·ECR을 쓰게)

IAM > 역할 > 역할 생성 > 신뢰할 수 있는 엔터티 **AWS 서비스 / EC2**. 정책 두 개를 붙인다.

- `AmazonSSMManagedInstanceCore`
- `AmazonEC2ContainerRegistryReadOnly`

역할 이름은 `every-study-ec2`. 만든 뒤 EC2 > 인스턴스 `every-study` 선택 > **작업 > 보안 > IAM 역할 수정**에서 이 역할을 연결한다.

연결 후 몇 분 안에 Systems Manager > **플릿 관리자**에 인스턴스가 **온라인**으로 보여야 한다. 안 보이면 서버에서 `sudo snap restart amazon-ssm-agent`(Ubuntu AMI는 SSM Agent가 snap으로 들어 있다. 없으면 `sudo snap install amazon-ssm-agent --classic`)를 하고 다시 확인한다.

### 3. 서버에 AWS CLI 설치

서버(`ssh every-study-vm`)에서 한 번:

```bash
sudo apt-get install -y unzip
curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip" -o /tmp/awscliv2.zip
unzip -q /tmp/awscliv2.zip -d /tmp
sudo /tmp/aws/install
aws --version
aws sts get-caller-identity   # 인스턴스 역할(every-study-ec2)이 보이면 연결된 것
```

### 4. GitHub OIDC 공급자와 배포 역할

IAM > ID 공급자 > **공급자 추가** > OpenID Connect. 공급자 URL `https://token.actions.githubusercontent.com`, 대상(Audience) `sts.amazonaws.com`.

IAM > 역할 > 역할 생성 > **웹 자격 증명** > 위 공급자 선택. 역할 이름은 `every-study-github-deploy`. 신뢰 정책은 아래처럼 `main`·`develop` 브랜치의 이 저장소만 허용한다(저장소 이름이 다르면 바꾼다).

GitHub는 저장소 설정에 따라 OIDC `sub`를 두 형식 중 하나로 보낸다. 새 저장소는 소유자·저장소 숫자 ID가 들어간 `repo:thrkrif@<소유자 ID>/every-study@<저장소 ID>:ref:refs/heads/main` 형식이고(불변 주체), 예전 저장소는 `repo:thrkrif/every-study:ref:refs/heads/main`이다. 어느 쪽인지는 `gh api repos/thrkrif/every-study/actions/oidc/customization/sub`의 `sub_claim_prefix`로 확인한다(`use_immutable_subject: true`면 새 형식). 정책에는 두 형식을 모두 적어 두면 설정이 바뀌어도 동작한다. 이 저장소의 값은 아래 예시의 `<...>` 자리에 `thrkrif@103479629`, `every-study@1450016386`을 넣는다. 형식이 맞지 않으면 build 단계에서 `Not authorized to perform sts:AssumeRoleWithWebIdentity`가 난다.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Federated": "arn:aws:iam::<계정ID>:oidc-provider/token.actions.githubusercontent.com" },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
      "StringLike": { "token.actions.githubusercontent.com:sub": [
        "repo:<소유자>@<소유자 ID>/<저장소>@<저장소 ID>:ref:refs/heads/main",
        "repo:<소유자>@<소유자 ID>/<저장소>@<저장소 ID>:ref:refs/heads/develop",
        "repo:thrkrif/every-study:ref:refs/heads/main",
        "repo:thrkrif/every-study:ref:refs/heads/develop"
      ] }
    }
  }]
}
```

권한은 인라인 정책으로 필요한 것만 준다.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "ecr:GetAuthorizationToken", "Resource": "*" },
    {
      "Effect": "Allow",
      "Action": [
        "ecr:DescribeImages", "ecr:BatchCheckLayerAvailability", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload", "ecr:PutImage", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"
      ],
      "Resource": [
        "arn:aws:ecr:ap-northeast-2:<계정ID>:repository/every-study-backend",
        "arn:aws:ecr:ap-northeast-2:<계정ID>:repository/every-study-frontend"
      ]
    },
    {
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": [
        "arn:aws:ec2:ap-northeast-2:<계정ID>:instance/<인스턴스 ID>",
        "arn:aws:ssm:ap-northeast-2::document/AWS-RunShellScript"
      ]
    },
    { "Effect": "Allow", "Action": "ssm:GetCommandInvocation", "Resource": "*" }
  ]
}
```

이 역할은 이 인스턴스에 명령을 보내고 이미지 2개를 올리는 것만 할 수 있다. 인스턴스를 새로 만들면(ID가 바뀌면) 정책의 인스턴스 ID와 GitHub 변수 `EC2_INSTANCE_ID`를 함께 고친다.

### 5. GitHub 저장소 변수

저장소 Settings > Secrets and variables > Actions > **Variables**(Secrets가 아니다. 모두 공개되어도 되는 값이다)에 추가한다.

| 변수 | 값 |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | 위 4번 역할의 ARN (`arn:aws:iam::<계정ID>:role/every-study-github-deploy`) |
| `EC2_INSTANCE_ID` | `i-...` (인스턴스 ID) |
| `APP_DOMAIN` | `every-study.kr` |
| `NEXT_PUBLIC_KAKAO_MAP_APP_KEY` | 카카오맵 JavaScript 키(REST·Admin 키가 아니다). 브라우저에 공개되는 키라 Secrets가 아니라 Variables에 두고, 카카오 콘솔의 JavaScript SDK 도메인 제한으로 보호한다 |
| `NEXT_PUBLIC_SAMPLE_PLACES` | (선택) 지도 키 없이 시험하는 임시 환경에서만 `true`(지도 대신 예시 장소). 운영에서는 두지 않는다 |
| `BUILD_RUNNER` | (선택) 비우면 Arm 러너(`ubuntu-24.04-arm`). Arm 러너를 쓸 수 없으면 `ubuntu-latest`로 두면 에뮬레이션으로 빌드한다(훨씬 느리다) |

`NEXT_PUBLIC_*`는 프론트 이미지를 **빌드할 때** 굳는다. 값을 바꾸면 프론트를 다시 배포해야 반영된다.

### 6. 첫 배포

Actions > Deploy > **Run workflow** > 브랜치 `develop`(또는 `main`), target `all`. 처음에는 서버의 `.env`에 `BACKEND_IMAGE`, `FRONTEND_IMAGE`가 없어서 `all`로 한다. 끝나면 `https://every-study.kr`이 새 이미지로 떠 있다.

## 되돌리기와 한계

- 배포 뒤 `https://api.<도메인>/api/v1/meta/options`와 `https://<도메인>/`이 최대 약 3분 안에 응답하지 않으면 **이전 이미지로 자동으로 되돌리고** 실패로 끝난다. 서버 로그(컨테이너 상태, 백엔드 로그 마지막 40줄)가 Actions 로그에 남는다.
- **Flyway 스키마 변경은 되돌리지 않는다.** 마이그레이션이 이미 적용된 뒤 새 코드가 실패하면, 이전 코드가 새 스키마와 맞는지 사람이 확인한다. 그래서 스키마는 "추가만 하고 나중에 지운다"는 순서로 바꾸는 게 안전하다.
- 사람이 직접 되돌리려면 이전 커밋을 골라 **Run workflow**를 다시 돌린다. 그 커밋의 이미지가 ECR에 이미 있으면(태그가 불변이라 덮어쓸 수 없다) 빌드를 건너뛰고 그대로 배포하고, 없으면(수명 주기 정책으로 3개를 넘겨 지워졌으면) 다시 빌드한다.
- 같은 커밋을 다시 돌릴 때는 `NEXT_PUBLIC_*` 변수를 바꿔도 프론트 이미지가 새로 만들어지지 않는다(같은 태그가 있어 건너뜀). 값을 바꿔 다시 배포하려면 새 커밋을 올리거나, ECR에서 그 태그의 이미지를 지우고 다시 돌린다.
- 헬스 체크용 전용 엔드포인트(`/actuator/health` 등)는 아직 없어서, 로그인 없이 열리는 `/api/v1/meta/options`로 대신한다. 전용 엔드포인트는 운영 마감(T-065)에서 정한다.

## 수동 배포(`deploy.sh`)와 함께 쓸 때

`deploy.sh`는 내 컴퓨터에서 빌드해 `every-study-*:latest`로 보낸다. CD가 한 번 돌고 나면 서버 `.env`에 `BACKEND_IMAGE`, `FRONTEND_IMAGE`가 적혀서 compose가 ECR 이미지를 쓰므로, 그 뒤 `deploy.sh`로 보낸 이미지는 쓰이지 않는다. 수동 배포로 돌아가려면 서버 `.env`에서 그 두 줄을 지운다. 평소에는 한 가지 방식만 쓴다.

## 문제 해결

| 증상 | 확인 |
|---|---|
| plan 단계에서 "저장소 변수가 없습니다" | 위 5번 변수 이름 |
| `Not authorized to perform sts:AssumeRoleWithWebIdentity` | 4번 신뢰 정책의 `sub` 형식(숫자 ID가 들어간 새 형식인지), 저장소 이름·브랜치, OIDC 공급자 |
| push 단계 `not authorized to perform: ecr:...` | 배포 역할 인라인 정책의 ECR 액션 8개가 빠짐없이 들어 있는지(`CompleteLayerUpload` 등) |
| build 단계 `denied`/`no basic auth` | 배포 역할의 ECR 권한, 저장소 이름이 `every-study-backend`·`every-study-frontend`인지 |
| SSM 단계에서 `InvalidInstanceId` | 2번 역할이 인스턴스에 붙었는지, 플릿 관리자에서 온라인인지 |
| 서버 출력에 `AWS CLI 가 없습니다` | 3번 |
| `ECR 에 로그인` 단계 실패 | 인스턴스 역할에 `AmazonEC2ContainerRegistryReadOnly`가 있는지 |
| 배포는 성공했는데 서버 출력에 `경고: ... 수집기` | 모니터링 키가 비었거나 수집기 이미지를 받지 못했다. 서비스는 정상이다. [README "모니터링"](README.md) |
| 상태 확인 실패 후 되돌림 | Actions 로그의 서버 출력(백엔드 로그). `.env` 필수 키 누락은 `docker compose` 메시지에 키 이름이 나온다 |
