"use client";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import { Property } from "./data";
import "leaflet/dist/leaflet.css";

const money = (n: number | null) => n == null ? "Not reported" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
export default function OSMMap({ properties, onDetails }: { properties: Property[]; onDetails: (p: Property) => void }) {
  return <MapContainer center={[37.8, -97.5]} zoom={4} scrollWheelZoom className="osm-map" aria-label="Map of demo property opportunities">
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    {properties.filter(p => p.lat != null && p.lng != null).map(p => <CircleMarker key={p.id} center={[p.lat!, p.lng!]} radius={8} pathOptions={{ color: "#0e1610", weight: 2, fillColor: "#a7ed62", fillOpacity: .95 }}>
      <Popup><div className="osm-popup"><img src={p.image} alt=""/><b>{p.address}</b><span>{p.city}, {p.state} {p.zip}</span><span>{p.opportunityType} · {p.status} · {p.sourceName}</span><strong>{money(p.price)} asking · ARV {money(p.arv)}</strong><span>Rent {money(p.estimatedRentMonthly)}/mo · cash flow {money(p.estimatedCashFlowMonthly)}/mo</span><button onClick={() => onDetails(p)}>Open property details ↗</button></div></Popup>
    </CircleMarker>)}
  </MapContainer>;
}
