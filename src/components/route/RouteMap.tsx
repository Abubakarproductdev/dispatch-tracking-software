'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type { LayerGroup, Map as LeafletMap } from 'leaflet';
import type { LatLon } from '@/types/route';

export interface MapMark {
  id: string;
  at: LatLon;
  label: string;
  /** A letter for a stop (A, B…), otherwise a coloured dot. */
  letter?: string;
  color: string;
}

/** U.S. Geological Survey map, free to use (public domain). */
const TILES = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}';

export function RouteMap({ marks, line, otherLines, selected, onSelect }: { marks: MapMark[]; line: LatLon[]; otherLines: LatLon[][]; selected: string | null; onSelect: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);

  // Leaflet needs a browser, so it is loaded only here.
  useEffect(() => {
    let cancelled = false;
    let made: LeafletMap | null = null;
    import('leaflet').then((L) => {
      if (cancelled || !box.current) return;
      made = L.map(box.current, { scrollWheelZoom: false, maxZoom: 16 }).setView([38.5, -96], 4);
      L.tileLayer(TILES, { maxZoom: 16, attribution: 'Map: U.S. Geological Survey' }).addTo(made);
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
      for (const other of otherLines) L.polyline(other, { color: '#64748b', weight: 4, opacity: 0.6, dashArray: '6 8' }).addTo(group);
      if (line.length) L.polyline(line, { color: '#1d4ed8', weight: 5, opacity: 0.9 }).addTo(group);
      for (const m of marks) {
        // textContent, not HTML: names come from outside services.
        const text = document.createElement('span');
        text.textContent = m.label;
        const marker = m.letter
          ? L.marker(m.at, { icon: pin(L, m.letter, m.color), title: m.label, alt: m.label })
          : L.circleMarker(m.at, { radius: 8, color: '#ffffff', weight: 2, fillColor: m.color, fillOpacity: 1 });
        marker.bindPopup(text).on('click', () => onSelect(m.id)).addTo(group);
      }
    });
  }, [ready, marks, line, otherLines, onSelect]);

  // Show everything when a new route or new places come in.
  const fitKey = line.length ? `${line.length}:${line[0]}:${line[line.length - 1]}` : marks.filter((m) => m.letter).map((m) => m.at.join()).join('|');
  useEffect(() => {
    if (!ready || !fitKey) return;
    const points = line.length ? line : marks.filter((m) => m.letter).map((m) => m.at);
    map.current?.fitBounds(points, { padding: [32, 32], maxZoom: 10 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the route itself changes
  }, [ready, fitKey]);

  useEffect(() => {
    const mark = marks.find((m) => m.id === selected);
    if (mark) map.current?.flyTo(mark.at, Math.max(map.current.getZoom(), 8), { duration: 0.4 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a row is picked
  }, [selected]);

  // "isolate" keeps Leaflet's own layers under the app's menus.
  return <div ref={box} role="region" aria-label="Route map" className="isolate h-[320px] w-full rounded-xl border border-slate-200 bg-slate-100 sm:h-[440px] dark:border-slate-800 dark:bg-slate-900" />;
}

function pin(L: typeof import('leaflet'), letter: string, color: string) {
  const el = document.createElement('div');
  el.textContent = letter;
  el.style.cssText = `width:28px;height:28px;border-radius:9999px;background:${color};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgb(0 0 0 / .4);font:600 13px/24px system-ui;text-align:center`;
  return L.divIcon({ html: el, className: '', iconSize: [28, 28], iconAnchor: [14, 14] });
}
