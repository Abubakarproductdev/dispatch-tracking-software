import { PageHeader } from '@/components/records/RecordParts';
import { RouteWeatherPanel } from '@/components/weather/RouteWeatherPanel';

export const metadata = { title: 'Route weather · Dispatch Desk' };

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
      <PageHeader
        title="Route weather"
        description="Type the route you chose: pickup, the cities on the way and the delivery. See the weather at each place for the hour the truck gets there."
      />
      <RouteWeatherPanel />
    </main>
  );
}
