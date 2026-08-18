// ── 온체인 톡시코인(TXC) 설정 ───────────────────────────────
// 실제 배포 시 아래 값을 .env(EXPO_PUBLIC_*) 로 주입한다.
// 값이 비어 있으면 앱은 자동으로 "로컬 데모 지갑" 모드로 동작한다.
//
//   EXPO_PUBLIC_TXC_CHAIN_ID   결제 체인 ID (예: 11155111 = Sepolia, 80002 = Polygon Amoy)
//   EXPO_PUBLIC_TXC_CONTRACT   TXC ERC-20 토큰 컨트랙트 주소 (0x...)
//   EXPO_PUBLIC_TXC_MERCHANT   주문 결제를 수취할 가맹점/트레저리 주소 (0x...)
//   EXPO_PUBLIC_TXC_RPC        (선택) 잔액 읽기용 RPC URL

const isAddress = (v?: string): boolean => /^0x[a-fA-F0-9]{40}$/.test(v ?? '');

export const walletConfig = {
  chainIdDec: Number(process.env.EXPO_PUBLIC_TXC_CHAIN_ID ?? 0),
  contract: process.env.EXPO_PUBLIC_TXC_CONTRACT ?? '',
  merchant: process.env.EXPO_PUBLIC_TXC_MERCHANT ?? '',
  rpcUrl: process.env.EXPO_PUBLIC_TXC_RPC ?? '',
} as const;

/** 결제 체인 ID 를 EIP-1193 표준 16진수 문자열(0x...)로 반환 */
export function chainIdHex(): string {
  return '0x' + walletConfig.chainIdDec.toString(16);
}

/** 온체인 결제에 필요한 값(컨트랙트·가맹점 주소·체인)이 모두 설정되었는지 */
export function isOnchainConfigured(): boolean {
  return (
    walletConfig.chainIdDec > 0 &&
    isAddress(walletConfig.contract) &&
    isAddress(walletConfig.merchant)
  );
}

/** 0x1234…abcd 형태로 주소 축약 */
export function shortAddress(addr?: string | null): string {
  if (!addr) return '';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}
