# PRIC Price Tracker · 프릭

> 독립 범용 가격·상품 추적 서비스로 SOMA와 연동합니다. PriceTrace의 기술 식별자와 데이터 계약은 유지합니다.

PriceTrace는 영수증에 남은 구매 가격과 공식 판매채널의 등재 정보를 **출처, 관측 시점, 상품 식별 근거**와 함께 탐색하는 웹 앱입니다. 영수증 관측가는 현재 판매가가 아니며, 공식 등재는 특정 지점의 재고나 실제 구매를 뜻하지 않습니다.

> 이 문서는 저장소에서 확인할 수 있는 구현 범위를 설명합니다. 실제 배포와 운영 데이터 적용은 별도 검증이 필요합니다.

## 현재 구현

- 공개 영수증과 상품 관측, PX 공식 판매채널 snapshot을 분리해 읽고 상품·매장·식당 화면에서 검색·필터·가격 기록을 탐색합니다.
- 표준 상품군, 정확한 판매 규격, 판매처 상품과 원본 관측을 별도 식별자로 다룹니다. 상품명 유사도만으로 동일 상품을 확정하지 않고, 관리자 검토와 승인 경계를 둡니다.
- 게스트 장바구니는 이 기기의 `localStorage`에 보관합니다. SOMA 로그인 후에는 계정의 관심 상품과 장바구니를 복원합니다. 기기에 담았던 항목은 계정 관리에서 직접 선택해 복사합니다.
- 계정별 쓰기 요청은 각 항목의 마지막 확인 버전과 함께 보냅니다. 다른 기기에서 먼저 수정한 항목은 저장을 보류하고 목록을 다시 확인하도록 안내합니다. 로그아웃하면 화면과 메모리에서 계정의 목록을 제거합니다.
- 공개 가격은 `/functions/v1/soma-pric/v1/catalog/offers`에서 인증 정보 없이 검색합니다. 판매처 상품 번호, 관측 가격, 규격, 날짜, 출처가 남습니다. 표준 상품과의 관계는 별도로 검증하며, 일시적인 조회 장애 중에도 번들에 포함된 공개 자료를 확인할 수 있습니다.
- 인증·관리자 화면과 소유자 범위의 상세 식별자 조회 경로가 코드에 있습니다. 검증된 영수증, 단독 가격 관측, 구매·결제 이력 관측의 입력 계약과 migration도 저장소에 있습니다. 개별 RPC의 실제 운영 적용·권한·기기 연동은 별도 검증 대상입니다.
- 기존 물품 배분·정산 도메인 코드는 보존되어 있지만 현재 공개 메인 화면의 주요 흐름은 상품 탐색과 장바구니입니다.

## 실행과 검사

Node.js 22.22.0과 npm을 사용합니다. 기본 빌드는 SOMA 공개 함수 주소를 사용합니다. `.env` 파일이나 별도의 프로젝트 키가 필요하지 않습니다.

```powershell
npm.cmd ci
npm.cmd run dev
```

