// ── 도메인 타입 ──────────────────────────────────────────────
// 결제 통화는 법정화폐가 아닌 톡시코인(TXC) 입니다. 모든 금액 필드는 TXC 단위.

export type User = {
  id: string;
  nickname: string;
  email?: string;
  address: string; // 배달 주소
};

export type FoodCategory = {
  id: number;
  name: string; // 예: "치킨"
  emoji: string; // 카테고리 아이콘 대용
};

export type MenuItem = {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  priceTxc: number; // 톡시코인 가격
  popular?: boolean;
};

export type Restaurant = {
  id: string;
  name: string;
  categoryId: number;
  emoji: string;
  rating: number; // 0.0 ~ 5.0
  reviewCount: number;
  etaMinutes: number; // 예상 배달 시간(분)
  deliveryFeeTxc: number; // 배달비(TXC)
  minOrderTxc: number; // 최소 주문 금액(TXC)
  tags: string[];
  menu: MenuItem[];
};

export type CartLine = {
  menuItemId: string;
  name: string;
  priceTxc: number;
  qty: number;
};

export type OrderStatus = 'paid' | 'cooking' | 'delivering' | 'completed' | 'canceled';

export type Order = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  lines: CartLine[];
  itemsTxc: number; // 메뉴 합계
  deliveryFeeTxc: number;
  totalTxc: number; // 실제 결제(차감)된 TXC
  address: string;
  status: OrderStatus;
  createdAt: string; // ISO
  // 온체인 결제 정보 (MetaMask/온체인 TXC로 결제한 주문)
  onchain?: boolean;
  txHash?: string; // transfer 트랜잭션 해시
  walletAddress?: string; // 결제한 지갑 주소
};

// 톡시코인 지갑 거래내역
export type TxnType = 'charge' | 'pay' | 'refund';

export type WalletTxn = {
  id: string;
  type: TxnType;
  amountTxc: number; // 양수: 입금(charge/refund), 음수: 출금(pay)
  memo: string;
  createdAt: string; // ISO
  orderId?: string;
  txHash?: string; // 온체인 결제 시 트랜잭션 해시
};

// 추천(추측) 엔진 결과
export type Recommendation = {
  restaurant: Restaurant;
  score: number;
  reason: string; // 추천 사유(설명 가능성)
};
