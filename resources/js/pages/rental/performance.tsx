import { Head, router } from '@inertiajs/react';
import { Gauge } from 'lucide-react';
import {
    CartesianGrid,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import type { LabelProps } from 'recharts';
import { KpiCard } from '@/components/pims/kpi';
import { PageHeader, SectionHeader } from '@/components/pims/page-header';
import { Input } from '@/components/ui/input';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatNumber, formatPercent, formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';

type VendorRef = { id: number; nama: string };

type Row = {
    vendor: { id: number; nama: string; pic: string | null; no_hp: string | null } | null;
    unit: number;
    bus: number;
    shift_kontrak: number;
    ready: number;
    bd: number;
    tidak_datang: number;
    belum_diisi: number;
    terlambat: number;
    jam_tercatat: number;
    pengganti: number;
    tagihan: number;
    selisih: number | null;
    ketersediaan: number | null;
    ketepatan: number | null;
};

type Total = Omit<Row, 'vendor' | 'bus' | 'selisih'>;

type TrendPoint = { bulan: string } & Record<string, number | string | null>;

type Props = {
    bulan: string;
    vendors: VendorRef[];
    rows: Row[];
    total: Total;
    trend: TrendPoint[];
};

/** Warna kategorikal tetap per vendor (urut id), maks. 5 seri. */
const MAX_SERIES = 5;
const seriesColor = (i: number) => `var(--chart-${i + 1})`;

const monthShort = (bulan: string) =>
    new Intl.DateTimeFormat('id-ID', { month: 'short', year: '2-digit' })
        .format(new Date(`${bulan}-01T00:00:00`))
        .replace('.', '');

const monthLong = (bulan: string) =>
    new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(
        new Date(`${bulan}-01T00:00:00`),
    );

function TrendTooltip({
    active,
    label,
    payload,
}: {
    active?: boolean;
    label?: string;
    payload?: { name: string; value: number | null; color: string }[];
}) {
    if (!active || !payload?.length || !label) {
        return null;
    }

    return (
        <div className="rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg">
            <p className="mb-1 font-medium">{monthLong(label)}</p>
            {payload.map((p) => (
                <p key={p.name} className="flex items-center gap-2 tnum">
                    <i
                        className="inline-block h-0.5 w-3 rounded-full"
                        style={{ background: p.color }}
                    />
                    <span className="flex-1">{p.name}</span>
                    <span className="font-semibold">{formatPercent(p.value)}</span>
                </p>
            ))}
        </div>
    );
}

/** Label nama vendor di titik data terakhir garis. */
function endLabel(nama: string, last: number) {
    const text = nama.length > 10 ? `${nama.slice(0, 10)}…` : nama;

    function EndLabel(props: LabelProps & { index?: number }) {
        if (
            props.index !== last ||
            props.value === null ||
            props.value === undefined
        ) {
            return <g />;
        }

        return (
            <text
                x={Number(props.x ?? 0) + 8}
                y={Number(props.y ?? 0) + 4}
                fontSize={11}
                fill="var(--foreground)"
            >
                {text}
            </text>
        );
    }

    return EndLabel;
}

function TrendChart({
    title,
    metric,
    vendors,
    trend,
}: {
    title: string;
    metric: 'ketersediaan' | 'ketepatan';
    vendors: VendorRef[];
    trend: TrendPoint[];
}) {
    const series = vendors.slice(0, MAX_SERIES);
    const hasData = trend.some((p) =>
        series.some((v) => p[`${metric}_${v.id}`] !== undefined && p[`${metric}_${v.id}`] !== null),
    );
    const last = trend.length - 1;

    return (
        <section className="rounded-xl bg-card p-4 shadow-sm">
            <SectionHeader title={title} meta="6 bulan terakhir" />
            {/* Legenda: identitas vendor tidak hanya lewat warna */}
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {series.map((v, i) => (
                    <li key={v.id} className="flex items-center gap-1.5">
                        <i
                            className="inline-block h-0.5 w-4 rounded-full"
                            style={{ background: seriesColor(i) }}
                        />
                        {v.nama}
                    </li>
                ))}
            </ul>
            {vendors.length > MAX_SERIES && (
                <p className="mt-1 text-xs text-muted-foreground">
                    Grafik menampilkan {MAX_SERIES} vendor pertama; semua vendor ada di
                    tabel.
                </p>
            )}
            {!hasData ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                    Belum ada data.
                </p>
            ) : (
                <div
                    className="mt-3 h-[220px]"
                    role="img"
                    aria-label={`${title} per vendor, 6 bulan terakhir`}
                >
                    <ResponsiveContainer
                        width="100%"
                        height="100%"
                        minWidth={0}
                        initialDimension={{ width: 1, height: 220 }}
                    >
                        <LineChart
                            data={trend}
                            margin={{ top: 8, right: 72, bottom: 0, left: 0 }}
                        >
                            <CartesianGrid
                                vertical={false}
                                stroke="var(--border)"
                                strokeDasharray="2 4"
                            />
                            <XAxis
                                dataKey="bulan"
                                tickFormatter={monthShort}
                                tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                                tickLine={false}
                                axisLine={false}
                            />
                            <YAxis
                                domain={[0, 100]}
                                ticks={[0, 50, 100]}
                                tickFormatter={(v: number) => `${v}%`}
                                tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                                tickLine={false}
                                axisLine={false}
                                width={40}
                            />
                            <Tooltip
                                content={<TrendTooltip />}
                                cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
                            />
                            {series.map((v, i) => (
                                <Line
                                    key={v.id}
                                    type="linear"
                                    dataKey={`${metric}_${v.id}`}
                                    name={v.nama}
                                    stroke={seriesColor(i)}
                                    strokeWidth={2}
                                    connectNulls
                                    dot={{ r: 3, strokeWidth: 0, fill: seriesColor(i) }}
                                    activeDot={{
                                        r: 5,
                                        stroke: 'var(--card)',
                                        strokeWidth: 2,
                                    }}
                                    isAnimationActive={false}
                                    // Label langsung di titik terakhir (≤ 4 seri)
                                    label={
                                        series.length <= 4
                                            ? endLabel(v.nama, last)
                                            : false
                                    }
                                />
                            ))}
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            )}
        </section>
    );
}

