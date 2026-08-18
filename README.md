# 톡시잇 (ToxicEat) · PoC

> 원본 저장소(`Toxiceat-web3`, private)에서 **핵심 결제/지갑 로직만 발췌**해 공개한 포트폴리오용 PoC입니다.
> 실 서비스 코드(전체 화면 UI, 실 배포 설정, `.env` 실값, 전체 테스트 스위트, 실 사용자·주문 데이터)는
> 포함하지 않으며, 아래 "포함된 것 / 뺀 것" 절을 참고해 주세요.
> 제작자 — **LEE SEUNG JU** (플렉스웹 · 인도 개발자 4인 리드)

법정화폐 대신 **지갑(MetaMask)에 연결된 토큰(TXC)** 으로 음식을 주문하는 React Native 배달 앱입니다.
"결제 = 카드 승인"이 아니라 **"결제 = 토큰 소비"** 라는 모델을 배달 앱 UX에 그대로 이식한 프로젝트로,
데모용 로컬 지갑과 실제 온체인(MetaMask + ERC-20 TXC) 결제 경로를 하나의 지갑 레이어 뒤에서 분기시킨 것이 핵심입니다.

---

## 1. 시스템 구조도 (IA / 데이터 흐름)

```text
┌───────────────────────────────────────────────────────────────────┐
│                         화면(UI) — React Native                    │
│   Welcome → Login → [홈 탭 / 주문내역 탭 / 지갑 탭 / 마이 탭]         │
└───────────────────────────────┬────────────────────────────────────┘
                                 │ 홈 탭: 음식점 → 메뉴 담기 → 장바구니
                                 ▼
                        ┌─────────────────┐
                        │  CheckoutScreen   │  ← 온체인/로컬 분기 지점 (본 PoC 포함)
                        └────────┬──────────┘
                                 │ onPay()
              ┌──────────────────┴───────────────────┐
              │ 지갑 연결됨(MetaMask)                  │ 미연결(데모)
              ▼                                        ▼
  ┌───────────────────────────┐         ┌───────────────────────────────┐
  │   WalletContext (연결)      │         │      useAppStore (zustand)      │
  │   useSDK() → MetaMask 계정  │         │      로컬 지갑 레이어 ★핵심       │
  └──────────────┬──────────────┘         │  1) 잔액 검증 balanceTxc≥합계+배달비│
                 │ payOnchain()           │  2) 코인 소비 balanceTxc -= amount │
                 ▼                        │  3) 주문 생성 orders += paid       │
  ┌───────────────────────────┐         │  4) 거래 기록 txns += {type:'pay'} │
  │   TxcClient (ethers v6)     │         └────────────────┬────────────────┘
  │   ERC-20 balanceOf/transfer │                          │
  │   → MetaMask 서명 팝업      │                          │
  │   → transfer(가맹점, 금액)  │                          ▼
  │   → 1 컨펌 → txHash         │                balanceTxc · orders · txns
  └──────────────┬──────────────┘                (앱 내 단일 진실원천)
                 │ recordOnchainOrder(address, txHash, walletAddress)
                 ▼
      orders += { onchain:true, txHash }  (로컬 balanceTxc는 변경 안 함 —
                                            실 잔액은 체인 위에 있으므로)

                                 │
                                 ▼
                          [주문내역 화면]
                                 │ 취소
                                 ▼
              ┌───────────────────────────────────────┐
              │ cancelOrder(orderId)                    │
              │  · 로컬 주문 → 전액 refund, balanceTxc+= │
              │  · 온체인 주문 → 로컬 잔액 불변,          │
              │    "환불은 가맹점 지갑에서 온체인 처리"    │
              │    안내만 거래내역에 기록                 │
              └───────────────────────────────────────┘
```

**요청 1건의 흐름 (IA 플로우)**

1. 로그인(데모) 시 신규 가입 보너스로 **1,000 TXC**를 즉시 지급하고 `charge` 거래를 기록한다.
2. 홈 탭에서 카테고리로 음식점을 탐색하고 상세 화면에서 메뉴를 장바구니에 담는다(배민처럼 **한 번에 한 가게**만 담긴다 — 다른 가게 메뉴를 담으면 기존 장바구니가 초기화된다).
3. 장바구니에서 **최소 주문 금액**과 **TXC 잔액**을 미리 검증해 결제 버튼 활성 여부를 결정한다.
4. `CheckoutScreen`이 `wallet.isConfigured && wallet.isConnected` 를 확인해 **온체인 모드 / 로컬 데모 모드**를 실시간으로 분기한다.
5. **로컬 모드**: `useAppStore.placeOrder()` 하나가 잔액 검증 → 코인 차감 → 주문 생성(`paid`) → 거래 기록을 **원자적으로** 처리한다.
6. **온체인 모드**: `WalletContext.payOnchain()` → `TxcClient.pay()` 가 MetaMask 서명 팝업을 띄우고 ERC-20 `transfer(가맹점 주소, 금액)` 트랜잭션을 전송, 1 컨펌 후 `txHash`를 반환한다. 이어서 `recordOnchainOrder()`가 주문을 기록하되 **로컬 잔액은 건드리지 않는다**(진짜 잔액은 체인 위에 있으므로).
7. 주문 취소 시 로컬 결제 건은 `cancelOrder()`가 전액을 즉시 환불(`refund` 거래 기록)하지만, 온체인 결제 건은 클라이언트가 임의로 되돌릴 수 없으므로 "가맹점 지갑에서 온체인으로 환불 처리"라는 안내 거래만 남긴다 — **자금 이동 권한과 UI 상태를 명확히 분리**한 설계다.
8. `recommend.ts`가 주문 이력 + 음식점 메타데이터를 가중 점수화해 홈 화면에 "다음에 시킬 맛집"을 추천한다.

