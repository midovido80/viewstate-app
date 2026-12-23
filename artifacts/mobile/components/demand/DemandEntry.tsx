import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Badge, Card, Row, useL } from '@/components/account/ui';
import { useRealAccount } from '@/contexts/RealAccountContext';
import { demandAccess, type DemandAccess } from '@/services/demandRequests';

/** Appears only for accounts approved to receive customer requests. */
export function DemandEntry() {
  const request = useRealAccount()?.request;
  const router = useRouter();
  const { L } = useL();
  const [access, setAccess] = useState<DemandAccess | null>(null);
  useFocusEffect(useCallback(() => {
    if (!request) return;
    let active = true;
    void demandAccess(request).then(value => { if (active) setAccess(value); });
    return () => { active = false; };
  }, [request]));
  if (!access?.operator) return null;
  return (
    <Card>
      <Row
        first
        icon="inbox"
        testID="settings-demand"
        title={L('طلبات ديماند', 'Demand requests')}
        sub={L('طلبات الزبائن من تطبيق ديماند', 'Customer requests from Demand')}
        right={access.waiting ? <Badge kind="warn" text={String(access.waiting)} /> : undefined}
        onPress={() => router.push('/demand' as never)}
      />
    </Card>
  );
}
