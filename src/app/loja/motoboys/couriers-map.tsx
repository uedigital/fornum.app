"use client";

// Mapa de verdade (arrasta e dá zoom) com a loja e a última posição de cada motoboy.

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface MapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** "ok" posição recente, "velha" sem sinal há alguns minutos */
  tone: "ok" | "velha";
  label: string;
}

const pin = (text: string, cls: string) =>
  L.divIcon({ className: `map-pin ${cls}`, html: `<span>${text}</span>`, iconSize: [38, 38], iconAnchor: [19, 19] });

export default function CouriersMap({ store, points }: { store: { lat: number; lng: number }; points: MapPoint[] }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    if (!box.current) return;
    const map = L.map(box.current, { scrollWheelZoom: false });
    mapRef.current = map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    map.setView([store.lat, store.lng], 14);
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [store.lat, store.lng]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    L.marker([store.lat, store.lng], { icon: pin("L", "map-pin--loja"), title: "Loja", zIndexOffset: 100 })
      .bindTooltip("Loja", { permanent: true, direction: "top", offset: [0, -20], className: "map-tip" })
      .addTo(layer);
    for (const p of points) {
      L.marker([p.lat, p.lng], { icon: pin(p.name.slice(0, 1).toUpperCase(), p.tone === "ok" ? "map-pin--cliente" : "map-pin--velha"), title: p.name, zIndexOffset: 500 })
        .bindTooltip(`${p.name}: ${p.label}`, { permanent: true, direction: "top", offset: [0, -20], className: `map-tip ${p.tone === "ok" ? "map-tip--cliente" : "map-tip--velha"}` })
        .addTo(layer);
    }
    // enquadra na primeira vez que há motoboy; depois deixa o zoom de quem está olhando
    if (points.length && !fitted.current) {
      fitted.current = true;
      const b = L.latLngBounds([[store.lat, store.lng], ...points.map((p) => [p.lat, p.lng] as [number, number])]);
      map.fitBounds(b, { paddingTopLeft: [40, 60], paddingBottomRight: [40, 40], maxZoom: 16 });
    }
  }, [points, store.lat, store.lng]);

  return (
    <div className="route-map">
      <div ref={box} className="route-map-box" role="application" aria-label="Mapa com a loja e os motoboys. Arraste para mover; use + e − para aproximar." />
    </div>
  );
}
