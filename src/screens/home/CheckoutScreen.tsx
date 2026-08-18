import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, Alert, ScrollView } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CommonActions } from '@react-navigation/native';
import { HomeStackParamList } from '@/navigation/types';
import { Card } from '@/components/Card';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useAppStore, cartItemsTxc } from '@/store/useAppStore';
import { formatTxc } from '@/utils/format';
import { useWallet } from '@/wallet/WalletContext';
import { shortAddress } from '@/wallet/config';

type Props = NativeStackScreenProps<HomeStackParamList, 'Checkout'>;

export function CheckoutScreen({ navigation }: Props) {
  const cart = useAppStore((s) => s.cart);
  const user = useAppStore((s) => s.user);
  const balanceTxc = useAppStore((s) => s.balanceTxc);
  const placeOrder = useAppStore((s) => s.placeOrder);
  const recordOnchainOrder = useAppStore((s) => s.recordOnchainOrder);

  const wallet = useWallet();
  const onchainMode = wallet.isConfigured && wallet.isConnected;

  const [address, setAddress] = useState(user?.address ?? '');
  const [paying, setPaying] = useState(false);

  const itemsTxc = cartItemsTxc(cart.lines);
  const totalTxc = itemsTxc + cart.deliveryFeeTxc;
  const afterBalance = balanceTxc - totalTxc;

  const goOrders = () =>
    navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Home' }] }));

  const onPay = async () => {
    if (!address.trim()) {
      Alert.alert('주소 필요', '배달 받을 주소를 입력해주세요.');
      return;
    }

    // ── 온체인 결제 (MetaMask 연결됨) ──
    if (onchainMode) {
      try {
        setPaying(true);
        const { txHash, from } = await wallet.payOnchain(totalTxc); // TXC transfer → 서명 → 컨펌
        const order = recordOnchainOrder(address.trim(), txHash, from);
        Alert.alert(
          '온체인 결제 완료 🪙',
          `${formatTxc(order.totalTxc)} 를 지갑에서 전송했습니다.\ntx: ${txHash.slice(0, 10)}…`,
          [{ text: '주문내역 보기', onPress: goOrders }],
        );
      } catch (e) {
        Alert.alert('온체인 결제 실패', e instanceof Error ? e.message : '트랜잭션이 취소되었거나 실패했습니다.');
      } finally {
        setPaying(false);
      }
      return;
    }

    // ── 로컬 데모 결제 ──
    try {
      const order = placeOrder(address.trim());
      Alert.alert('결제 완료 🪙', `${formatTxc(order.totalTxc)} 결제가 완료되었습니다.\n주문이 접수되었어요.`, [
        { text: '주문내역 보기', onPress: goOrders },
      ]);
    } catch (e) {
      Alert.alert('결제 실패', e instanceof Error ? e.message : '알 수 없는 오류');
    }
  };

  const payDisabled = paying || (onchainMode ? wallet.wrongNetwork : afterBalance < 0);
  const payTitle = paying
    ? '지갑 서명 대기 중…'
    : onchainMode
      ? `${formatTxc(totalTxc)} 지갑으로 결제`
      : `${formatTxc(totalTxc)} 톡시코인으로 결제`;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {/* 결제 방식 배너 */}
      <View style={[styles.mode, onchainMode ? styles.modeOn : styles.modeDemo]}>
        <Text style={styles.modeText}>
          {onchainMode
            ? `🦊 MetaMask 온체인 결제 · ${shortAddress(wallet.address)}`
            : '🧪 로컬 데모 지갑 결제 (지갑 미연결)'}
        </Text>
        {onchainMode && wallet.wrongNetwork && (
          <Text style={styles.modeWarn}>⚠︎ 결제 체인으로 네트워크를 변경해주세요.</Text>
        )}
      </View>

      <Card>
        <Text style={styles.label}>배달 주소</Text>
        <TextInput value={address} onChangeText={setAddress} placeholder="배달 받을 주소" style={styles.input} />
      </Card>

      <Card>
        <Text style={styles.shop}>{cart.restaurantName}</Text>
        {cart.lines.map((l) => (
          <View key={l.menuItemId} style={styles.row}>
            <Text style={styles.itemName}>
              {l.name} × {l.qty}
            </Text>
            <Text style={styles.itemPrice}>{formatTxc(l.priceTxc * l.qty)}</Text>
          </View>
        ))}
      </Card>

      <Card>
        <Text style={styles.payTitle}>🪙 톡시코인 결제</Text>
        <View style={styles.row}>
          <Text style={styles.sLabel}>메뉴 합계</Text>
          <Text style={styles.sValue}>{formatTxc(itemsTxc)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.sLabel}>배달비</Text>
          <Text style={styles.sValue}>{formatTxc(cart.deliveryFeeTxc)}</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <Text style={styles.totalLabel}>결제 금액</Text>
          <Text style={styles.totalValue}>{formatTxc(totalTxc)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.sLabel}>{onchainMode ? '온체인 잔액' : '결제 후 잔액'}</Text>
          <Text style={[styles.sValue, !onchainMode && afterBalance < 0 && { color: '#DC2626' }]}>
            {onchainMode
              ? wallet.onchainBalance != null
                ? formatTxc(wallet.onchainBalance)
                : '조회 필요'
              : formatTxc(afterBalance)}
          </Text>
        </View>
      </Card>

      <PrimaryButton title={payTitle} onPress={onPay} disabled={payDisabled} />
      <Text style={styles.hint}>
        {onchainMode
          ? '* 지갑에서 TXC 토큰을 가맹점 주소로 전송해 결제합니다.'
          : '* 법정화폐가 아닌 톡시코인(TXC)으로만 결제됩니다. 지갑을 연결하면 온체인 결제로 전환됩니다.'}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  mode: { borderRadius: 10, padding: 10 },
  modeOn: { backgroundColor: '#FEF3C7' },
  modeDemo: { backgroundColor: '#F3F4F6' },
  modeText: { fontSize: 13, fontWeight: '700', color: '#92400E' },
  modeWarn: { fontSize: 12, color: '#DC2626', marginTop: 4, fontWeight: '600' },
  label: { fontSize: 13, color: '#374151', marginBottom: 8 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#D1D5DB', borderRadius: 10, padding: 12, fontSize: 15 },
  shop: { fontSize: 16, fontWeight: '800', marginBottom: 8, color: '#111827' },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 },
  itemName: { fontSize: 14, color: '#374151' },
  itemPrice: { fontSize: 14, color: '#111827', fontWeight: '600' },
  payTitle: { fontSize: 16, fontWeight: '800', marginBottom: 8, color: '#0F766E' },
  sLabel: { fontSize: 14, color: '#4B5563' },
  sValue: { fontSize: 14, color: '#111827', fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E5E7EB', marginVertical: 8 },
  totalLabel: { fontSize: 16, fontWeight: '800', color: '#111827' },
  totalValue: { fontSize: 18, fontWeight: '800', color: '#0F766E' },
  hint: { fontSize: 12, color: '#6B7280', textAlign: 'center' },
});
