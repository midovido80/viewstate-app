import { useLocalSearchParams } from 'expo-router';
import { DemandDetail } from '@/components/demand/DemandDetail';

export default function DemandDetailRoute() {
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  return <DemandDetail key={requestId} id={requestId} />;
}