공개 웹 빌드와 기존 검토자 업무 화면은 각각 별도의 Playwright 설정으로 검사합니다.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test
npm.cmd run check:public-receipts
npm.cmd run check:public-official-catalog
npm.cmd run build
npm.cmd run test:e2e:public
npm.cmd run test:e2e
```

두 테스트에는 Playwright의 Chromium이 필요합니다. `test:e2e:public`은 정적 산출물의 요청을 가로채서 합성 계정으로 테스트합니다. `test:e2e`는 개발 서버를 검토자 모드로 열고 기존 권한과 구매·상품 검토 기능을 검사합니다.

## 계정과 검토자 권한

- 첫 화면 상단에서 SOMA 로그인 또는 계정 관리를 엽니다. 가입 방식은 서버의 현재 정책을 따릅니다. 로그인 정보는 메모리에만 유지되므로 앱을 완전히 닫거나 새로고침하면 다시 로그인합니다.
- 별도 검토자 배포만 `NEXT_PUBLIC_PRIC_WORKSPACE=operations`와 기존 공개 API 설정을 사용합니다. 이 설정으로 권한은 부여되지 않습니다. 기존 인증, 관리자 역할 확인, 서버의 데이터 접근 정책을 모두 유지합니다. 공개 Pages와 앱에는 검토자 설정을 넣지 않습니다.
- LUCA의 `?view=products&catalogProductId=<uuid>` 링크로 표준 상품을 확인할 수 있습니다. 기존 계정의 구매 기록을 가리키는 `storeProductId`, `storeId`, `restaurantMenuId` 링크는 경로를 보존하고 소유자 권한이 필요하다고 안내합니다.
- [내 정보](docs/contracts/INFORMATION_INBOX_V1.md)에서 사용자가 선택한 원문과 검토 상태를 비공개로 보관합니다. 이 기록은 공개 가격이나 영양 정보로 자동 반영되지 않습니다.

## 모바일 빌드

Android와 iOS 모두 `com.yeonsik.pricetracker`와 루트 경로에 맞춘 정적 번들을 사용합니다. Android는 `npm run android:debug`로 빌드합니다. iOS는 Xcode 26이 있는 macOS에서 다음을 실행합니다. 로그인 대화상자를 지원하기 위해 iOS 15.4 이상을 대상으로 합니다.

```sh
CAPACITOR_BUILD=true npm run build
npx --no-install cap sync ios
node scripts/ios/check-bundle.mjs
bash scripts/ios/package-unsigned.sh
```

GitHub Actions의 `PRIC iOS unsigned IPA` 워크플로는 `PRIC-ios-unsigned` 아티팩트에 `PRIC-unsigned.ipa`를 저장합니다. 실제 설치에는 Apple 서명이 필요합니다.

## 데이터와 권한 경계

- 공개 영수증은 `data/public/receipts/`, 연결 관측은 `data/public/product-observations.v3.json`, 공식 판매채널 snapshot은 `data/public/official-channel-catalog/`에서 읽습니다.
- 원본 이미지와 원본 JSON은 `private-data/`에 두며 Git과 공개 번들에서 제외합니다. 공개 projection은 스키마·연결·금지 필드 검사를 통과해야 합니다.
- 공개 영수증을 갱신할 때는 `npm.cmd run sync:public-receipts` 후 `npm.cmd run check:public-receipts`를 실행하고 생성된 diff를 검토합니다. 공식 카탈로그에도 별도의 sync/check 명령이 있습니다.
- OCR 또는 AI가 제안한 이름·상품 identity는 확정 근거가 아닙니다. 미확정 후보와 정확한 서버 식별자를 구분하고, 사용자 소유 데이터는 인증·RLS 경계 안에 둡니다.
- 가격은 관측 시점과 출처가 있는 기록입니다. 실시간 가격, 현재 재고, 자동 상품 일치를 보장하지 않습니다.

## 배포와 검증 범위

`main` push 시 GitHub Actions가 Next.js 정적 산출물을 [GitHub Pages](https://soma-lifeos.github.io/PRIC/)에 배포합니다. 웹 빌드는 저장소 이름을 기본 경로로 사용하며 로컬 빌드에서는 `/PRIC`을 기본값으로 사용합니다. 개발 서버는 `/PriceTrace`를 유지합니다. 운영 API의 접근 권한과 실제 기기에서의 동작은 배포 후 별도로 확인합니다.

## 관련 문서

- [GOAL.md](GOAL.md): 제품 방향과 데이터 모델 원칙
- [verified receipt ingestion v2](docs/contracts/VERIFIED_RECEIPT_INGESTION_V2.md), [standalone price observation v3](docs/contracts/STANDALONE_PRICE_OBSERVATION_V3.md), [purchase price observation v4](docs/contracts/PURCHASE_PRICE_OBSERVATION_V4.md): 입력 계약
- [Project Intro](docs/Project_Intro.md), [Project Detail](docs/Project_Detail.md): 해당 문서에 표시된 기준 커밋의 상세 기록
