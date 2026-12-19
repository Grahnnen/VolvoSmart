import type { JSX } from 'react';
import { AppBanners } from '../components/AppBanners';
import { ErrorView, LoadingView } from '../components/StateViews';
import { TabBar } from '../components/TabBar';
import { ClimatePage } from '../pages/ClimatePage';
import { HomePage } from '../pages/HomePage';
import { SettingsPage } from '../pages/SettingsPage';
import { VehiclePage } from '../pages/VehiclePage';
import { WifiBenchPage } from '../pages/WifiBenchPage';
import { useVehicle } from '../state/VehicleProvider';
import { useHashRoute, type RouteId } from './routes';

const pages: Record<RouteId, () => JSX.Element | null> = {
  home: HomePage,
  climate: ClimatePage,
  vehicle: VehiclePage,
  settings: SettingsPage,
};

export function App() {
  const route = useHashRoute();
  const { status, error, refresh, apiLabel } = useVehicle();
  const bench = apiLabel === 'LilyGO Wi-Fi bench' || apiLabel === 'LilyGO MQTT bench';
  const Page = pages[route];

  // Settings stays reachable even when the service is down (e.g. to turn off a simulation).
  const blocked = status !== 'ready' && (bench || route !== 'settings');

  return (
    <div className="app">
      <main className="app__main">
        {status === 'ready' && !bench && <AppBanners />}
        {blocked ? (
          status === 'loading' ? (
            <LoadingView />
          ) : (
            <ErrorView message={error ?? 'Something went wrong.'} onRetry={() => void refresh()} />
          )
        ) : bench ? (
          <WifiBenchPage />
        ) : (
          <div key={route} className="page-transition">
            <Page />
          </div>
        )}
      </main>
      {!bench && <TabBar current={route} />}
    </div>
  );
}