const pctTone = (v: number | null, good: number, warn: number) =>
    v === null ? '' : v >= good ? 'text-success' : v >= warn ? 'text-warning' : 'text-danger';

export default function RentalPerformance({
    bulan,
    vendors,
    rows,
    total,
    trend,
}: Props) {
    const shiftHilang = total.bd + total.tidak_datang;

    return (
        <>
            <Head title="Kinerja vendor rental" />
            <div className="flex flex-col gap-5 px-4 pt-5 pb-8 lg:px-10 lg:pt-8">
                <PageHeader
                    title="Kinerja vendor rental"
                    description={`${monthLong(bulan)} · ketersediaan = shift Ready ÷ shift yang sudah diisi`}
                    actions={
                        <Input
                            type="month"
                            value={bulan}
                            onChange={(e) =>
                                e.target.value &&
                                router.get(
                                    '/rental/performance',
                                    { bulan: e.target.value },
                                    { preserveScroll: true },
                                )
                            }
                            className="w-44"
                            aria-label="Bulan"
                        />
                    }
                />

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <KpiCard
                        label="Ketersediaan unit"
                        value={formatPercent(total.ketersediaan)}
                        sub={`${formatNumber(total.ready, 0)} shift ready`}
                    />
                    <KpiCard
                        label="Bus tepat waktu"
                        value={formatPercent(total.ketepatan)}
                        sub={`${formatNumber(total.jam_tercatat, 0)} kedatangan tercatat`}
                    />
                    <KpiCard
                        label="Bus terlambat"
                        value={formatNumber(total.terlambat, 0)}
                        sub="kali"
                    />
                    <KpiCard
                        label="Shift BD / tidak datang"
                        value={formatNumber(shiftHilang, 0)}
                        sub={`BD ${total.bd} · tidak datang ${total.tidak_datang}`}
                    />
                </div>

                {total.belum_diisi > 0 && (
                    <p className="text-sm text-warning">
                        {formatNumber(total.belum_diisi, 0)} shift bulan ini belum diisi
                        dan tidak dihitung dalam persentase.
                    </p>
                )}

                <div className="overflow-hidden rounded-xl bg-card shadow-sm">
                    {rows.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-14 text-center">
                            <Gauge className="size-8 text-muted-foreground" />
                            <p className="font-medium">
                                Tidak ada unit rental dengan kontrak di bulan ini
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="hover:bg-transparent">
                                        <TableHead className="pl-4">Vendor</TableHead>
                                        <TableHead className="text-right">Unit</TableHead>
                                        <TableHead className="text-right">Ketersediaan</TableHead>
                                        <TableHead className="text-right">Bus tepat waktu</TableHead>
                                        <TableHead className="text-right">Terlambat</TableHead>
                                        <TableHead className="text-right">BD</TableHead>
                                        <TableHead className="text-right">Tdk datang</TableHead>
                                        <TableHead className="text-right">Pengganti</TableHead>
                                        <TableHead className="text-right">Blm diisi</TableHead>
                                        <TableHead className="text-right">Tagihan</TableHead>
                                        <TableHead className="pr-4 text-right">
                                            Selisih invoice
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {rows.map((r) => (
                                        <TableRow key={r.vendor?.id ?? 0}>
                                            <TableCell className="pl-4 font-semibold">
                                                {r.vendor?.nama ?? 'Tanpa vendor'}
                                            </TableCell>
                                            <TableCell className="text-right tnum">
                                                {r.unit}
                                                {r.bus > 0 && (
                                                    <span className="text-muted-foreground">
                                                        {' '}
                                                        ({r.bus} bus)
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell
                                                className={cn(
                                                    'text-right font-semibold tnum',
                                                    pctTone(r.ketersediaan, 95, 90),
                                                )}
                                            >
                                                {formatPercent(r.ketersediaan)}
                                            </TableCell>
                                            <TableCell
                                                className={cn(
                                                    'text-right font-semibold tnum',
                                                    pctTone(r.ketepatan, 95, 85),
                                                )}
                                            >
                                                {r.bus > 0 ? formatPercent(r.ketepatan) : ''}
                                            </TableCell>
                                            <TableCell className="text-right tnum">
                                                {r.bus > 0 ? r.terlambat : ''}
                                            </TableCell>
                                            <TableCell className="text-right tnum">{r.bd}</TableCell>
                                            <TableCell className="text-right tnum">
                                                {r.bus > 0 ? r.tidak_datang : ''}
                                            </TableCell>
                                            <TableCell className="text-right tnum">{r.pengganti}</TableCell>
                                            <TableCell
                                                className={cn(
                                                    'text-right tnum',
                                                    r.belum_diisi > 0 && 'text-warning',
                                                )}
                                            >
                                                {r.belum_diisi}
                                            </TableCell>
                                            <TableCell className="text-right tnum">
                                                {formatRupiah(r.tagihan)}
                                            </TableCell>
                                            <TableCell
                                                className={cn(
                                                    'pr-4 text-right tnum',
                                                    r.selisih !== null &&
                                                        r.selisih !== 0 &&
                                                        'text-danger',
                                                )}
                                            >
                                                {r.selisih === null
                                                    ? '—'
                                                    : r.selisih === 0
                                                      ? 'Sesuai'
                                                      : formatRupiah(r.selisih)}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </div>

                <div className="grid gap-4 xl:grid-cols-2">
                    <TrendChart
                        title="Tren ketersediaan unit"
                        metric="ketersediaan"
                        vendors={vendors}
                        trend={trend}
                    />
                    <TrendChart
                        title="Tren bus tepat waktu"
                        metric="ketepatan"
                        vendors={vendors}
                        trend={trend}
                    />
                </div>
            </div>
        </>
    );
}
