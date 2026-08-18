// ── TXC ERC-20 토큰 클라이언트 (ethers v6) ──────────────────
// 온체인 톡시코인(TXC) 잔액 조회 및 "결제 = transfer(가맹점, 금액)" 를 담당한다.
// EIP-1193 provider(MetaMask)를 ethers BrowserProvider 로 감싸서 사용한다.

import { BrowserProvider, Contract, formatUnits, parseUnits } from 'ethers';
import type { Eip1193Provider } from 'ethers';
import { walletConfig } from './config';

// 결제에 필요한 최소 ERC-20 ABI
const ERC20_ABI = [
  'function decimals() view returns (uint8)',
  'function balanceOf(address owner) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
] as const;

export type PayResult = { txHash: string; from: string };

export class TxcClient {
  private provider: BrowserProvider;
  private decimalsCache?: number;

  constructor(eip1193: Eip1193Provider) {
    this.provider = new BrowserProvider(eip1193);
  }

  private async decimals(contract: Contract): Promise<number> {
    if (this.decimalsCache === undefined) {
      this.decimalsCache = Number(await contract.decimals());
    }
    return this.decimalsCache;
  }

  /** 지정 주소의 온체인 TXC 잔액을 정수(TXC 단위)로 반환 */
  async balanceOf(address: string): Promise<number> {
    const contract = new Contract(walletConfig.contract, ERC20_ABI, this.provider);
    const [raw, dec] = await Promise.all([
      contract.balanceOf(address) as Promise<bigint>,
      this.decimals(contract),
    ]);
    return Math.floor(Number(formatUnits(raw, dec)));
  }

  /**
   * 주문 결제 = 가맹점 주소로 TXC transfer.
   * MetaMask 서명 팝업 → 트랜잭션 전송 → 1 컨펌 대기 후 txHash 반환.
   */
  async pay(amountTxc: number): Promise<PayResult> {
    const signer = await this.provider.getSigner();
    const from = await signer.getAddress();
    const contract = new Contract(walletConfig.contract, ERC20_ABI, signer);
    const dec = await this.decimals(contract);
    const amount = parseUnits(String(amountTxc), dec);

    const tx = await contract.transfer(walletConfig.merchant, amount);
    const receipt = await tx.wait(1);
    return { txHash: receipt?.hash ?? tx.hash, from };
  }
}
