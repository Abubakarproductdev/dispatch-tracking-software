'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type { LayerGroup, Map as LeafletMap } from 'leaflet';
import type { LiveIncident, LiveRoute } from '@/types/live';
import { hillPlace, hillText } from '@/lib/routing/hills';
import type { LatLon, TripPlace } from '@/types/trip';

export const TRAFFIC_COLORS = { free: '#1d4ed8', slow: '#d97706', jam: '#dc2626' } as const;

interface Props {
  from: TripPlace;
  to: TripPlace;
  routes: LiveRoute[];
  chosen: LiveRoute;
  incidents: LiveIncident[];
  onChoose: (id: string) => void;
}

/** The routes on a real map. The chosen one shows its traffic in color. */
export function TrafficMap({ from, to, routes, chosen, incidents, onChoose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [noPictures, setNoPictures] = useState(false);

  // Leaflet needs a browser, so it is loaded only here.
  useEffect(() => {
    let cancelled = false;
    let made: LeafletMap | null = null;
    import('leaflet').then((L) => {
      if (cancelled || !box.current) return;
      made = L.map(box.current, { scrollWheelZoom: false, minZoom: 3, maxZoom: 17 }).setView([38.5, -96], 4);
      // The pictures come through our own server, which holds the key.
      L.tileLayer('/api/traffic/tile/{z}/{x}/{y}', { tileSize: 512, zoomOffset: -1, minZoom: 3, maxZoom: 17, attribution: `© ${new Date().getFullYear()} HERE` })
        .on('tileerror', () => setNoPictures(true)).on('tileload', () => setNoPictures(false)).addTo(made);
      layer.current = L.layerGroup().addTo(made);
      map.current = made;
      setReady(true);
    });
    return () => {
      cancelled = true;
      made?.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    import('leaflet').then((L) => {
      const group = layer.current;
      if (!group) return;
      group.clearLayers();
      for (const r of routes) {
        if (r.id === chosen.id) continue;
        L.polyline(r.pieces.map((p) => p.line), { color: '#64748b', weight: 6, opacity: 0.7 }).bindTooltip(textNode(r.name), { sticky: true }).on('click', () => onChoose(r.id)).addTo(group);
      }
      L.polyline(chosen.pieces.map((p) => p.line), { color: '#ffffff', weight: 10, opacity: 0.9, interactive: false }).addTo(group);
      for (const p of chosen.pieces) L.polyline(p.line, { color: TRAFFIC_COLORS[p.level], weight: 6, interactive: false }).addTo(group);
      for (const i of incidents) {
        L.circleMarker(i.at, { radius: 8, color: '#ffffff', weight: 2, fillColor: i.closed ? '#dc2626' : '#d97706', fillOpacity: 1 }).bindPopup(textNode([i.title, i.text].filter(Boolean).join(': '))).addTo(group);
      }
      for (const h of chosen.hills?.steep.filter((x) => x.down) ?? []) {
        L.marker(h.at, { icon: pin(L, `↘ ${h.steepest}%`, '#7c2d12'), alt: `Steep downhill, ${h.steepest}%` }).bindPopup(textNode(`${hillText(h)}. ${hillPlace(h)}`)).addTo(group);
      }
      L.marker([from.lat, from.lon], { icon: pin(L, 'Truck', '#0f172a'), title: from.label, alt: `Truck: ${from.label}` }).bindPopup(textNode(from.label)).addTo(group);
      L.marker([to.lat, to.lon], { icon: pin(L, 'Pickup', '#047857'), title: to.label, alt: `Pickup: ${to.label}` }).bindPopup(textNode(to.label)).addTo(group);
    });
  }, [ready, from, to, routes, chosen, incidents, onChoose]);

  // Show the whole trip when a new answer comes in, not when another route is picked.
  useEffect(() => {
    if (!ready) return;
    const all: LatLon[] = routes.flatMap((r) => r.pieces.flatMap((p) => p.line));
    if (all.length) map.current?.fitBounds(all, { padding: [36, 36] });
  }, [ready, routes]);

  return (
    <div>
      {/* "isolate" keeps the map's own layers under the app's menus. */}
      <div ref={box} role="region" aria-label="Route map" className="isolate h-[340px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-[460px] dark:border-slate-800 dark:bg-slate-800" />
      {noPictures && <p role="status" className="mt-2 text-sm text-amber-800 dark:text-amber-300">The map pictures could not be loaded. The route lines and numbers are still right.</p>}
    </div>
  );
}

/** Text, never HTML: names come from outside services. */
function textNode(text: string) {
  const el = document.createElement('span');
  el.textContent = text;
  return el;
}

function pin(L: typeof import('leaflet'), name: string, color: string) {
  const el = textNode(name);
  el.style.cssText = `position:absolute;transform:translate(-50%,-50%);white-space:nowrap;border-radius:8px;padding:3px 9px;background:${color};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgb(0 0 0 / .4);font:600 13px/18px system-ui`;
  return L.divIcon({ html: el, className: '', iconSize: [0, 0] });
}
