import { create } from 'zustand';
import { CartLine, MenuItem, Order, User, WalletTxn } from '@/types';
import { createId } from '@/utils/id';

const WELCOME_BONUS_TXC = 1000; // 신규 가입 시 지급되는 톡시코인

type Cart = {
  restaurantId: string | null;
  restaurantName: string;
  deliveryFeeTxc: number;
  minOrderTxc: number;
  lines: CartLine[];
};

const EMPTY_CART: Cart = {
  restaurantId: null,
  restaurantName: '',
  deliveryFeeTxc: 0,
  minOrderTxc: 0,
  lines: [],
};

type AppState = {
  // ── 인증 ──
  user: User | null;
  login: (nickname: string, address?: string) => void;
  logout: () => void;

  // ── 톡시코인 지갑 ──
  balanceTxc: number;
  txns: WalletTxn[];
  charge: (amountTxc: number) => void;

  // ── 장바구니 (배민처럼 한 번에 한 가게만) ──
  cart: Cart;
  addToCart: (
    restaurant: { id: string; name: string; deliveryFeeTxc: number; minOrderTxc: number },
    item: MenuItem,
  ) => void;
  setCartQty: (menuItemId: string, qty: number) => void;
  clearCart: () => void;

  // ── 주문 ──
  orders: Order[];
  /** 장바구니를 로컬 데모 지갑의 톡시코인으로 결제. 잔액 부족 시 throw. */
  placeOrder: (address: string) => Order;
  /**
   * 온체인(MetaMask) TXC transfer 가 완료된 뒤 주문을 기록한다.
   * 잔액은 온체인에 있으므로 로컬 balanceTxc 는 건드리지 않는다.
   */
  recordOnchainOrder: (address: string, txHash: string, walletAddress: string) => Order;
  cancelOrder: (orderId: string) => void;
};