---

## 2. 핵심 알고리즘

### 2.1 지갑 레이어 — 로컬 ↔ 온체인 결제의 단일 인터페이스 (`useAppStore.ts`)

이 프로젝트의 가장 차별화된 설계는 **"결제 수단이 바뀌어도 주문 로직은 바뀌지 않는다"**는 원칙이다.
`placeOrder()`(로컬)와 `recordOnchainOrder()`(온체인) 두 함수가 **동일한 주문 스키마**(`Order`, `WalletTxn`)를 생성하도록 맞춰져 있어서, 화면·주문내역·지갑 UI는 결제 경로가 무엇이었는지 신경 쓰지 않고 동일하게 렌더링할 수 있다. 차이는 `order.onchain`/`txHash` 필드 하나로만 드러난다.
잔액 검증(`itemsTxc < minOrderTxc`, `totalTxc > balanceTxc`) 실패 시 `throw`로 처리해 **잔액 차감 이전에 트랜잭션을 중단**시키는 방식으로, 자금 이동이 "검증 → 실행"의 두 단계로 분리된 원자적 흐름을 보장한다.

### 2.2 온체인 결제 브리지 — MetaMask + ERC-20 TXC (`wallet/erc20.ts`, `wallet/WalletContext.tsx`)

`@metamask/sdk-react`로 얻은 EIP-1193 provider를 `ethers.BrowserProvider`로 감싸, 최소한의 ERC-20 ABI(`decimals`, `balanceOf`, `transfer`)만으로 결제에 필요한 기능만 노출하는 얇은 클라이언트(`TxcClient`)를 분리했다. `decimals()`는 컨트랙트 호출마다 다시 조회하지 않도록 인스턴스에 캐시한다.
`isOnchainConfigured()`(주소 정규식 검증 포함)가 `.env`의 컨트랙트/가맹점 주소가 모두 유효할 때만 온체인 모드를 켜고, 그렇지 않으면 **앱 전체가 자동으로 로컬 데모 지갑으로 폴백**한다 — 즉 이 저장소는 아무 설정 없이도 그대로 실행 가능하도록 설계됐다.

### 2.3 추천(추측) 엔진 — 설명 가능한 가중 점수화 (`utils/recommend.ts`)

별도 서버·ML 모델 없이 `평점(0.30) · 인기도(0.20) · 카테고리 선호(0.25) · 재주문(0.15) · 배달속도(0.10)` 다섯 요소의 **가중합**으로 추천 점수를 계산한다. 주문 이력이 없는 콜드 스타트 사용자에게는 평점·인기·속도만으로 대체되고, 각 추천 결과에는 가장 기여도가 큰 요소를 사람이 읽을 수 있는 사유(`"다시 주문하기 좋아요"` 등)로 노출해 **설명 가능성(explainability)**을 우선한 단순한 구조로 설계했다.

---

## 3. 포함된 것 / 뺀 것

**포함 (핵심 로직 발췌)**

| 파일 | 역할 |
|---|---|
| `src/store/useAppStore.ts` | 지갑 레이어 — 잔액 검증/소비/반환, 주문 생성·취소, 로컬·온체인 스키마 통합 ★핵심 |
| `src/wallet/erc20.ts` | ethers v6 기반 ERC-20 TXC 클라이언트 (`balanceOf`, `transfer`) |
| `src/wallet/config.ts` | 온체인 설정 파싱/검증, 체인ID 변환, 주소 축약 유틸 |
| `src/wallet/WalletContext.tsx` | MetaMask SDK 연결 컨텍스트, 네트워크 확인, 결제 오케스트레이션 |
| `src/screens/home/CheckoutScreen.tsx` | 로컬/온체인 결제 분기 UI 및 트리거 로직 |
| `src/utils/recommend.ts` | 가중치 기반 추천(추측) 엔진 |
| `src/types.ts` | 도메인 타입(User/Order/WalletTxn/Restaurant 등) |
| `.env.example` | 온체인 결제에 필요한 환경변수 **키 이름만** (실값 없음) |

**뺀 것**

- 나머지 화면 UI 전체(홈/음식점 상세/장바구니/주문내역/지갑/마이페이지 화면 구현, 내비게이션 스택, 컴포넌트)와 mock 음식점/카테고리 데이터
- **모든 실제 `.env` 값** — 컨트랙트 주소, 가맹점(수취) 지갑 주소, RPC URL. 저장소 전체를 `0x[0-9a-fA-F]{40,64}`, `PRIVATE_KEY`, `MNEMONIC`, `SECRET_KEY` 등 패턴으로 스캔했으며 실제 개인키·니모닉·실 컨트랙트 주소는 **원본 저장소에도 존재하지 않았다**(예시값만 사용)
- 실 사용자 데이터, 실 주문·거래 내역, 실 지갑 서명/트랜잭션 로그
- 배포 설정(`app.json`의 배포 관련 값, EAS/스토어 설정), 전체 테스트 스위트, lint/CI 설정

이 PoC는 **결제·지갑 아키텍처 설계를 보여주기 위한 발췌본**이며 그대로 실행되는 서비스가 아닙니다.
원본 저장소는 비공개(private)로 운영됩니다.

---

## 4. 스택

Expo SDK 52 · React Native 0.76 · TypeScript · React Navigation (Native Stack + Bottom Tabs) ·
zustand(전역 상태 · 지갑 레이어) · **@metamask/sdk-react**(MetaMask 모바일 지갑 연결, EIP-1193) ·
**ethers v6**(온체인 ERC-20 TXC 잔액 조회 · transfer 결제)

원본 저장소: `Toxiceat-web3` (private) · 프로젝트 목록: https://my-page-lee.vercel.app/
