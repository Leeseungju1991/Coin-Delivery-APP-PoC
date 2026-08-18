// ── 지갑(MetaMask) 연결 컨텍스트 ────────────────────────────
// @metamask/sdk-react 로 MetaMask 모바일 지갑에 연결하고,
// TxcClient(ethers) 로 온체인 TXC 잔액 조회 · 결제(transfer)를 노출한다.
//
// 설정(EXPO_PUBLIC_TXC_*)이 없으면 isConfigured=false 로, 화면은 로컬 데모로 폴백한다.

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useSDK } from '@metamask/sdk-react';
import type { Eip1193Provider } from 'ethers';
import { TxcClient } from './erc20';
import { chainIdHex, isOnchainConfigured, walletConfig } from './config';

type WalletState = {
  isConfigured: boolean; // 온체인 결제 설정 완료 여부
  isConnected: boolean; // MetaMask 연결 여부
  address: string | null;
  chainId: string | null;
  wrongNetwork: boolean;
  onchainBalance: number | null;
  connecting: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchNetwork: () => Promise<void>;
  refreshBalance: () => Promise<void>;
  /** 주문 결제: 가맹점으로 TXC transfer 후 txHash 반환 */
  payOnchain: (amountTxc: number) => Promise<{ txHash: string; from: string }>;
};

const WalletCtx = createContext<WalletState | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const { sdk, connected, connecting, provider, account, chainId } = useSDK();
  const [onchainBalance, setOnchainBalance] = useState<number | null>(null);

  const isConfigured = isOnchainConfigured();
  const address = account ?? null;
  const isConnected = Boolean(connected && address);
  const wrongNetwork =
    isConnected && isConfigured && !!chainId && chainId.toLowerCase() !== chainIdHex().toLowerCase();

  const client = useMemo(
    () => (provider ? new TxcClient(provider as unknown as Eip1193Provider) : null),
    [provider],
  );

  const connect = useCallback(async () => {
    if (!sdk) throw new Error('MetaMask SDK 를 사용할 수 없는 환경입니다.');
    await sdk.connect();
  }, [sdk]);

  const disconnect = useCallback(() => {
    setOnchainBalance(null);
    sdk?.terminate();
  }, [sdk]);

  const switchNetwork = useCallback(async () => {
    if (!provider) return;
    await (provider as Eip1193Provider).request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: chainIdHex() }],
    });
  }, [provider]);

  const refreshBalance = useCallback(async () => {
    if (!client || !address || !isConfigured) return;
    try {
      setOnchainBalance(await client.balanceOf(address));
    } catch {
      setOnchainBalance(null);
    }
  }, [client, address, isConfigured]);

  const payOnchain = useCallback(
    async (amountTxc: number) => {
      if (!client) throw new Error('지갑이 연결되지 않았습니다.');
      if (!isConfigured) throw new Error('온체인 TXC 설정(EXPO_PUBLIC_TXC_*)이 없습니다.');
      if (wrongNetwork) throw new Error('MetaMask 네트워크를 결제 체인으로 변경해주세요.');
      const res = await client.pay(amountTxc);
      await refreshBalance();
      return res;
    },
    [client, isConfigured, wrongNetwork, refreshBalance],
  );

  const value: WalletState = {
    isConfigured,
    isConnected,
    address,
    chainId: chainId ?? null,
    wrongNetwork,
    onchainBalance,
    connecting: Boolean(connecting),
    connect,
    disconnect,
    switchNetwork,
    refreshBalance,
    payOnchain,
  };

  return <WalletCtx.Provider value={value}>{children}</WalletCtx.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletCtx);
  if (!ctx) throw new Error('useWallet 은 WalletProvider 안에서만 사용할 수 있습니다.');
  return ctx;
}

/** 결제 체인 표시용 라벨 */
export function chainLabel(): string {
  return walletConfig.chainIdDec ? `chain ${walletConfig.chainIdDec}` : '미설정';
}