export const useAppStore = create<AppState>((set, get) => ({
  // ── 인증 ──
  user: null,
  login: (nickname, address) =>
    set({
      user: {
        id: createId('user'),
        nickname: nickname.trim() || '사용자',
        address: address?.trim() || '서울특별시 강남구 테헤란로 1',
      },
      balanceTxc: WELCOME_BONUS_TXC,
      txns: [
        {
          id: createId('txn'),
          type: 'charge',
          amountTxc: WELCOME_BONUS_TXC,
          memo: '신규 가입 톡시코인 지급',
          createdAt: new Date().toISOString(),
        },
      ],
    }),
  logout: () => set({ user: null, balanceTxc: 0, txns: [], orders: [], cart: EMPTY_CART }),

  // ── 지갑 ──
  balanceTxc: 0,
  txns: [],
  charge: (amountTxc) => {
    const amt = Math.max(0, Math.round(amountTxc));
    if (amt <= 0) return;
    const txn: WalletTxn = {
      id: createId('txn'),
      type: 'charge',
      amountTxc: amt,
      memo: '톡시코인 충전',
      createdAt: new Date().toISOString(),
    };
    set({ balanceTxc: get().balanceTxc + amt, txns: [txn, ...get().txns] });
  },

  // ── 장바구니 ──
  cart: EMPTY_CART,
  addToCart: (restaurant, item) => {
    const cart = get().cart;
    // 다른 가게 메뉴를 담으면 기존 장바구니를 비우고 새로 시작
    const base: Cart =
      cart.restaurantId && cart.restaurantId !== restaurant.id
        ? { ...EMPTY_CART }
        : cart;

    const lines = [...base.lines];
    const idx = lines.findIndex((l) => l.menuItemId === item.id);
    if (idx >= 0) lines[idx] = { ...lines[idx], qty: lines[idx].qty + 1 };
    else lines.push({ menuItemId: item.id, name: item.name, priceTxc: item.priceTxc, qty: 1 });

    set({
      cart: {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        deliveryFeeTxc: restaurant.deliveryFeeTxc,
        minOrderTxc: restaurant.minOrderTxc,
        lines,
      },
    });
  },
  setCartQty: (menuItemId, qty) => {
    const cart = get().cart;
    let lines = cart.lines.map((l) => (l.menuItemId === menuItemId ? { ...l, qty } : l));
    lines = lines.filter((l) => l.qty > 0);
    set({ cart: lines.length === 0 ? EMPTY_CART : { ...cart, lines } });
  },
  clearCart: () => set({ cart: EMPTY_CART }),

  // ── 주문 ──
  orders: [],
  placeOrder: (address) => {
    const { cart, balanceTxc, orders, txns } = get();
    if (!cart.restaurantId || cart.lines.length === 0) {
      throw new Error('장바구니가 비어 있습니다.');
    }
    const itemsTxc = cart.lines.reduce((s, l) => s + l.priceTxc * l.qty, 0);
    if (itemsTxc < cart.minOrderTxc) {
      throw new Error(`최소 주문 금액은 ${cart.minOrderTxc} TXC 입니다.`);
    }
    const totalTxc = itemsTxc + cart.deliveryFeeTxc;
    if (totalTxc > balanceTxc) {
      throw new Error('톡시코인 잔액이 부족합니다. 충전 후 다시 시도해주세요.');
    }

    const order: Order = {
      id: createId('order'),
      restaurantId: cart.restaurantId,
      restaurantName: cart.restaurantName,
      lines: cart.lines,
      itemsTxc,
      deliveryFeeTxc: cart.deliveryFeeTxc,
      totalTxc,
      address,
      status: 'paid',
      createdAt: new Date().toISOString(),
    };

    const payTxn: WalletTxn = {
      id: createId('txn'),
      type: 'pay',
      amountTxc: -totalTxc,
      memo: `${cart.restaurantName} 주문 결제`,
      createdAt: order.createdAt,
      orderId: order.id,
    };

    set({
      balanceTxc: balanceTxc - totalTxc,
      orders: [order, ...orders],
      txns: [payTxn, ...txns],
      cart: EMPTY_CART,
    });
    return order;
  },
  recordOnchainOrder: (address, txHash, walletAddress) => {
    const { cart, orders, txns } = get();
    if (!cart.restaurantId || cart.lines.length === 0) {
      throw new Error('장바구니가 비어 있습니다.');
    }
    const itemsTxc = cart.lines.reduce((s, l) => s + l.priceTxc * l.qty, 0);
    if (itemsTxc < cart.minOrderTxc) {
      throw new Error(`최소 주문 금액은 ${cart.minOrderTxc} TXC 입니다.`);
    }
    const totalTxc = itemsTxc + cart.deliveryFeeTxc;

    const order: Order = {
      id: createId('order'),
      restaurantId: cart.restaurantId,
      restaurantName: cart.restaurantName,
      lines: cart.lines,
      itemsTxc,
      deliveryFeeTxc: cart.deliveryFeeTxc,
      totalTxc,
      address,
      status: 'paid',
      createdAt: new Date().toISOString(),
      onchain: true,
      txHash,
      walletAddress,
    };

    const payTxn: WalletTxn = {
      id: createId('txn'),
      type: 'pay',
      amountTxc: -totalTxc,
      memo: `${cart.restaurantName} 주문 결제 (온체인)`,
      createdAt: order.createdAt,
      orderId: order.id,
      txHash,
    };

    // 온체인 결제이므로 로컬 balanceTxc 는 변경하지 않는다.
    set({ orders: [order, ...orders], txns: [payTxn, ...txns], cart: EMPTY_CART });
    return order;
  },
  cancelOrder: (orderId) => {
    const { orders, balanceTxc, txns } = get();
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    if (order.status === 'completed' || order.status === 'canceled') return;

    // 온체인 주문은 로컬 잔액을 환불하지 않는다(환불은 가맹점 지갑에서 온체인으로 처리).
    if (order.onchain) {
      const noteTxn: WalletTxn = {
        id: createId('txn'),
        type: 'refund',
        amountTxc: 0,
        memo: `${order.restaurantName} 주문 취소 — 온체인 환불은 가맹점에서 처리`,
        createdAt: new Date().toISOString(),
        orderId: order.id,
        txHash: order.txHash,
      };
      set({
        orders: orders.map((o) => (o.id === orderId ? { ...o, status: 'canceled' } : o)),
        txns: [noteTxn, ...txns],
      });
      return;
    }

    const refundTxn: WalletTxn = {
      id: createId('txn'),
      type: 'refund',
      amountTxc: order.totalTxc,
      memo: `${order.restaurantName} 주문 취소 환불`,
      createdAt: new Date().toISOString(),
      orderId: order.id,
    };

    set({
      balanceTxc: balanceTxc + order.totalTxc,
      orders: orders.map((o) => (o.id === orderId ? { ...o, status: 'canceled' } : o)),
      txns: [refundTxn, ...txns],
    });
  },
}));

// ── 파생 셀렉터 ──
export function cartItemsTxc(lines: CartLine[]): number {
  return lines.reduce((s, l) => s + l.priceTxc * l.qty, 0);
}
export function cartItemCount(lines: CartLine[]): number {
  return lines.reduce((s, l) => s + l.qty, 0);
}
