"use client";

import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { PageHeader, Button, Card, Skeleton, ErrorState } from "@/components/ui";
import { friendlyError } from "@/lib/errors";
import { useRoutes, useTrips, useRouteGeometry } from "@/lib/api-hooks";
import { RouteMap } from "@/components/map/RouteMap";
import type { Stop } from "@/types";

export default function RouteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: routes, isLoading: loadingRoutes, error: loadError, refetch: reload } = useRoutes();
  const { data: trips } = useTrips();
  const { data: geometry, refetch: refetchGeometry } = useRouteGeometry(id || '');

  const route = routes?.find((r) => r.id === id);
  const routeTrips = trips?.filter((t) => t.route_id === id) ?? [];

  if (loadingRoutes) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Card>
          <Skeleton className="h-64 w-full" />
        </Card>
      </div>
    );
  }

  if (loadError && !route) {
    return (
      <div className="space-y-4">
        <PageHeader title="Route" description="Route details" />
        <ErrorState
          title="Couldn't load this route"
          message={friendlyError(loadError, "The route couldn't be loaded")}
          onRetry={() => void reload()}
        />
      </div>
    );
  }

  if (!route) {
    return (
      <div className="space-y-4">
        <PageHeader title="Route" description="Route details" />
        <Card>
          <div className="p-8 text-center text-sm text-slate-500">
            Route not found.
          </div>
        </Card>
      </div>
    );
  }

  const stops = geometry?.stops?.map((s: Stop) => ({
    ...s,
    point_type: s.point_type ?? 'passenger_stop',
  })) ?? [];

  return (
    <div className="h-full overflow-y-auto space-y-6">
      <PageHeader
        title={route.name}
        description={
          <span className="text-sm text-slate-500">
            {route.origin} → {route.destination}
          </span>
        }
        action={
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => refetchGeometry()}
              disabled={!id}
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              Refresh road route
            </Button>
            <Button variant="outline" onClick={() => navigate(-1)}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <div className="p-6">
            <p className="text-sm text-slate-500">Origin</p>
            <p className="text-lg font-semibold text-slate-900">{route.origin}</p>
            {route.origin_terminal_name && (
              <p className="text-sm text-slate-500">{route.origin_terminal_name} {route.origin_terminal_city ? `(${route.origin_terminal_city})` : ''}</p>
            )}
          </div>
        </Card>
        <Card>
          <div className="p-6">
            <p className="text-sm text-slate-500">Destination</p>
            <p className="text-lg font-semibold text-slate-900">{route.destination}</p>
            {route.destination_terminal_name && (
              <p className="text-sm text-slate-500">{route.destination_terminal_name} {route.destination_terminal_city ? `(${route.destination_terminal_city})` : ''}</p>
            )}
          </div>
        </Card>
        <Card>
          <div className="p-6">
            <p className="text-sm text-slate-500">Distance</p>
            <p className="text-lg font-semibold text-slate-900">
              {route.distance_km !== null && route.distance_km !== undefined ? `${route.distance_km.toFixed(1)} km` : "—"}
            </p>
            {geometry?.distance_km != null && (
              <p className="text-sm text-slate-500">Geometry: {geometry.distance_km.toFixed(1)} km ({geometry.coordinates?.length ?? 0} points)</p>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <div className="p-6">
          <h3 className="mb-4 text-lg font-semibold text-slate-900">Route Map</h3>
          <RouteMap
            stops={stops}
            routeGeometry={geometry ?? undefined}
            readOnly
          />
        </div>
      </Card>

      <Card>
        <div className="p-6">
          <h3 className="mb-4 text-lg font-semibold text-slate-900">Assigned Operators</h3>
          {!route.operators || route.operators.length === 0 ? (
            <p className="text-sm text-slate-500">No operators assigned to this route.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {route.operators.map((op) => (
                <span
                  key={op.operator_id}
                  className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium border-transparent bg-slate-100 text-slate-700"
                >
                  {op.operator_name}
                </span>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card>
        <div className="p-6">
          <h3 className="mb-4 text-lg font-semibold text-slate-900">Trips</h3>
          {routeTrips.length === 0 ? (
            <p className="text-sm text-slate-500">No trips on this route.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-slate-500">
                    <th className="px-3 py-2 font-medium">Departure</th>
                    <th className="px-3 py-2 font-medium">Operator</th>
                    <th className="px-3 py-2 font-medium">Bus #</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Price</th>
                    <th className="px-3 py-2 font-medium">Seats</th>
                  </tr>
                </thead>
                <tbody>
                  {routeTrips.map((t) => (
                    <tr key={t.id} className="border-b border-slate-100">
                      <td className="px-3 py-2 text-slate-900">
                        {new Date(t.scheduled_departure).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{t.operator_name || "—"}</td>
                      <td className="px-3 py-2 text-slate-700">{t.bus_number || "—"}</td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium border-transparent bg-slate-100 text-slate-700">
                          {t.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-900">
                        {new Intl.NumberFormat("en-PH", {
                          style: "currency",
                          currency: "PHP",
                        }).format(t.price)}
                      </td>
                      <td className="px-3 py-2 text-slate-900">{t.available_seats}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
