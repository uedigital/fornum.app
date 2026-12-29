"use client";

// Mapa de verdade (arrasta e dá zoom) com a rota que o Google calculou.
// O fundo é do OpenStreetMap, sem custo por visualização; a rota e a distância vêm do Google.

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface RouteData {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number; endereco?: string };
  km: number;
  polyline: string;
}

/** Desenho do Google (polyline codificada) → lista de pontos. */
function decode(str: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d;
      else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

const pin = (label: string, cls: string) =>
  L.divIcon({ className: `map-pin ${cls}`, html: `<span>${label}</span>`, iconSize: [38, 38], iconAnchor: [19, 19] });

export default function RouteMap({ route, label }: { route: RouteData; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boundsRef = useRef<L.LatLngBounds | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const map = L.map(box.current, { zoomControl: true, scrollWheelZoom: false, attributionControl: true });
    mapRef.current = map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const pts = decode(route.polyline);
    const line = L.polyline(pts.length ? pts : [[route.from.lat, route.from.lng], [route.to.lat, route.to.lng]], { color: "#9C3D1E", weight: 6, opacity: 0.95 }).addTo(layer);
    L.marker([route.from.lat, route.from.lng], { icon: pin("L", "map-pin--loja"), title: "Loja", zIndexOffset: 500 })
      .bindTooltip("Loja", { permanent: true, direction: "top", offset: [0, -20], className: "map-tip" })
      .addTo(layer);
    L.marker([route.to.lat, route.to.lng], { icon: pin("C", "map-pin--cliente"), title: route.to.endereco ?? "Cliente", zIndexOffset: 600 })
      .bindTooltip("Cliente", { permanent: true, direction: "top", offset: [0, -20], className: "map-tip map-tip--cliente" })
      .addTo(layer);
    // enquadra a rota e os dois pinos, com folga em cima para as etiquetas
    const bounds = line.getBounds().extend([route.from.lat, route.from.lng]).extend([route.to.lat, route.to.lng]);
    boundsRef.current = bounds;
    map.fitBounds(bounds, { paddingTopLeft: [40, 60], paddingBottomRight: [40, 80] });
    return () => {
      layer.remove();
    };
  }, [route]);

  return (
    <div className="route-map">
      <div ref={box} className="route-map-box" role="application" aria-label={label} />
      <button type="button" className="btn btn--sm route-map-fit" onClick={() => boundsRef.current && mapRef.current?.fitBounds(boundsRef.current, { paddingTopLeft: [40, 60], paddingBottomRight: [40, 80] })}>
        Ver rota inteira
      </button>
    </div>
  );
}
