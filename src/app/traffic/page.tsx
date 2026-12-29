import { PageHeader } from '@/components/records/RecordParts';
import { LiveTraffic } from '@/components/traffic/LiveTraffic';

export const metadata = { title: 'Live Traffic & Pickup ETA · Dispatch Desk' };

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-6">
      <PageHeader title="Live Traffic & Pickup ETA" description="Type where the truck is and where the pickup is. HERE works out the best truck route with the traffic of right now." />
      <LiveTraffic />
    </main>
  );
}
