import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorReference } from "@/components/ErrorReference";
import { QueryError } from "@/components/QueryError";
import { useControlStations, useOpeningStockOptions, useRecordOpeningStock } from "@/hooks/useControlApi";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { can } from "@/lib/permissions";

const QUANTITY = /^\d{1,9}(\.\d{1,3})?$/;
const COST = /^\d{1,12}(\.\d{1,2})?$/;
const UNIT = { KG: "kg", LITER: "litres", UNIT: "units" } as const;

/**
 * What a company holds on the day it starts: one figure per product at a station, written as "Opening balance" through the same code the company's own
 * screen uses. Entered once per product; after that a stock count corrects it. A company that uses delivery cylinders can also say how much gas is on them.
 */
export function OpeningStock({ companyId }: { companyId: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const editable = can(user?.platformRole, "company.override");
  const { data: stations } = useControlStations({ companyId, pageSize: 50 });
  const [chosen, setStationId] = useState("");
  const only = stations?.data.length === 1 ? stations.data[0]!.id : "";
  const stationId = chosen || only; // a company with one station needs no choosing
  const { data: options, error, refetch } = useOpeningStockOptions(companyId, stationId);
  const record = useRecordOpeningStock();
  const [main, setMain] = useState<Record<string, string>>({});
  const [cyl, setCyl] = useState<Record<string, string>>({});
  const [cost, setCost] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<unknown>(null);

  const products = options?.products ?? [];
  const entered = products.filter((p) => (main[p.id] ?? "").trim() !== "");
  const cylOf = (id: string) => (options?.cylinderStock ? (cyl[id] ?? "").trim() : "");
  const badMain = entered.find((p) => !QUANTITY.test(main[p.id]!.trim()) || Number(main[p.id]) <= 0);
  const badCyl = entered.find((p) => cylOf(p.id) !== "" && (!QUANTITY.test(cylOf(p.id)) || Number(cylOf(p.id)) <= 0));
  const badCost = entered.find((p) => (cost[p.id] ?? "").trim() !== "" && !COST.test(cost[p.id]!.trim()));
  const valid = entered.length > 0 && !badMain && !badCyl && !badCost && reason.trim().length >= 5;

  async function save() {
    setFailure(null);
    try {
      await record.mutateAsync({
        companyId,
        stationId,
        reason: reason.trim(),
        lines: entered.map((p) => ({
          productId: p.id,
          quantity: main[p.id]!.trim(),
          ...((cost[p.id] ?? "").trim() ? { unitCost: cost[p.id]!.trim() } : {}),
          ...(p.category === "LPG" && cylOf(p.id) ? { cylinderQuantity: cylOf(p.id) } : {}),
        })),
      });
      toast({ title: `Opening stock recorded for ${entered.length} product${entered.length === 1 ? "" : "s"}` });
      setMain({});
      setCyl({});
      setCost({});
      setReason("");
    } catch (e) {
      setFailure(e instanceof Error ? e : new Error("It could not be saved."));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Opening stock</CardTitle>
        <CardDescription>
          What the station holds today and what each unit cost. Leave the cost empty to use the product's cost price. A product can be entered once; after that, a stock count corrects it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label>Station</Label>
          <Select value={stationId} onValueChange={(v) => { setStationId(v); setMain({}); setCyl({}); setCost({}); }}>
            <SelectTrigger className="max-w-sm"><SelectValue placeholder="Choose a station" /></SelectTrigger>
            <SelectContent>
              {(stations?.data ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {error && <QueryError error={error} onRetry={() => void refetch()} what="the products for this station" />}
        {options && products.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {options.activeProducts === 0
              ? "This company has no products yet. Add its products first (Products in the app, opened as support), then enter their opening stock here."
              : options.recorded.length > 0
                ? "Nothing left to enter: every other active product at this station already has stock history. What was recorded is listed below."
                : "Every active product at this station already has stock history, so none can be given opening stock. A stock count corrects a figure."}
          </p>
        )}
        {options && products.length > 0 && (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="w-40 text-right">{options.cylinderStock ? "Main stock" : "Quantity"}</TableHead>
                  {options.cylinderStock && <TableHead className="w-32 text-right">On cylinders</TableHead>}
                  <TableHead className="w-32 text-right">Cost each (₦)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-2">
                        <Input aria-label={`${p.name} quantity`} className="h-8 w-24 text-right" inputMode="decimal" value={main[p.id] ?? ""} disabled={!editable} onChange={(e) => setMain({ ...main, [p.id]: e.target.value })} />
                        <span className="w-10 text-xs text-muted-foreground">{UNIT[p.unit]}</span>
                      </div>
                    </TableCell>
                    {options.cylinderStock && (
                      <TableCell>
                        {p.category === "LPG" && (
                          <Input aria-label={`${p.name} on cylinders`} className="ml-auto h-8 w-24 text-right" inputMode="decimal" value={cyl[p.id] ?? ""} disabled={!editable} onChange={(e) => setCyl({ ...cyl, [p.id]: e.target.value })} />
                        )}
                      </TableCell>
                    )}
                    <TableCell>
                      <Input aria-label={`${p.name} cost each`} className="ml-auto h-8 w-24 text-right" inputMode="decimal" placeholder={Number(p.purchasePrice).toLocaleString("en-NG")} value={cost[p.id] ?? ""} disabled={!editable} onChange={(e) => setCost({ ...cost, [p.id]: e.target.value })} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {badMain && <p className="text-sm text-destructive">Enter {badMain.name} as a number above zero, with up to 3 decimals.</p>}
            {badCyl && <p className="text-sm text-destructive">Enter the gas on cylinders for {badCyl.name} as a number above zero, with up to 3 decimals.</p>}
            {badCost && <p className="text-sm text-destructive">Enter the cost of {badCost.name} as an amount, with up to 2 decimals.</p>}
            <div className="space-y-2">
              <Label htmlFor="opening-reason">Reason</Label>
              <Input id="opening-reason" className="max-w-md" value={reason} disabled={!editable} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Onboarding: figures from the client's stock count" />
            </div>
            {!!failure && (
              <div role="alert" className="text-sm text-destructive">
                {(failure as Error).message}
                <ErrorReference error={failure} />
              </div>
            )}
            {editable && <Button disabled={!valid || record.isPending} onClick={() => void save()}>{record.isPending ? "Saving…" : "Record opening stock"}</Button>}
          </>
        )}
        {options && options.recorded.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            <h3 className="text-sm font-medium">Opening stock recorded at {options.station.name}</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Held in</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Cost each (₦)</TableHead>
                  <TableHead>Recorded by</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {options.recorded.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.product}</TableCell>
                    <TableCell>{r.location === "CYLINDERS" ? "Delivery cylinders" : "Main stock"}</TableCell>
                    <TableCell className="text-right">{Number(r.quantity).toLocaleString("en-NG", { maximumFractionDigits: 3 })} {UNIT[r.unit]}</TableCell>
                    <TableCell className="text-right">{r.unitCost === null ? "—" : Number(r.unitCost).toLocaleString("en-NG", { maximumFractionDigits: 2 })}</TableCell>
                    <TableCell>{r.recordedBy ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{new Date(r.recordedAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}</TableCell>
                    <TableCell className="text-muted-foreground">{r.note ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
